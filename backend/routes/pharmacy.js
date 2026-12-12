const express = require('express');
const Medicine = require('../models/Medicine');
const PharmacySale = require('../models/PharmacySale');
const Patient = require('../models/Patient');
const Visit = require('../models/Visit');
const EmergencyCase = require('../models/EmergencyCase');
const { auth, requireRole } = require('../middleware/auth');
const { mongooseErrorResponse } = require('../utils/mongooseError');
const { DEFAULT_PAGE_SIZE } = require('../config/pagination');
const { isValidId, escapeRegex, createNumbered, createInvoice } = require('../utils/clinical');
const { todayStr, userName } = require('../utils/visits');
const { createSale, returnSaleLine, SaleError, OPEN_STATUSES, OPEN_CASE_STATUSES } = require('../utils/pharmacySale');
const { generateInvoicePdf } = require('../utils/invoicePdf');
const { oneAtATime } = require('../utils/oneAtATime');

const router = express.Router();
router.use(auth);

const DISPENSERS = ['admin', 'receptionist'];

const sendError = (err, res, next) => {
  const handled = mongooseErrorResponse(err);
  if (handled) return res.status(handled.status).json({ message: handled.message });
  return next(err);
};

const saleView = (s) => ({
  id: s.id,
  saleNo: s.saleNo,
  patientId: s.patient?._id || s.patient || null,
  patientName: s.patient?.name || s.customerName || 'Walk-in customer',
  patientCode: s.patient?.patientId || '',
  visitId: s.visit?._id || s.visit || null,
  visitNo: s.visit?.visitNo || '',
  items: s.items,
  total: s.total,
  billing: s.billing,
  invoiceId: s.invoice?._id || s.invoice || null,
  invoiceNo: s.invoice?.invoiceNo || '',
  invoiceStatus: s.invoice?.status || '',
  notes: s.notes,
  paymentMode: s.paymentMode || '',
  dispensedByName: s.dispensedByName,
  createdAt: s.createdAt
});

const populateSale = (q) =>
  q.populate('patient', 'name patientId').populate('visit', 'visitNo').populate('invoice', 'invoiceNo status');

// GET /api/pharmacy/sales?search=&billing=&page=&limit=
router.get('/sales', async (req, res) => {
  const query = {};
  if (req.query.billing) query.billing = req.query.billing;
  if (req.query.search) {
    const regex = new RegExp(escapeRegex(req.query.search), 'i');
    const patients = await Patient.find({ $or: [{ name: regex }, { patientId: regex }, { primaryPhone: regex }] }).select('_id');
    query.$or = [{ patient: { $in: patients.map((p) => p._id) } }, { saleNo: regex }, { customerName: regex }];
  }
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || DEFAULT_PAGE_SIZE));
  const total = await PharmacySale.countDocuments(query);
  const list = await populateSale(PharmacySale.find(query).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit));
  res.json({ data: list.map(saleView), total, page, pages: Math.max(1, Math.ceil(total / limit)) });
});

// GET /api/pharmacy/prescriptions?status=pending|dispensed&type=OPD|IPD|ER&date=YYYY-MM-DD
// Visits and emergency cases with medicines the doctor ordered. A completed OPD visit stays pending: the patient collects after the consultation.
router.get('/prescriptions', async (req, res) => {
  const dispensed = req.query.status === 'dispensed';
  const match = { sale: dispensed ? { $ne: null } : null };
  if (/^\d{4}-\d{2}-\d{2}$/.test(req.query.date || '')) {
    const from = new Date(`${req.query.date}T00:00:00`);
    match.at = { $gte: from, $lt: new Date(from.getTime() + 24 * 60 * 60 * 1000) };
  }
  const query = { prescriptions: { $elemMatch: match } };
  if (!dispensed) query.status = { $ne: 'Cancelled' };
  if (['OPD', 'IPD'].includes(req.query.type)) query.type = req.query.type;

  const load = (Model, filter) => Model.find(filter)
    .sort({ updatedAt: -1 })
    .limit(200)
    .populate('patient', 'name patientId primaryPhone')
    .populate('doctor', 'name')
    .populate({ path: 'prescriptions.sale', select: 'saleNo billing invoice', populate: { path: 'invoice', select: 'invoiceNo status' } });
  const { type } = req.query;
  const [visits, cases] = await Promise.all([
    type === 'ER' ? [] : load(Visit, query),
    ['OPD', 'IPD'].includes(type) ? [] : load(EmergencyCase, { prescriptions: { $elemMatch: match } })
  ]);

  const wanted = (i) => (dispensed ? !!i.sale : !i.sale) && (!match.at || (i.at >= match.at.$gte && i.at < match.at.$lt));
  const records = [...visits, ...cases].sort((a, b) => b.updatedAt - a.updatedAt);
  res.json(records.map((v) => ({
    visitId: v.id,
    visitNo: v.visitNo || v.caseNo,
    type: v.caseNo ? 'ER' : v.type,
    status: v.status,
    open: (v.caseNo ? OPEN_CASE_STATUSES : OPEN_STATUSES).includes(v.status),
    patientId: v.patient?._id || null,
    patientName: v.patient?.name || v.patientName || 'Unknown',
    patientCode: v.patient?.patientId || '',
    patientMobile: v.patient?.primaryPhone || '',
    doctorName: v.doctor?.name || '',
    items: v.prescriptions.filter(wanted).map((i) => ({
      id: i.id,
      medicineId: i.medicine,
      name: i.name,
      quantity: i.quantity,
      dose: i.dose,
      frequency: i.frequency,
      days: i.days || null,
      dosage: i.dosage,
      at: i.at,
      saleNo: i.sale?.saleNo || '',
      billing: i.sale?.billing || '',
      returned: Boolean(i.returnedAt),
      givenName: i.dispensedName || '',
      givenQuantity: i.dispensedQuantity || null,
      invoiceNo: i.sale?.invoice?.invoiceNo || '',
      invoiceStatus: i.sale?.invoice?.status || ''
    }))
  })));
});

// GET /api/pharmacy/summary
router.get('/summary', async (req, res) => {
  const start = new Date(`${todayStr()}T00:00:00`);
  const [today, salesToday] = await Promise.all([
    PharmacySale.countDocuments({ createdAt: { $gte: start } }),
    PharmacySale.aggregate([{ $match: { createdAt: { $gte: start } } }, { $group: { _id: null, amount: { $sum: '$total' } } }])
  ]);
  res.json({ salesToday: today, revenueToday: salesToday[0]?.amount || 0 });
});

router.get('/sales/:id', async (req, res) => {
  if (!isValidId(req.params.id)) return res.status(404).json({ message: 'Sale not found' });
  const sale = await populateSale(PharmacySale.findById(req.params.id));
  if (!sale) return res.status(404).json({ message: 'Sale not found' });
  res.json(saleView(sale));
});

// GET /api/pharmacy/sales/:id/receipt - walk-in sales have no invoice, so they get a receipt of their own
router.get('/sales/:id/receipt', requireRole(...DISPENSERS), async (req, res, next) => {
  try {
    const sale = isValidId(req.params.id) ? await PharmacySale.findById(req.params.id) : null;
    if (!sale || sale.billing !== 'Cash') return res.status(404).json({ message: 'Receipts are for walk-in sales' });
    const { filePath } = await generateInvoicePdf({
      _id: sale._id,
      invoiceNo: sale.saleNo,
      createdAt: sale.createdAt,
      items: sale.items.map((i) => ({ description: i.name, quantity: i.quantity, amount: i.amount })),
      subtotal: sale.total,
      total: sale.total,
      status: 'Paid',
      paidAt: sale.createdAt,
      paymentMode: sale.paymentMode || 'Cash'
    }, { name: sale.customerName });
    res.download(filePath, `${sale.saleNo}.pdf`);
  } catch (err) {
    sendError(err, res, next);
  }
});

// POST /api/pharmacy/sales { patientId?, customerName?, visitId?, items: [{ medicineId, quantity }], notes? }
// - visitId   -> added as a charge on that open visit and billed with it
// - patientId -> a separate Unpaid invoice is raised
// - neither   -> cash walk-in sale (no invoice)
// prescription: { visitId, ids } marks those visit prescriptions as dispensed by this sale, and the visit decides
// the billing: OPD gets an unpaid invoice collected in Billing, an admitted IPD patient or an open emergency case has it added to that bill.
// prescription.type 'ER' means visitId is an emergency case.
// Sales against one visit or case queue up, so a prescription can't be dispensed twice.
router.post('/sales', requireRole(...DISPENSERS), oneAtATime((req) => req.body.prescription?.visitId || req.body.visitId), async (req, res, next) => {
  try {
    const { sale, warning } = await createSale(req.body, req.user);
    res.status(201).json({ ...saleView(await populateSale(PharmacySale.findById(sale._id))), ...(warning ? { warning } : {}) });
  } catch (err) {
    if (err instanceof SaleError) return res.status(err.status).json({ message: err.message, code: err.code });
    sendError(err, res, next);
  }
});

// POST /api/pharmacy/sales/:id/return { medicineId } - takes one medicine back into stock and off its bill
router.post('/sales/:id/return', requireRole('admin', 'receptionist', 'doctor'), async (req, res, next) => {
  try {
    const { name, quantity } = await returnSaleLine(req.params.id, req.body.medicineId, req.user);
    res.json({ message: `${name} x ${quantity} returned to stock` });
  } catch (err) {
    if (err instanceof SaleError) return res.status(err.status).json({ message: err.message });
    sendError(err, res, next);
  }
});

module.exports = router;
