const express = require('express');
const InsuranceClaim = require('../models/InsuranceClaim');
const Invoice = require('../models/Invoice');
const Patient = require('../models/Patient');
const { auth, requireRole } = require('../middleware/auth');
const { mongooseErrorResponse } = require('../utils/mongooseError');
const { DEFAULT_PAGE_SIZE } = require('../config/pagination');
const { isValidId, escapeRegex, createNumbered } = require('../utils/clinical');
const { userName } = require('../utils/visits');
const { oneAtATime } = require('../utils/oneAtATime');
const { money, received, balanceDue, patientDue, sameReceived, NO_OPEN_CLAIM } = require('../utils/billMoney');

const { STATUSES, ACTIVE } = InsuranceClaim;

const router = express.Router();
router.use(auth);
router.use(requireRole('admin', 'receptionist')); // claims are part of billing

const OPEN_INVOICE = { $nin: ['Paid', 'Cancelled'] };

const sendError = (err, res, next) => {
  const handled = mongooseErrorResponse(err);
  if (handled) return res.status(handled.status).json({ message: handled.message });
  return next(err);
};

const bad = (res, message) => res.status(400).json({ message });

const isOpenBill = (invoice) => invoice?.total !== undefined && invoice.status !== 'Paid' && invoice.status !== 'Cancelled';

const claimView = (c) => ({
  id: c.id,
  claimNo: c.claimNo,
  patientId: c.patient?._id || c.patient,
  patientName: c.patient?.name || 'Unknown',
  patientCode: c.patient?.patientId || '',
  patientMobile: c.patient?.primaryPhone || '',
  invoiceId: c.invoice?._id || c.invoice,
  invoiceNo: c.invoice?.invoiceNo || '',
  invoiceTotal: c.invoice?.total ?? null,
  invoiceStatus: c.invoice?.status || '',
  invoiceBalance: isOpenBill(c.invoice) ? balanceDue(c.invoice) : 0,
  patientDue: isOpenBill(c.invoice) ? patientDue(c.invoice) : 0,
  patientPaid: money((c.invoice?.partPaid || 0) + (c.invoice?.advanceUsed || 0)),
  insurer: c.insurer,
  tpa: c.tpa,
  policyNo: c.policyNo,
  preAuthNo: c.preAuthNo,
  claimedAmount: c.claimedAmount,
  approvedAmount: c.approvedAmount ?? null,
  settledAmount: c.settledAmount ?? null,
  settlementRef: c.settlementRef,
  rejectionReason: c.rejectionReason,
  notes: c.notes,
  status: c.status,
  history: c.history.map((h) => ({ status: h.status, at: h.at, byName: h.byName })),
  createdAt: c.createdAt
});

const populateClaim = (q) =>
  q.populate('patient', 'name patientId primaryPhone').populate('invoice', 'invoiceNo total status insurancePaid partPaid advanceUsed openClaimNo claimApproved');

const viewById = async (id) => claimView(await populateClaim(InsuranceClaim.findById(id)));

// The text fields a claim can be created or corrected with. Missing fields are left as they are.
const TEXT_FIELDS = ['insurer', 'tpa', 'policyNo', 'preAuthNo', 'notes'];
function applyText(claim, body) {
  TEXT_FIELDS.forEach((f) => {
    if (body[f] !== undefined) claim[f] = String(body[f] ?? '');
  });
}

// Returns the amount rounded to paise, or null when it is not a number above zero.
function amountOf(value) {
  const n = money(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

// GET /api/claims?status=&search=&page=&limit=
router.get('/', async (req, res, next) => {
  try {
    const { status, search } = req.query;
    const query = {};
    if (status) query.status = status === 'active' ? { $in: ACTIVE } : String(status);
    if (search) {
      const regex = new RegExp(escapeRegex(search), 'i');
      const [patients, invoices] = await Promise.all([
        Patient.find({ $or: [{ name: regex }, { patientId: regex }, { primaryPhone: regex }] }).select('_id'),
        Invoice.find({ invoiceNo: regex }).select('_id')
      ]);
      query.$or = [
        { claimNo: regex },
        { insurer: regex },
        { tpa: regex },
        { policyNo: regex },
        { preAuthNo: regex },
        { patient: { $in: patients.map((p) => p._id) } },
        { invoice: { $in: invoices.map((i) => i._id) } }
      ];
    }
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || DEFAULT_PAGE_SIZE));
    const total = await InsuranceClaim.countDocuments(query);
    const list = await populateClaim(InsuranceClaim.find(query).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit));
    res.json({ data: list.map(claimView), total, page, pages: Math.max(1, Math.ceil(total / limit)) });
  } catch (err) {
    next(err);
  }
});

// GET /api/claims/summary - how many claims are at each stage, and the money in each
router.get('/summary', async (req, res, next) => {
  try {
    const groups = await InsuranceClaim.aggregate([{
      $group: {
        _id: '$status',
        count: { $sum: 1 },
        claimed: { $sum: '$claimedAmount' },
        approved: { $sum: '$approvedAmount' },
        settled: { $sum: '$settledAmount' }
      }
    }]);
    const byStatus = Object.fromEntries(STATUSES.map((s) => [s, { count: 0, claimed: 0, approved: 0, settled: 0 }]));
    groups.forEach(({ _id, count, claimed, approved, settled }) => {
      byStatus[_id] = { count, claimed: money(claimed), approved: money(approved), settled: money(settled) };
    });
    res.json({ total: groups.reduce((sum, g) => sum + g.count, 0), byStatus });
  } catch (err) {
    next(err);
  }
});

// GET /api/claims/invoices?patientId= - the patient's bills a claim can still be raised on
router.get('/invoices', async (req, res, next) => {
  try {
    const { patientId } = req.query;
    if (!isValidId(patientId)) return res.json([]);
    const invoices = await Invoice.find({ patientId, status: OPEN_INVOICE, ...NO_OPEN_CLAIM }).sort({ createdAt: -1 });
    res.json(invoices
      .filter((i) => balanceDue(i) > 0)
      .map((i) => ({
        id: i.id,
        invoiceNo: i.invoiceNo,
        total: i.total,
        balance: balanceDue(i),
        createdAt: i.createdAt,
        what: i.items.map((x) => x.description).join(', ')
      })));
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const claim = isValidId(req.params.id) ? await populateClaim(InsuranceClaim.findById(req.params.id)) : null;
    if (!claim) return res.status(404).json({ message: 'Claim not found' });
    res.json(claimView(claim));
  } catch (err) {
    next(err);
  }
});

// POST /api/claims { patientId, invoiceId, insurer, tpa, policyNo, preAuthNo?, claimedAmount, notes? }
router.post('/', oneAtATime((req) => req.body.invoiceId), async (req, res, next) => {
  try {
    const { patientId, invoiceId } = req.body;
    const patient = isValidId(patientId) ? await Patient.findById(patientId) : null;
    if (!patient) return bad(res, 'Please select a patient');
    const invoice = isValidId(invoiceId) ? await Invoice.findById(invoiceId) : null;
    if (!invoice) return bad(res, 'Please select an invoice');
    if (String(invoice.patientId) !== patient.id) return bad(res, 'This invoice belongs to another patient');
    if (invoice.status === 'Cancelled') return bad(res, 'This invoice is cancelled, so a claim cannot be raised on it');
    if (invoice.status === 'Paid') return bad(res, 'This invoice is already paid, so a claim cannot be raised on it');
    if (invoice.openClaimNo) return bad(res, `This invoice already has an active claim (${invoice.openClaimNo})`);

    const claimedAmount = amountOf(req.body.claimedAmount);
    if (claimedAmount === null) return bad(res, 'Claimed amount must be greater than zero');
    const limit = balanceDue(invoice);
    if (claimedAmount > limit) {
      return bad(res, received(invoice) > 0
        ? `Claimed amount cannot be more than the invoice balance of ${limit}`
        : `Claimed amount cannot be more than the invoice total of ${limit}`);
    }

    const by = userName(req.user);
    const draft = new InsuranceClaim({
      claimNo: 'TMP',
      patient: patient._id,
      invoice: invoice._id,
      claimedAmount,
      createdByName: by,
      history: [{ status: 'Pre-Authorisation', byName: by }]
    });
    applyText(draft, req.body);
    await draft.validate();
    if (!draft.insurer && !draft.tpa) return bad(res, 'Enter the insurer or the TPA');

    // The invoice is reserved first: matched on having no claim, so it can never carry two active ones.
    const reserved = await Invoice.updateOne(
      { _id: invoice._id, status: OPEN_INVOICE, total: invoice.total, ...NO_OPEN_CLAIM },
      { openClaimNo: 'NEW' }
    );
    if (!reserved.matchedCount) return res.status(409).json({ message: 'The bill changed just now. Please try again.' });

    let claim;
    try {
      const data = draft.toObject();
      delete data._id;
      delete data.claimNo;
      claim = await createNumbered(InsuranceClaim, 'claimNo', 'CLM', data);
    } catch (err) {
      await Invoice.updateOne({ _id: invoice._id }, { openClaimNo: '' });
      throw err;
    }
    await Invoice.updateOne({ _id: invoice._id }, { openClaimNo: claim.claimNo });
    res.status(201).json(await viewById(claim._id));
  } catch (err) {
    sendError(err, res, next);
  }
});

// Finds the claim and checks it is at a stage where the action is allowed. Sends the reply itself if not.
async function claimAt(req, res, statuses) {
  const claim = isValidId(req.params.id) ? await InsuranceClaim.findById(req.params.id) : null;
  if (!claim) {
    res.status(404).json({ message: 'Claim not found' });
    return null;
  }
  if (!statuses.includes(claim.status)) {
    bad(res, ACTIVE.includes(claim.status)
      ? `This cannot be done while the claim is at ${claim.status}`
      : `This claim is already ${claim.status.toLowerCase()}`);
    return null;
  }
  return claim;
}

function moveTo(claim, status, user) {
  claim.status = status;
  claim.history.push({ status, byName: userName(user) });
}

// PUT /api/claims/:id - correct the details before the claim goes to the insurer
router.put('/:id', oneAtATime(), async (req, res, next) => {
  try {
    const claim = await claimAt(req, res, ['Pre-Authorisation']);
    if (!claim) return;
    applyText(claim, req.body);
    if (req.body.claimedAmount !== undefined) {
      const claimedAmount = amountOf(req.body.claimedAmount);
      if (claimedAmount === null) return bad(res, 'Claimed amount must be greater than zero');
      const invoice = await Invoice.findById(claim.invoice);
      if (!invoice || invoice.status === 'Cancelled') return bad(res, 'The invoice for this claim is cancelled');
      if (claimedAmount > balanceDue(invoice)) return bad(res, `Claimed amount cannot be more than ${balanceDue(invoice)}`);
      claim.claimedAmount = claimedAmount;
    }
    await claim.validate();
    if (!claim.insurer && !claim.tpa) return bad(res, 'Enter the insurer or the TPA');
    await claim.save();
    res.json(await viewById(claim._id));
  } catch (err) {
    sendError(err, res, next);
  }
});

// POST /api/claims/:id/submit { preAuthNo? }
router.post('/:id/submit', oneAtATime(), async (req, res, next) => {
  try {
    const claim = await claimAt(req, res, ['Pre-Authorisation']);
    if (!claim) return;
    if (req.body.preAuthNo !== undefined) claim.preAuthNo = String(req.body.preAuthNo ?? '');
    moveTo(claim, 'Submitted', req.user);
    await claim.save();
    res.json(await viewById(claim._id));
  } catch (err) {
    sendError(err, res, next);
  }
});

// POST /api/claims/:id/approve { approvedAmount } - less than the claimed amount is a partial approval
router.post('/:id/approve', oneAtATime(), async (req, res, next) => {
  try {
    const claim = await claimAt(req, res, ['Submitted']);
    if (!claim) return;
    const approvedAmount = amountOf(req.body.approvedAmount);
    if (approvedAmount === null) return bad(res, 'Approved amount must be greater than zero. Use Reject if nothing was approved');
    if (approvedAmount > claim.claimedAmount) return bad(res, `Approved amount cannot be more than the claimed amount of ${claim.claimedAmount}`);
    claim.approvedAmount = approvedAmount;
    moveTo(claim, 'Approved', req.user);
    await claim.save();
    // Recorded on the bill so the patient's share can be collected while the insurer's money is awaited.
    await Invoice.updateOne({ _id: claim.invoice, openClaimNo: claim.claimNo }, { claimApproved: approvedAmount });
    res.json(await viewById(claim._id));
  } catch (err) {
    sendError(err, res, next);
  }
});

// POST /api/claims/:id/reject { reason } - also used to withdraw a claim, e.g. the patient pays the bill instead
router.post('/:id/reject', oneAtATime(), async (req, res, next) => {
  try {
    const claim = await claimAt(req, res, ACTIVE);
    if (!claim) return;
    const reason = String(req.body.reason || '').trim();
    if (!reason) return bad(res, 'Please give the rejection reason');
    claim.rejectionReason = reason;
    moveTo(claim, 'Rejected', req.user);
    await claim.save();
    await Invoice.updateOne({ _id: claim.invoice, openClaimNo: claim.claimNo }, { openClaimNo: '', claimApproved: 0 });
    res.json(await viewById(claim._id));
  } catch (err) {
    sendError(err, res, next);
  }
});

// POST /api/claims/:id/settle { settledAmount, settlementRef? } - the insurer's money has arrived.
// A bill the money covers in full becomes Paid; otherwise it stays unpaid and the patient owes the rest.
router.post('/:id/settle', oneAtATime(), async (req, res, next) => {
  try {
    const claim = await claimAt(req, res, ['Approved']);
    if (!claim) return;
    const settledAmount = amountOf(req.body.settledAmount);
    if (settledAmount === null) return bad(res, 'Settled amount must be greater than zero');
    if (settledAmount > claim.approvedAmount) return bad(res, `Settled amount cannot be more than the approved amount of ${claim.approvedAmount}`);

    const invoice = await Invoice.findById(claim.invoice);
    if (!invoice || invoice.status === 'Cancelled') return bad(res, 'The invoice for this claim is cancelled');
    if (invoice.status === 'Paid') return bad(res, 'This invoice is already paid. Reject the claim instead');
    const balance = balanceDue(invoice);
    if (settledAmount > balance) return bad(res, `Settled amount cannot be more than the invoice balance of ${balance}`);

    claim.settledAmount = settledAmount;
    claim.settlementRef = String(req.body.settlementRef || '');
    moveTo(claim, 'Settled', req.user);
    await claim.validate(); // before the invoice changes, so a bad field can't leave the two out of step

    const change = { insurancePaid: money((invoice.insurancePaid || 0) + settledAmount), openClaimNo: '', claimApproved: 0 };
    if (settledAmount >= balance) {
      Object.assign(change, { status: 'Paid', paymentMode: 'Insurance', paidAt: new Date(), paidByName: userName(req.user) });
    }
    const result = await Invoice.updateOne(
      {
        _id: invoice._id,
        status: OPEN_INVOICE,
        total: invoice.total,
        openClaimNo: claim.claimNo,
        ...sameReceived(invoice)
      },
      change
    );
    if (!result.matchedCount) return res.status(409).json({ message: 'The bill changed just now. Please try again.' });
    await claim.save();
    res.json(await viewById(claim._id));
  } catch (err) {
    sendError(err, res, next);
  }
});

module.exports = router;
