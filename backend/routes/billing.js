const express = require('express');
const Invoice = require('../models/Invoice');
const Patient = require('../models/Patient');
const Visit = require('../models/Visit');
const EmergencyCase = require('../models/EmergencyCase');
const PharmacySale = require('../models/PharmacySale');
const DialysisSession = require('../models/DialysisSession');
const { insertInvoice, isValidId, escapeRegex } = require('../utils/clinical');
const { userName } = require('../utils/visits');
const { received, balanceDue, awaitingInsurer, patientDue, payableNow, insuranceBlock, sameReceived, NO_OPEN_CLAIM, UNTOUCHED } = require('../utils/billMoney');
const { advanceAccounts } = require('../utils/advances');
const { auth, requireRole } = require('../middleware/auth');
const { notifyBilling, notifyInvoicePdf, notifyDischarge } = require('../utils/notify');
const { generateInvoicePdf } = require('../utils/invoicePdf');
const { DEFAULT_PAGE_SIZE } = require('../config/pagination');

const router = express.Router();
router.use(auth);
router.use(requireRole('admin', 'receptionist')); // the same people who can open the Billing page

const money = (n) => Math.round(Number(n) * 100) / 100;

const view = (inv) => ({
  id: inv.id,
  invoiceNo: inv.invoiceNo,
  patientId: inv.patientId?._id,
  patientName: inv.patientId?.name || 'Unknown',
  visitNo: inv.visitId?.visitNo || '',
  doctorName: inv.visitId?.doctor?.name || '',
  items: inv.items,
  subtotal: inv.subtotal,
  discount: inv.discount,
  discountReason: inv.discountReason || '',
  tax: inv.tax || 0,
  total: inv.total,
  status: inv.status,
  createdAt: inv.createdAt,
  paidAt: inv.paidAt,
  paymentMode: inv.paymentMode || '',
  paidByName: inv.paidByName || '',
  cancelReason: inv.cancelReason || '',
  insurancePaid: inv.insurancePaid || 0,
  balance: inv.status === 'Paid' || inv.status === 'Cancelled' ? 0 : balanceDue(inv),
  openClaimNo: inv.openClaimNo || '',
  partPaid: inv.partPaid || 0,
  awaitingInsurer: inv.status === 'Paid' || inv.status === 'Cancelled' ? 0 : awaitingInsurer(inv),
  patientDue: inv.status === 'Paid' || inv.status === 'Cancelled' ? 0 : patientDue(inv),
  advanceUsed: inv.advanceUsed || 0,
  payable: payableNow(inv)
});

router.get('/', async (req, res, next) => {
  try {
    const { search, status } = req.query;
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || DEFAULT_PAGE_SIZE));

    const query = {};
    if (search) {
      // The patient's name lives on the patient, so matching patients and visits are looked up first.
      const regex = new RegExp(escapeRegex(search), 'i');
      const [patients, visits] = await Promise.all([
        Patient.find({ $or: [{ name: regex }, { patientId: regex }, { primaryPhone: regex }] }).select('_id'),
        Visit.find({ visitNo: regex }).select('_id')
      ]);
      query.$or = [
        { invoiceNo: regex },
        { patientId: { $in: patients.map((p) => p._id) } },
        { visitId: { $in: visits.map((v) => v._id) } }
      ];
    }
    const filtered = status && status !== 'All' && status !== 'All Status' ? { ...query, status } : query;

    const [invoices, total, groups] = await Promise.all([
      Invoice.find(filtered)
        .populate('patientId', 'name age gender primaryPhone')
        .populate({ path: 'visitId', select: 'visitNo doctor', populate: { path: 'doctor', select: 'name' } })
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
      Invoice.countDocuments(filtered),
      Invoice.aggregate([
        { $match: query },
        { $group: { _id: '$status', n: { $sum: 1 }, amount: { $sum: '$total' }, received: { $sum: { $add: [{ $ifNull: ['$insurancePaid', 0] }, { $ifNull: ['$partPaid', 0] }, { $ifNull: ['$advanceUsed', 0] }] } } } }
      ])
    ]);

    // Totals over every matching invoice, not just the page on screen.
    const stats = { paid: 0, paidAmount: 0, unpaid: 0, unpaidAmount: 0 };
    groups.forEach((g) => {
      if (g._id === 'Cancelled') return;
      const key = g._id === 'Paid' ? 'paid' : 'unpaid';
      stats[key] += g.n;
      // Money already received on a part-paid bill is collected, not due.
      const partial = key === 'unpaid' ? g.received : 0;
      stats[`${key}Amount`] = money(stats[`${key}Amount`] + g.amount - partial);
      stats.paidAmount = money(stats.paidAmount + partial);
    });

    // Unused advance of the patients on this page, so the screen can offer it against their bills.
    const accounts = await advanceAccounts(invoices.map((i) => i.patientId?._id).filter(Boolean));
    const data = invoices.map((i) => ({ ...view(i), advanceAvailable: accounts[String(i.patientId?._id)]?.balance || 0 }));

    res.json({ data, page, pages: Math.max(1, Math.ceil(total / limit)), total, limit, stats });
  } catch (err) {
    next(err);
  }
});

// Returns { items } ready to store, or { error }. `amount` is the line total (unit price x quantity).
function readItems(input) {
  if (!Array.isArray(input) || input.length === 0) return { error: 'Add at least one item' };
  const items = [];
  for (const [i, item] of input.entries()) {
    const description = String(item?.description || '').trim();
    const amount = money(item?.amount);
    const quantity = item?.quantity === undefined ? 1 : Number(item.quantity);
    if (!description || description.length > 200) return { error: `Item ${i + 1}: enter a description of up to 200 characters` };
    if (!Number.isFinite(amount) || amount <= 0) return { error: `Item ${i + 1}: amount must be greater than zero` };
    if (!Number.isInteger(quantity) || quantity < 1) return { error: `Item ${i + 1}: quantity must be a whole number of at least 1` };
    items.push({ description, amount, quantity });
  }
  return { items };
}

router.post('/', async (req, res, next) => {
  try {
    const { patientId } = req.body;
    const patient = isValidId(patientId) ? await Patient.findById(patientId) : null;
    if (!patient) return res.status(400).json({ message: 'Please select a patient' });
    const { items, error } = readItems(req.body.items);
    if (error) return res.status(400).json({ message: error });

    // Totals are worked out here; whatever the screen sends for them is ignored.
    const subtotal = money(items.reduce((sum, item) => sum + item.amount, 0));
    const discount = money(req.body.discount || 0);
    const tax = money(req.body.tax || 0);
    if (!Number.isFinite(tax) || tax < 0) return res.status(400).json({ message: 'Tax cannot be negative' });
    if (!Number.isFinite(discount) || discount < 0 || discount > subtotal + tax) {
      return res.status(400).json({ message: 'Discount must be between zero and the bill amount' });
    }

    const invoice = await insertInvoice({
      patientId,
      items,
      subtotal,
      discount,
      tax,
      total: money(subtotal + tax - discount),
      status: 'Unpaid',
      createdByName: userName(req.user)
    });

    res.status(201).json(invoice);

    notifyBilling({
      patientId: patient._id,
      patientName: patient.name,
      patientPhone: patient.primaryPhone,
      invoiceNo: invoice.invoiceNo,
      total: invoice.total,
      paid: false
    }).catch((err) => console.error('[Notify] billing (generated) failed:', err.message));
  } catch (err) {
    next(err);
  }
});

const findInvoice = (id) => (isValidId(id) ? Invoice.findById(id) : null);

// GET /api/billing/:id/pdf - Download invoice PDF
router.get('/:id/pdf', async (req, res, next) => {
  try {
    const invoice = await findInvoice(req.params.id)?.populate('patientId', 'name age gender primaryPhone patientId');
    if (!invoice) return res.status(404).json({ message: 'Invoice not found' });

    // Always rebuilt: invoice numbers can repeat (database reset or changed), so a file saved earlier under this
    // number may belong to another patient. It also keeps the status and patient details current.
    const { filePath } = await generateInvoicePdf(invoice, invoice.patientId);
    res.download(filePath, `${invoice.invoiceNo}.pdf`);
  } catch (err) {
    next(err);
  }
});

const PAYMENT_MODES = ['Cash', 'Card', 'UPI'];
const OPEN_INVOICE = { $nin: ['Paid', 'Cancelled'] };

// Why a change was refused: the invoice is missing, or already paid or cancelled.
async function refuse(id, res) {
  const current = await findInvoice(id);
  if (!current) return res.status(404).json({ message: 'Invoice not found' });
  if (current.openClaimNo && current.status !== 'Paid' && current.status !== 'Cancelled') {
    return res.status(400).json({ message: `${insuranceBlock(current)}. Settle or reject the claim in Insurance Claims first` });
  }
  return res.status(400).json({ message: current.status === 'Paid' ? 'This invoice is already paid' : 'This invoice is cancelled' });
}

// PUT /api/billing/:id/pay  body: { paymentMode: 'Cash' | 'Card' | 'UPI', notifyDischarge?: boolean }
router.put('/:id/pay', async (req, res, next) => {
  try {
    const current = await findInvoice(req.params.id);
    if (!current || current.status === 'Paid' || current.status === 'Cancelled' || current.openClaimNo) return refuse(req.params.id, res);
    if (!PAYMENT_MODES.includes(req.body.paymentMode)) return res.status(400).json({ message: 'Select the payment type: Cash, Card or UPI' });

    // Matched on status, so two cashiers cannot both record a payment.
    const invoice = await Invoice.findOneAndUpdate(
      { _id: req.params.id, status: OPEN_INVOICE, ...NO_OPEN_CLAIM },
      { status: 'Paid', paymentMode: req.body.paymentMode, paidAt: new Date(), paidByName: userName(req.user) },
      { new: true }
    ).populate('patientId', 'name patientId primaryPhone age gender');
    if (!invoice) return refuse(req.params.id, res);

    res.json(invoice);

    const patient = invoice.patientId;
    if (!patient) return;

    notifyBilling({
      patientId: patient._id,
      patientName: patient.name,
      patientPhone: patient.primaryPhone,
      invoiceNo: invoice.invoiceNo,
      total: invoice.total,
      paid: true
    }).catch((err) => console.error('[Notify] billing (paid) failed:', err.message));

    generateInvoicePdf(invoice, patient)
      .then(({ relativePath }) => {
        const mediaUrl = `${process.env.BASE_URL || 'http://localhost:5000'}${relativePath}`;
        return notifyInvoicePdf({
          patientId: patient._id,
          patientName: patient.name,
          patientPhone: patient.primaryPhone,
          invoiceNo: invoice.invoiceNo,
          mediaUrl
        });
      })
      .catch((err) => console.error('[Notify] invoice PDF failed:', err.message));

    if (req.body.notifyDischarge) {
      notifyDischarge({
        patientId: patient._id,
        patientName: patient.name,
        patientPhone: patient.primaryPhone,
        invoiceNo: invoice.invoiceNo
      }).catch((err) => console.error('[Notify] discharge failed:', err.message));
    }
  } catch (err) {
    next(err);
  }
});

// PUT /api/billing/:id/pay-share { paymentMode } - the patient's part of a bill once the insurer has approved
// a claim. The bill stays unpaid until the insurer's money is recorded.
router.put('/:id/pay-share', async (req, res, next) => {
  try {
    const current = await findInvoice(req.params.id);
    if (!current || current.status === 'Paid' || current.status === 'Cancelled') return refuse(req.params.id, res);
    if (!awaitingInsurer(current)) {
      return res.status(400).json({ message: 'The patient\'s share can be collected only after a claim is approved' });
    }
    const share = patientDue(current);
    if (share <= 0) return res.status(400).json({ message: 'There is nothing more for the patient to pay on this bill' });
    const { paymentMode } = req.body;
    if (!PAYMENT_MODES.includes(paymentMode)) return res.status(400).json({ message: 'Select the payment type: Cash, Card or UPI' });

    // Matched on what was read, so the share cannot be taken twice.
    const result = await Invoice.updateOne(
      {
        _id: current._id,
        status: OPEN_INVOICE,
        total: current.total,
        openClaimNo: current.openClaimNo,
        claimApproved: current.claimApproved,
        ...sameReceived(current)
      },
      {
        $set: { partPaid: money((current.partPaid || 0) + share) },
        $push: { partPayments: { amount: share, mode: paymentMode, at: new Date(), byName: userName(req.user) } }
      }
    );
    if (!result.matchedCount) return res.status(409).json({ message: 'The bill changed just now. Please try again.' });
    res.json({ message: `Patient's share of ${share} received`, amount: share });
  } catch (err) {
    next(err);
  }
});

// PUT /api/billing/:id/discount { discount, reason } - concession on an unpaid bill, including visit and
// discharge bills. 0 takes a discount off again.
router.put('/:id/discount', requireRole('admin'), async (req, res, next) => {
  try {
    const current = await findInvoice(req.params.id);
    if (!current || current.status === 'Paid' || current.status === 'Cancelled' || current.openClaimNo) return refuse(req.params.id, res);
    const discount = money(req.body.discount);
    const gross = money(current.subtotal + (current.tax || 0));
    const got = received(current);
    const most = money(gross - got); // money already received cannot be discounted away
    if (!Number.isFinite(discount) || discount < 0 || discount > most) {
      return res.status(400).json({ message: `Discount must be between zero and ${most}` });
    }
    const reason = String(req.body.reason || '').trim();
    if (discount > 0 && !reason) return res.status(400).json({ message: 'Please give the reason for the discount' });

    const change = { discount, total: money(gross - discount), discountReason: reason.slice(0, 200), discountByName: userName(req.user) };
    // Writing off everything not yet received leaves nothing to collect.
    if (got > 0 && change.total <= got) {
      const paymentMode = current.insurancePaid > 0 ? 'Insurance' : current.partPayments.at(-1)?.mode || 'Advance';
      Object.assign(change, { status: 'Paid', paymentMode, paidAt: new Date(), paidByName: userName(req.user) });
    }
    const result = await Invoice.updateOne(
      { _id: current._id, status: OPEN_INVOICE, total: current.total, ...NO_OPEN_CLAIM },
      change
    );
    if (!result.matchedCount) return res.status(409).json({ message: 'The bill changed just now. Please try again.' });
    res.json({ message: discount ? 'Discount applied' : 'Discount removed' });
  } catch (err) {
    next(err);
  }
});

// PUT /api/billing/:id/cancel { reason } - for an invoice typed in by mistake. Bills raised by a visit, case,
// pharmacy sale or dialysis session are corrected where they came from, so nothing is left unbilled.
router.put('/:id/cancel', requireRole('admin'), async (req, res, next) => {
  try {
    const current = await findInvoice(req.params.id);
    if (!current || current.status === 'Paid' || current.status === 'Cancelled') return refuse(req.params.id, res);
    const block = insuranceBlock(current);
    if (block) return res.status(400).json({ message: `${block}, so it cannot be cancelled` });
    const reason = String(req.body.reason || '').trim();
    if (!reason) return res.status(400).json({ message: 'Please give the reason for cancelling' });

    const id = current._id;
    const linked = current.visitId
      || await PharmacySale.exists({ invoice: id })
      || await Visit.exists({ $or: [{ invoice: id }, { 'charges.invoice': id }] })
      || await EmergencyCase.exists({ $or: [{ invoice: id }, { 'charges.invoice': id }] })
      || await DialysisSession.exists({ invoice: id });
    if (linked) {
      return res.status(400).json({ message: 'This bill comes from a visit, pharmacy sale or treatment, so it cannot be cancelled here. Return the medicine or remove the charge there, or give a discount.' });
    }

    const result = await Invoice.updateOne(
      { _id: id, status: OPEN_INVOICE, ...UNTOUCHED },
      { status: 'Cancelled', cancelReason: reason.slice(0, 200), cancelledByName: userName(req.user), cancelledAt: new Date() }
    );
    if (!result.matchedCount) return refuse(req.params.id, res);
    res.json({ message: 'Invoice cancelled' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
