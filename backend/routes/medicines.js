const express = require('express');
const Medicine = require('../models/Medicine');
const { auth, requireRole } = require('../middleware/auth');
const { mongooseErrorResponse } = require('../utils/mongooseError');
const { DEFAULT_PAGE_SIZE } = require('../config/pagination');
const { isValidId, escapeRegex } = require('../utils/clinical');
const { todayStr } = require('../utils/visits');

const router = express.Router();
router.use(auth);

const MANAGE = ['admin', 'receptionist'];
const EXPIRY_WINDOW_DAYS = 30;
const FIELDS = ['name', 'genericName', 'form', 'strength', 'manufacturer', 'batchNo', 'expiryDate', 'price', 'stock', 'reorderLevel'];

const sendError = (err, res, next) => {
  if (err && err.code === 11000) {
    return res.status(400).json({ message: 'This medicine batch already exists. Use Restock to add stock.' });
  }
  const handled = mongooseErrorResponse(err);
  if (handled) return res.status(handled.status).json({ message: handled.message });
  return next(err);
};

const addDays = (dateStr, days) => {
  const d = new Date(`${dateStr}T00:00:00`);
  d.setDate(d.getDate() + days);
  return d.toLocaleDateString('en-CA');
};

const view = (m, today = todayStr()) => ({
  id: m.id,
  name: m.name,
  genericName: m.genericName,
  form: m.form,
  strength: m.strength,
  manufacturer: m.manufacturer,
  batchNo: m.batchNo,
  expiryDate: m.expiryDate,
  price: m.price,
  stock: m.stock,
  reorderLevel: m.reorderLevel,
  expired: !!m.expiryDate && m.expiryDate < today,
  lowStock: m.stock <= m.reorderLevel
});

// Empty optional numeric inputs fall back to their defaults instead of failing validation.
function pickFields(body) {
  const data = {};
  FIELDS.forEach((f) => {
    if (body[f] === undefined) return;
    data[f] = body[f];
  });
  if (data.reorderLevel === '') data.reorderLevel = 10;
  if (data.stock === '') data.stock = 0;
  if (data.price === '') delete data.price;
  return data;
}

// GET /api/medicines?search=&filter=all|low|out|expired|expiring&page=&limit=
router.get('/', async (req, res) => {
  const today = todayStr();
  const soon = addDays(today, EXPIRY_WINDOW_DAYS);
  const { search, filter } = req.query;
  const query = {};
  if (search) {
    const regex = new RegExp(escapeRegex(search), 'i');
    query.$or = [{ name: regex }, { genericName: regex }, { batchNo: regex }, { manufacturer: regex }];
  }
  if (filter === 'low') query.$expr = { $and: [{ $lte: ['$stock', '$reorderLevel'] }, { $gt: ['$stock', 0] }] };
  if (filter === 'out') query.stock = 0;
  if (filter === 'expired') query.expiryDate = { $ne: '', $lt: today };
  if (filter === 'expiring') query.expiryDate = { $gte: today, $lte: soon };

  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || DEFAULT_PAGE_SIZE));
  const total = await Medicine.countDocuments(query);
  const list = await Medicine.find(query).sort({ name: 1, expiryDate: 1 }).skip((page - 1) * limit).limit(limit);
  res.json({ data: list.map((m) => view(m, today)), total, page, pages: Math.max(1, Math.ceil(total / limit)) });
});

// GET /api/medicines/summary - counts for the stock header cards
router.get('/summary', async (req, res) => {
  const today = todayStr();
  const soon = addDays(today, EXPIRY_WINDOW_DAYS);
  const [total, low, out, expired, expiring] = await Promise.all([
    Medicine.countDocuments({}),
    Medicine.countDocuments({ $expr: { $and: [{ $lte: ['$stock', '$reorderLevel'] }, { $gt: ['$stock', 0] }] } }),
    Medicine.countDocuments({ stock: 0 }),
    Medicine.countDocuments({ expiryDate: { $ne: '', $lt: today } }),
    Medicine.countDocuments({ expiryDate: { $gte: today, $lte: soon } })
  ]);
  res.json({ total, low, out, expired, expiring, expiryWindowDays: EXPIRY_WINDOW_DAYS });
});

// GET /api/medicines/available?search= - in-stock, unexpired batches for the dispensing screen
router.get('/available', async (req, res) => {
  const today = todayStr();
  const query = { stock: { $gt: 0 }, $or: [{ expiryDate: '' }, { expiryDate: { $gte: today } }] };
  if (req.query.search) {
    const regex = new RegExp(escapeRegex(req.query.search), 'i');
    query.$and = [{ $or: [{ name: regex }, { genericName: regex }] }];
  }
  const list = await Medicine.find(query).sort({ name: 1, expiryDate: 1 }).limit(500);
  res.json(list.map((m) => view(m, today)));
});

router.post('/', requireRole(...MANAGE), async (req, res, next) => {
  try {
    const medicine = await Medicine.create(pickFields(req.body));
    res.status(201).json(view(medicine));
  } catch (err) {
    sendError(err, res, next);
  }
});

router.put('/:id', requireRole(...MANAGE), async (req, res, next) => {
  try {
    if (!isValidId(req.params.id)) return res.status(404).json({ message: 'Medicine not found' });
    const medicine = await Medicine.findById(req.params.id);
    if (!medicine) return res.status(404).json({ message: 'Medicine not found' });
    const data = pickFields(req.body);
    // A stock correction carries the figure the form was opened with, so it can't undo a sale made meanwhile.
    const changed = 'Stock changed while you were editing. Close the form, check the figure and try again.';
    if (data.stock !== undefined && req.body.stockWas !== undefined) {
      if (Number(req.body.stockWas) !== medicine.stock) return res.status(409).json({ message: changed });
      medicine.$where = { stock: medicine.stock };
    }
    medicine.set(data);
    await medicine.save();
    res.json(view(medicine));
  } catch (err) {
    if (err.name === 'DocumentNotFoundError') return res.status(409).json({ message: 'Stock changed just now. Please try again.' });
    sendError(err, res, next);
  }
});

// POST /api/medicines/:id/restock { quantity }
router.post('/:id/restock', requireRole(...MANAGE), async (req, res, next) => {
  try {
    if (!isValidId(req.params.id)) return res.status(404).json({ message: 'Medicine not found' });
    const quantity = Number(req.body.quantity);
    if (!Number.isInteger(quantity) || quantity <= 0) return res.status(400).json({ message: 'Quantity must be a whole number greater than zero' });
    const current = await Medicine.findById(req.params.id);
    if (current?.expiryDate && current.expiryDate < todayStr()) {
      return res.status(400).json({ message: 'This batch has expired. Add the new stock as a new medicine batch.' });
    }
    const medicine = await Medicine.findOneAndUpdate({ _id: req.params.id, isDeleted: { $ne: true } }, { $inc: { stock: quantity } }, { new: true });
    if (!medicine) return res.status(404).json({ message: 'Medicine not found' });
    res.json(view(medicine));
  } catch (err) {
    sendError(err, res, next);
  }
});

router.delete('/:id', requireRole('admin'), async (req, res, next) => {
  try {
    if (!isValidId(req.params.id)) return res.status(404).json({ message: 'Medicine not found' });
    const medicine = await Medicine.findById(req.params.id);
    if (!medicine) return res.status(404).json({ message: 'Medicine not found' });
    medicine.isDeleted = true;
    medicine.deletedAt = new Date();
    await medicine.save();
    res.json({ message: 'Medicine removed' });
  } catch (err) {
    sendError(err, res, next);
  }
});

module.exports = router;
