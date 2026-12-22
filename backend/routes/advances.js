const express = require('express');
const PatientAdvance = require('../models/PatientAdvance');
const Invoice = require('../models/Invoice');
const Patient = require('../models/Patient');
const { auth, requireRole } = require('../middleware/auth');
const { mongooseErrorResponse } = require('../utils/mongooseError');
const { DEFAULT_PAGE_SIZE } = require('../config/pagination');
const { isValidId, escapeRegex, createNumbered } = require('../utils/clinical');
const { todayStr, userName } = require('../utils/visits');
const { oneAtATime } = require('../utils/oneAtATime');
const { money, balanceDue, payableNow, sameReceived, NO_OPEN_CLAIM } = require('../utils/billMoney');
const { advanceAccounts, advanceBalance } = require('../utils/advances');
const { sendAdvanceReceipt } = require('../utils/receiptPdf');

const router = express.Router();
router.use(auth);
router.use(requireRole('admin', 'receptionist'));

const OPEN_INVOICE = { $nin: ['Paid', 'Cancelled'] };
const MODES = ['Cash', 'Card', 'UPI'];
const byPatient = (req) => req.body.patientId; // one change to a patient's advance at a time

const bad = (res, message) => res.status(400).json({ message });
const sendError = (err, res, next) => {
  const handled = mongooseErrorResponse(err);
  if (handled) return res.status(handled.status).json({ message: handled.message });
  return next(err);
};

const view = (a) => ({
  id: a.id,
  receiptNo: a.receiptNo,
  type: a.type,
  patientId: a.patient?._id || a.patient,
  patientName: a.patient?.name || 'Unknown',
  patientCode: a.patient?.patientId || '',
  amount: a.amount,
  mode: a.mode,
  note: a.note,
  byName: a.byName,
  createdAt: a.createdAt
});

async function findPatient(id) {
  return isValidId(id) ? Patient.findById(id) : null;
}

// Returns the amount rounded to paise, or null when it is not a number above zero.
function amountOf(value) {
  const n = money(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

// GET /api/advances?search=&type=&page=&limit=
router.get('/', async (req, res, next) => {
  try {
    const { search, type } = req.query;
    const query = {};
    if (type) query.type = String(type);
    if (search) {
      const regex = new RegExp(escapeRegex(search), 'i');
      const patients = await Patient.find({ $or: [{ name: regex }, { patientId: regex }, { primaryPhone: regex }] }).select('_id');
      query.$or = [{ receiptNo: regex }, { patient: { $in: patients.map((p) => p._id) } }];
    }
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || DEFAULT_PAGE_SIZE));
    const total = await PatientAdvance.countDocuments(query);
    const list = await PatientAdvance.find(query).populate('patient', 'name patientId').sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit);
    res.json({ data: list.map(view), total, page, pages: Math.max(1, Math.ceil(total / limit)) });
  } catch (err) {
    next(err);
  }
});

// GET /api/advances/summary - money held for patients, and today's deposits and refunds
router.get('/summary', async (req, res, next) => {
  try {
    const start = new Date(`${todayStr()}T00:00:00`);
    const [accounts, today] = await Promise.all([
      advanceAccounts(),
      PatientAdvance.aggregate([{ $match: { createdAt: { $gte: start } } }, { $group: { _id: '$type', amount: { $sum: '$amount' } } }])
    ]);
    const held = Object.values(accounts).filter((a) => a.balance > 0);
    const todayOf = (type) => money(today.find((t) => t._id === type)?.amount || 0);
    res.json({
      held: money(held.reduce((sum, a) => sum + a.balance, 0)),
      patients: held.length,
      depositsToday: todayOf('Deposit'),
      refundsToday: todayOf('Refund')
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/advances/balance?patientId= - what this patient has paid, used, got back and still has
router.get('/balance', async (req, res, next) => {
  try {
    const patient = await findPatient(req.query.patientId);
    if (!patient) return res.status(404).json({ message: 'Patient not found' });
    const account = (await advanceAccounts([patient.id]))[patient.id];
    res.json(account || { deposited: 0, refunded: 0, used: 0, balance: 0 });
  } catch (err) {
    next(err);
  }
});

async function record(type, req, patient, amount) {
  const draft = new PatientAdvance({ receiptNo: 'TMP', type, patient: patient._id, amount, mode: req.body.mode, note: String(req.body.note || ''), byName: userName(req.user) });
  await draft.validate();
  const data = draft.toObject();
  delete data._id;
  delete data.receiptNo;
  const entry = await createNumbered(PatientAdvance, 'receiptNo', type === 'Deposit' ? 'ADV' : 'REF', data);
  return view(await PatientAdvance.findById(entry._id).populate('patient', 'name patientId'));
}

// POST /api/advances { patientId, amount, mode, note? } - take an advance
router.post('/', oneAtATime(byPatient), async (req, res, next) => {
  try {
    const patient = await findPatient(req.body.patientId);
    if (!patient) return bad(res, 'Please select a patient');
    const amount = amountOf(req.body.amount);
    if (amount === null) return bad(res, 'Amount must be greater than zero');
    res.status(201).json(await record('Deposit', req, patient, amount));
  } catch (err) {
    sendError(err, res, next);
  }
});

// POST /api/advances/refund { patientId, amount, mode, note } - give back unused advance (admin only)
router.post('/refund', requireRole('admin'), oneAtATime(byPatient), async (req, res, next) => {
  try {
    const patient = await findPatient(req.body.patientId);
    if (!patient) return bad(res, 'Please select a patient');
    const amount = amountOf(req.body.amount);
    if (amount === null) return bad(res, 'Amount must be greater than zero');
    if (!String(req.body.note || '').trim()) return bad(res, 'Please give the reason for the refund');
    const balance = await advanceBalance(patient.id);
    if (amount > balance) return bad(res, `Only ${balance} of this patient's advance is unused`);
    res.status(201).json(await record('Refund', req, patient, amount));
  } catch (err) {
    sendError(err, res, next);
  }
});

// POST /api/advances/apply { patientId, invoiceId, amount } - pay part or all of a bill from the advance
router.post('/apply', oneAtATime(byPatient), async (req, res, next) => {
  try {
    const { patientId, invoiceId } = req.body;
    const invoice = isValidId(invoiceId) ? await Invoice.findById(invoiceId) : null;
    if (!invoice) return res.status(404).json({ message: 'Invoice not found' });
    if (String(invoice.patientId) !== String(patientId)) return bad(res, 'This invoice belongs to another patient');
    if (invoice.status === 'Paid') return bad(res, 'This invoice is already paid');
    if (invoice.status === 'Cancelled') return bad(res, 'This invoice is cancelled');
    const payable = payableNow(invoice);
    if (payable <= 0) {
      return bad(res, invoice.openClaimNo
        ? `${invoice.invoiceNo} has claim ${invoice.openClaimNo}: the patient has nothing to pay on it right now`
        : 'There is nothing to pay on this invoice');
    }
    const amount = amountOf(req.body.amount);
    if (amount === null) return bad(res, 'Amount must be greater than zero');
    if (amount > payable) return bad(res, `The patient has only ${payable} to pay on this invoice`);
    const balance = await advanceBalance(invoice.patientId);
    if (amount > balance) return bad(res, `Only ${balance} of this patient's advance is unused`);

    const change = {
      $set: { advanceUsed: money((invoice.advanceUsed || 0) + amount) },
      $push: { advancePayments: { amount, at: new Date(), byName: userName(req.user) } }
    };
    const closes = !invoice.openClaimNo && amount >= balanceDue(invoice);
    if (closes) Object.assign(change.$set, { status: 'Paid', paymentMode: 'Advance', paidAt: new Date(), paidByName: userName(req.user) });

    // Matched on what was read, so a payment taken meanwhile cannot be paid for again.
    const result = await Invoice.updateOne(
      {
        _id: invoice._id,
        status: OPEN_INVOICE,
        total: invoice.total,
        ...sameReceived(invoice),
        ...(invoice.openClaimNo ? { openClaimNo: invoice.openClaimNo, claimApproved: invoice.claimApproved } : NO_OPEN_CLAIM)
      },
      change
    );
    if (!result.matchedCount) return res.status(409).json({ message: 'The bill changed just now. Please try again.' });
    res.json({ message: closes ? `${invoice.invoiceNo} paid from advance` : `${amount} from advance added to ${invoice.invoiceNo}` });
  } catch (err) {
    sendError(err, res, next);
  }
});

router.get('/:id/receipt', async (req, res, next) => {
  try {
    const entry = isValidId(req.params.id) ? await PatientAdvance.findById(req.params.id) : null;
    if (!entry) return res.status(404).json({ message: 'Receipt not found' });
    sendAdvanceReceipt(res, entry, await Patient.findById(entry.patient).setOptions({ includeDeleted: true }));
  } catch (err) {
    next(err);
  }
});

module.exports = router;
