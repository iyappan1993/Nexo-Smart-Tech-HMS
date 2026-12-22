// Day-end cash report: what each cashier took in (and paid back) by Cash, Card and UPI. It is read from the
// records that already hold the money, so there is no second ledger to fall out of step with them.
const express = require('express');
const Invoice = require('../models/Invoice');
const PharmacySale = require('../models/PharmacySale');
const InsuranceClaim = require('../models/InsuranceClaim');
const PatientAdvance = require('../models/PatientAdvance');
require('../models/Patient'); // populated below
const { auth, requireRole } = require('../middleware/auth');
const { money, received } = require('../utils/billMoney');
const { todayStr } = require('../utils/visits');

const router = express.Router();
router.use(auth, requireRole('admin', 'receptionist'));

const MODES = ['Cash', 'Card', 'UPI'];
const MAX_DAYS = 31;

// The screen sends the start and end of its own day, so a server in another time zone cuts the day correctly.
function readRange({ from, to }) {
  const start = new Date(from || `${todayStr()}T00:00:00`);
  const end = new Date(to || `${todayStr()}T23:59:59.999`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start > end) return null;
  if (end - start > MAX_DAYS * 24 * 60 * 60 * 1000) return null;
  return { $gte: start, $lte: end };
}

const emptyTotals = () => ({ Cash: 0, Card: 0, UPI: 0, total: 0 });
function addTo(totals, mode, amount) {
  totals[mode] = money(totals[mode] + amount);
  totals.total = money(totals.total + amount);
}

async function collections(range) {
  const inRange = (at) => at >= range.$gte && at <= range.$lte;
  const [paidBills, partBills, counterSales, advances] = await Promise.all([
    Invoice.find({ paidAt: range, paymentMode: { $in: MODES } }).populate('patientId', 'name').lean(),
    Invoice.find({ 'partPayments.at': range }).populate('patientId', 'name').lean(),
    PharmacySale.find({ billing: 'Cash', createdAt: range }).lean(),
    PatientAdvance.find({ createdAt: range }).populate('patient', 'name').lean()
  ]);
  const entry = (type, ref, patient, mode, amount, at, byName) => ({ type, ref, patient: patient || 'Removed patient', mode, amount: money(amount), at, byName: byName || 'Not recorded' });

  return [
    // What was collected when the bill was closed: the total less whatever had already come in.
    ...paidBills.map((i) => entry('Bill payment', i.invoiceNo, i.patientId?.name, i.paymentMode,
      i.total - received(i), i.paidAt, i.paidByName)),
    ...partBills.flatMap((i) => (i.partPayments || []).filter((p) => inRange(p.at))
      .map((p) => entry("Patient's share", i.invoiceNo, i.patientId?.name, p.mode, p.amount, p.at, p.byName))),
    ...counterSales.map((s) => entry('Pharmacy counter', s.saleNo, s.customerName || 'Walk-in customer',
      s.paymentMode || 'Cash', s.total, s.createdAt, s.dispensedByName)),
    // Refunds leave the drawer, so they count against the day. Advance used on a bill moves no money.
    ...advances.map((a) => entry(a.type === 'Refund' ? 'Advance refund' : 'Advance taken', a.receiptNo, a.patient?.name,
      a.mode, a.type === 'Refund' ? -a.amount : a.amount, a.createdAt, a.byName))
  ].filter((e) => e.amount !== 0).sort((a, b) => a.at - b.at);
}

// Insurer money reaches the bank, not a cashier, so it is listed apart from the drawer totals.
async function insurerReceipts(range) {
  const claims = await InsuranceClaim.find({ status: 'Settled', history: { $elemMatch: { status: 'Settled', at: range } } })
    .populate('patient', 'name').populate('invoice', 'invoiceNo').lean();
  return claims.map((c) => ({
    ref: c.claimNo,
    invoiceNo: c.invoice?.invoiceNo || '',
    patient: c.patient?.name || 'Removed patient',
    insurer: c.insurer || c.tpa,
    reference: c.settlementRef,
    amount: c.settledAmount,
    at: c.history.find((h) => h.status === 'Settled').at
  })).sort((a, b) => a.at - b.at);
}

// GET /api/cash-report?from=<ISO>&to=<ISO> (today when not given)
router.get('/', async (req, res, next) => {
  try {
    const range = readRange(req.query);
    if (!range) return res.status(400).json({ message: `Choose a valid period of up to ${MAX_DAYS} days` });
    const [entries, insurer] = await Promise.all([collections(range), insurerReceipts(range)]);

    const totals = emptyTotals();
    const byCashier = new Map();
    entries.forEach((e) => {
      addTo(totals, e.mode, e.amount);
      if (!byCashier.has(e.byName)) byCashier.set(e.byName, { name: e.byName, ...emptyTotals() });
      addTo(byCashier.get(e.byName), e.mode, e.amount);
    });

    res.json({
      entries,
      totals,
      cashiers: [...byCashier.values()].sort((a, b) => a.name.localeCompare(b.name)),
      insurer: { entries: insurer, total: money(insurer.reduce((sum, r) => sum + r.amount, 0)) }
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
