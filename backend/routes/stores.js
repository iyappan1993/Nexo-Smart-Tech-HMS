// Purchase and stores: suppliers, non-medicine store items, and purchase orders. Receiving goods adds to the
// pharmacy's medicine batches or to store stock.
const express = require('express');
const Supplier = require('../models/Supplier');
const StoreItem = require('../models/StoreItem');
const StoreMovement = require('../models/StoreMovement');
const PurchaseOrder = require('../models/PurchaseOrder');
const Medicine = require('../models/Medicine');
const { auth, requireRole } = require('../middleware/auth');
const { mongooseErrorResponse } = require('../utils/mongooseError');
const { DEFAULT_PAGE_SIZE } = require('../config/pagination');
const { isValidId, escapeRegex, createNumbered } = require('../utils/clinical');
const { todayStr, userName } = require('../utils/visits');
const { oneAtATime } = require('../utils/oneAtATime');
const { money } = require('../utils/billMoney');

const { OPEN } = PurchaseOrder;

const router = express.Router();
router.use(auth);
router.use(requireRole('admin', 'receptionist'));

const bad = (res, message) => res.status(400).json({ message });
const sendError = (err, res, next) => {
  if (err && err.code === 11000) return bad(res, 'That name already exists');
  const handled = mongooseErrorResponse(err);
  if (handled) return res.status(handled.status).json({ message: handled.message });
  return next(err);
};
const notFound = (res, what) => res.status(404).json({ message: `${what} not found` });
const findById = (Model, id) => (isValidId(id) ? Model.findById(id) : null);
const whole = (v) => (Number.isInteger(Number(v)) && Number(v) > 0 ? Number(v) : null);

const pick = (body, fields) => Object.fromEntries(fields.filter((f) => body[f] !== undefined && body[f] !== '').map((f) => [f, body[f]]));
const paging = (req) => ({
  page: Math.max(1, parseInt(req.query.page, 10) || 1),
  limit: Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || DEFAULT_PAGE_SIZE))
});

// ---- suppliers ----
const SUPPLIER_FIELDS = ['name', 'phone', 'email', 'gstNo', 'address'];
const supplierView = (s) => ({ id: s.id, name: s.name, phone: s.phone, email: s.email, gstNo: s.gstNo, address: s.address });

router.get('/suppliers', async (req, res, next) => {
  try {
    res.json((await Supplier.find().sort({ name: 1 })).map(supplierView));
  } catch (err) {
    next(err);
  }
});

router.post('/suppliers', async (req, res, next) => {
  try {
    res.status(201).json(supplierView(await Supplier.create(pick(req.body, SUPPLIER_FIELDS))));
  } catch (err) {
    sendError(err, res, next);
  }
});

router.put('/suppliers/:id', async (req, res, next) => {
  try {
    const supplier = await findById(Supplier, req.params.id);
    if (!supplier) return notFound(res, 'Supplier');
    SUPPLIER_FIELDS.forEach((f) => { if (req.body[f] !== undefined) supplier[f] = req.body[f]; });
    await supplier.save();
    res.json(supplierView(supplier));
  } catch (err) {
    sendError(err, res, next);
  }
});

// ---- store items ----
const itemView = (i) => ({ id: i.id, name: i.name, category: i.category, unit: i.unit, stock: i.stock, reorderLevel: i.reorderLevel, lowStock: i.stock <= i.reorderLevel });

router.get('/items', async (req, res, next) => {
  try {
    const query = req.query.search ? { name: new RegExp(escapeRegex(req.query.search), 'i') } : {};
    res.json((await StoreItem.find(query).sort({ name: 1 })).map(itemView));
  } catch (err) {
    next(err);
  }
});

// Stock is only ever changed by receiving goods or issuing them, so it is not an editable field.
const ITEM_FIELDS = ['name', 'category', 'unit', 'reorderLevel'];

router.post('/items', async (req, res, next) => {
  try {
    res.status(201).json(itemView(await StoreItem.create(pick(req.body, ITEM_FIELDS))));
  } catch (err) {
    sendError(err, res, next);
  }
});

router.put('/items/:id', async (req, res, next) => {
  try {
    const item = await findById(StoreItem, req.params.id);
    if (!item) return notFound(res, 'Item');
    item.set(pick(req.body, ITEM_FIELDS));
    await item.save();
    res.json(itemView(item));
  } catch (err) {
    sendError(err, res, next);
  }
});

// POST /api/stores/items/:id/issue { quantity, issuedTo } - give stock out to a ward or department
router.post('/items/:id/issue', async (req, res, next) => {
  try {
    const quantity = whole(req.body.quantity);
    if (!quantity) return bad(res, 'Quantity must be a whole number greater than zero');
    const issuedTo = String(req.body.issuedTo || '').trim().slice(0, 100);
    if (!issuedTo) return bad(res, 'Say who or which department it is issued to');
    if (!isValidId(req.params.id)) return notFound(res, 'Item');
    // Matched on stock, so it can never go below zero.
    const item = await StoreItem.findOneAndUpdate({ _id: req.params.id, stock: { $gte: quantity } }, { $inc: { stock: -quantity } }, { new: true });
    if (!item) {
      const current = await StoreItem.findById(req.params.id);
      return current ? bad(res, `Only ${current.stock} ${current.unit} in stock`) : notFound(res, 'Item');
    }
    await StoreMovement.create({ item: item._id, type: 'Issued', quantity, detail: issuedTo, byName: userName(req.user) });
    res.json(itemView(item));
  } catch (err) {
    sendError(err, res, next);
  }
});

// GET /api/stores/movements - the latest stock movements of store items
router.get('/movements', async (req, res, next) => {
  try {
    const list = await StoreMovement.find().populate('item', 'name unit').sort({ createdAt: -1 }).limit(50);
    res.json(list.map((m) => ({ id: m.id, item: m.item?.name || 'Removed item', unit: m.item?.unit || '', type: m.type, quantity: m.quantity, detail: m.detail, byName: m.byName, at: m.createdAt })));
  } catch (err) {
    next(err);
  }
});

// GET /api/stores/catalogue - what can be ordered. A medicine is listed once, however many batches it has;
// the newest batch supplies its details and selling price.
router.get('/catalogue', async (req, res, next) => {
  try {
    const [medicines, items] = await Promise.all([Medicine.find().sort({ createdAt: -1 }), StoreItem.find().sort({ name: 1 })]);
    const byName = new Map();
    medicines.forEach((m) => {
      const key = `${m.name}|${m.strength}`;
      if (!byName.has(key)) byName.set(key, { id: m.id, name: `${m.name}${m.strength ? ` ${m.strength}` : ''}`, price: m.price });
    });
    res.json({
      medicines: [...byName.values()].sort((a, b) => a.name.localeCompare(b.name)),
      items: items.map((i) => ({ id: i.id, name: i.name, unit: i.unit }))
    });
  } catch (err) {
    next(err);
  }
});

// ---- purchase orders ----
const orderView = (o) => ({
  id: o.id,
  poNo: o.poNo,
  supplierId: o.supplier?._id || o.supplier,
  supplierName: o.supplier?.name || 'Unknown',
  items: o.items.map((l) => ({ id: l.id, kind: l.kind, name: l.name, quantity: l.quantity, rate: l.rate, received: l.received })),
  total: o.total,
  status: o.status,
  receipts: o.receipts.map((r) => ({ billNo: r.billNo, byName: r.byName, at: r.at, lines: r.lines })),
  notes: o.notes,
  createdByName: o.createdByName,
  createdAt: o.createdAt
});
const viewOrder = async (id) => orderView(await PurchaseOrder.findById(id).populate('supplier', 'name'));

router.get('/orders', async (req, res, next) => {
  try {
    const { status, search } = req.query;
    const query = {};
    if (status) query.status = status === 'open' ? { $in: OPEN } : String(status);
    if (search) {
      const regex = new RegExp(escapeRegex(search), 'i');
      const suppliers = await Supplier.find({ name: regex }).select('_id');
      query.$or = [{ poNo: regex }, { 'items.name': regex }, { 'receipts.billNo': regex }, { supplier: { $in: suppliers.map((s) => s._id) } }];
    }
    const { page, limit } = paging(req);
    const total = await PurchaseOrder.countDocuments(query);
    const list = await PurchaseOrder.find(query).populate('supplier', 'name').sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit);
    res.json({ data: list.map(orderView), total, page, pages: Math.max(1, Math.ceil(total / limit)) });
  } catch (err) {
    next(err);
  }
});

router.get('/summary', async (req, res, next) => {
  try {
    const [openOrders, suppliers, items, lowStock] = await Promise.all([
      PurchaseOrder.countDocuments({ status: { $in: OPEN } }),
      Supplier.countDocuments(),
      StoreItem.countDocuments(),
      StoreItem.countDocuments({ $expr: { $lte: ['$stock', '$reorderLevel'] } })
    ]);
    res.json({ openOrders, suppliers, items, lowStock });
  } catch (err) {
    next(err);
  }
});

router.get('/orders/:id', async (req, res, next) => {
  try {
    const order = await findById(PurchaseOrder, req.params.id);
    if (!order) return notFound(res, 'Purchase order');
    res.json(await viewOrder(order._id));
  } catch (err) {
    next(err);
  }
});

// POST /api/stores/orders { supplierId, items: [{ kind: 'Medicine'|'Item', refId, quantity, rate }], notes? }
router.post('/orders', async (req, res, next) => {
  try {
    const supplier = await findById(Supplier, req.body.supplierId);
    if (!supplier) return bad(res, 'Please select a supplier');
    const input = Array.isArray(req.body.items) ? req.body.items : [];
    if (input.length === 0) return bad(res, 'Add at least one item');

    const items = [];
    for (const [i, line] of input.entries()) {
      const kind = line?.kind === 'Medicine' ? 'Medicine' : 'Item';
      const ref = await findById(kind === 'Medicine' ? Medicine : StoreItem, line?.refId);
      if (!ref) return bad(res, `Line ${i + 1}: select the ${kind === 'Medicine' ? 'medicine' : 'item'}`);
      const quantity = whole(line.quantity);
      if (!quantity) return bad(res, `Line ${i + 1}: quantity must be a whole number greater than zero`);
      const rate = line.rate === '' || line.rate === undefined ? NaN : money(line.rate);
      if (!Number.isFinite(rate) || rate < 0) return bad(res, `Line ${i + 1}: enter the purchase rate`);
      items.push({
        kind,
        [kind === 'Medicine' ? 'medicine' : 'storeItem']: ref._id,
        name: kind === 'Medicine' ? `${ref.name}${ref.strength ? ` ${ref.strength}` : ''}` : ref.name,
        quantity,
        rate
      });
    }

    const order = await createNumbered(PurchaseOrder, 'poNo', 'PO', {
      supplier: supplier._id,
      items,
      total: money(items.reduce((sum, l) => sum + l.quantity * l.rate, 0)),
      notes: String(req.body.notes || ''),
      createdByName: userName(req.user)
    });
    res.status(201).json(await viewOrder(order._id));
  } catch (err) {
    sendError(err, res, next);
  }
});

// Works out what receiving a medicine line will do, or returns the reason it cannot be received.
async function planMedicine(line, input) {
  const template = await Medicine.findById(line.medicine);
  if (!template) return { error: `${line.name} was removed from the medicine list` };
  const batchNo = String(input.batchNo || '').trim();
  const expiryDate = String(input.expiryDate || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(expiryDate)) return { error: `${line.name}: enter the expiry date` };
  if (expiryDate < todayStr()) return { error: `${line.name}: this stock has already expired` };
  const price = input.sellingPrice === undefined || input.sellingPrice === '' ? template.price : money(input.sellingPrice);
  if (!Number.isFinite(price) || price < 0) return { error: `${line.name}: enter a valid selling price` };
  const batch = await Medicine.findOne({ name: template.name, strength: template.strength, batchNo });
  if (batch && batch.expiryDate && batch.expiryDate !== expiryDate) {
    return { error: `${line.name}: batch ${batchNo || '(blank)'} is already recorded with expiry ${batch.expiryDate}. Check the batch number` };
  }
  return { template, batchNo, expiryDate, price };
}

// Puts the goods of one line into stock.
async function addStock(line, plan, quantity, order, byName) {
  if (line.kind === 'Item') {
    await StoreItem.updateOne({ _id: line.storeItem }, { $inc: { stock: quantity } });
    await StoreMovement.create({ item: line.storeItem, type: 'Received', quantity, detail: order.poNo, byName });
    return;
  }
  const { template, batchNo, expiryDate, price } = plan;
  // Looked up again here: an earlier line of the same delivery may have just created this batch.
  const batch = await Medicine.findOne({ name: template.name, strength: template.strength, batchNo });
  if (batch) {
    await Medicine.updateOne({ _id: batch._id }, { $inc: { stock: quantity }, $set: { expiryDate } });
    return;
  }
  const { name, genericName, form, strength, manufacturer, reorderLevel } = template;
  await Medicine.create({ name, genericName, form, strength, manufacturer, reorderLevel, batchNo, expiryDate, price, stock: quantity });
}

// POST /api/stores/orders/:id/receive { billNo?, lines: [{ lineId, quantity, batchNo?, expiryDate?, sellingPrice? }] }
router.post('/orders/:id/receive', oneAtATime(), async (req, res, next) => {
  try {
    const order = await findById(PurchaseOrder, req.params.id);
    if (!order) return notFound(res, 'Purchase order');
    if (!OPEN.includes(order.status)) return bad(res, `This order is already ${order.status.toLowerCase()}`);

    // Every line is checked before any stock moves.
    const work = [];
    const seen = new Set();
    for (const input of Array.isArray(req.body.lines) ? req.body.lines : []) {
      if (!input || input.quantity === '' || input.quantity === undefined || Number(input.quantity) === 0) continue;
      const line = order.items.id(input.lineId);
      if (!line || seen.has(line.id)) return bad(res, 'The order changed. Close it and open it again');
      seen.add(line.id);
      const quantity = whole(input.quantity);
      if (!quantity) return bad(res, `${line.name}: quantity must be a whole number`);
      if (quantity > line.quantity - line.received) return bad(res, `${line.name}: only ${line.quantity - line.received} still to come`);
      let plan = {};
      if (line.kind === 'Medicine') {
        plan = await planMedicine(line, input);
        if (plan.error) return bad(res, plan.error);
      } else if (!(await StoreItem.exists({ _id: line.storeItem }))) {
        return bad(res, `${line.name} is no longer in the store item list`);
      }
      work.push({ line, plan, quantity });
    }
    if (work.length === 0) return bad(res, 'Enter the quantity received for at least one item');

    const byName = userName(req.user);
    order.receipts.push({ billNo: String(req.body.billNo || '').trim().slice(0, 50), byName, at: new Date(), lines: [] });
    const receipt = order.receipts[order.receipts.length - 1];
    for (const { line, plan, quantity } of work) {
      await addStock(line, plan, quantity, order, byName);
      line.received += quantity;
      receipt.lines.push({ name: line.name, quantity, batchNo: plan.batchNo || '', expiryDate: plan.expiryDate || '' });
      order.status = order.items.every((l) => l.received >= l.quantity) ? 'Received' : 'Partly Received';
      // Saved line by line, so a failure part way can't let the same goods be received twice.
      await order.save();
    }
    res.json(await viewOrder(order._id));
  } catch (err) {
    sendError(err, res, next);
  }
});

// POST /api/stores/orders/:id/cancel - nothing more is expected. Goods already received stay in stock.
router.post('/orders/:id/cancel', oneAtATime(), async (req, res, next) => {
  try {
    const order = await findById(PurchaseOrder, req.params.id);
    if (!order) return notFound(res, 'Purchase order');
    if (!OPEN.includes(order.status)) return bad(res, `This order is already ${order.status.toLowerCase()}`);
    order.status = order.status === 'Ordered' ? 'Cancelled' : 'Closed';
    await order.save();
    res.json(await viewOrder(order._id));
  } catch (err) {
    sendError(err, res, next);
  }
});

module.exports = router;
