const express = require('express');
const Visit = require('../models/Visit');
const EmergencyCase = require('../models/EmergencyCase');
const Invoice = require('../models/Invoice');
const PharmacySale = require('../models/PharmacySale');
const Patient = require('../models/Patient');
const Doctor = require('../models/Doctor');
const { auth, requireRole } = require('../middleware/auth');
const { isValidId } = require('../utils/clinical');
const { todayStr } = require('../utils/visits');
const { received } = require('../utils/billMoney');

const router = express.Router();
router.use(auth, requireRole('admin', 'receptionist'));

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const day = (d) => new Date(d).toLocaleDateString('en-CA'); // local YYYY-MM-DD
const id = (v) => String(v?._id || v || '');
const sum = (list, key) => list.reduce((t, x) => t + (x[key] || 0), 0);

function category(description) {
  const d = String(description || '');
  if (/^lab test/i.test(d)) return 'Lab Test';
  if (/consultation/i.test(d)) return 'Doctor Consultation';
  if (/\bbed\b/i.test(d)) return 'Bed Charges';
  if (/^pharmacy /i.test(d) || / x \d+$/.test(d)) return 'Medicine';
  return 'Other Service';
}

// GET /api/reports?from=YYYY-MM-DD&to=YYYY-MM-DD&doctorId=
// Accounts, revenue, lab and pharmacy activity (also month by month) and the patients seen in the period.
router.get('/', async (req, res, next) => {
  try {
    const today = todayStr();
    const from = req.query.from || `${today.slice(0, 4)}-01-01`;
    const to = req.query.to || today;
    const doctorId = req.query.doctorId || '';
    if (!DATE.test(from) || !DATE.test(to)) return res.status(400).json({ message: 'Dates must be in YYYY-MM-DD format' });
    if (from > to) return res.status(400).json({ message: 'Start date cannot be after the end date' });
    if (doctorId && !isValidId(doctorId)) return res.status(400).json({ message: 'Invalid doctor' });

    const start = new Date(`${from}T00:00:00`);
    const end = new Date(`${to}T23:59:59.999`);
    const range = { $gte: start, $lte: end };
    const inRange = (d) => d && new Date(d) >= start && new Date(d) <= end;

    // All visits and emergency cases are needed to know which doctor each bill, test and sale belongs to.
    const [visits, cases, invoices, sales, doctors] = await Promise.all([
      Visit.find({}).select('patient doctor date type status charges prescriptions invoice').lean(),
      EmergencyCase.find({}).select('patient patientName phone doctor arrivedAt status charges prescriptions invoice').lean(),
      Invoice.find({ createdAt: range, status: { $ne: 'Cancelled' } }).sort({ createdAt: -1 }).lean(),
      PharmacySale.find({ createdAt: range }).lean(),
      Doctor.find({}).select('name').lean()
    ]);
    const records = [...visits, ...cases];
    const forDoctor = (record) => !doctorId || id(record?.doctor) === doctorId;

    const byRecord = new Map(records.map((r) => [id(r), r]));
    const byInvoice = new Map();
    const bySale = new Map();
    records.forEach((r) => {
      if (r.invoice) byInvoice.set(id(r.invoice), r);
      (r.charges || []).forEach((c) => c.invoice && byInvoice.set(id(c.invoice), r));
      (r.prescriptions || []).forEach((p) => p.sale && bySale.set(id(p.sale), r));
    });

    const bills = invoices.filter((i) => forDoctor(byInvoice.get(id(i)) || byRecord.get(id(i.visitId))));
    const pharmacy = sales.filter((s) => forDoctor(bySale.get(id(s)) || byRecord.get(id(s.visit))));
    const labs = [];
    records.filter(forDoctor).forEach((r) => (r.charges || []).forEach((c) => {
      if (c.labTest && inRange(c.at)) labs.push({ name: c.description.replace(/^Lab Test - /i, ''), amount: c.amount, at: c.at });
    }));

    // Walk-in sales have no invoice: the money was taken at the counter.
    const counter = pharmacy.filter((s) => s.billing === 'Cash');
    const paid = bills.filter((i) => i.status === 'Paid');
    const categories = new Map();
    const addCategory = (key, amount) => categories.set(key, (categories.get(key) || 0) + amount);
    bills.forEach((i) => {
      // Spread the discount or tax over the lines, so the categories add up to what was billed.
      const gross = sum(i.items || [], 'amount');
      (i.items || []).forEach((item) => addCategory(category(item.description), gross ? (item.amount * i.total) / gross : 0));
    });
    counter.forEach((s) => addCategory('Medicine', s.total));

    // A part-paid bill counts only what has been received; a paid one counts its total, once.
    const collectedOn = (i) => (i.status === 'Paid' ? i.total : received(i));
    const months = new Map();
    const month = (at) => {
      const key = day(at).slice(0, 7);
      if (!months.has(key)) months.set(key, { month: key, billed: 0, collected: 0, labTests: 0, labAmount: 0, pharmacySales: 0, pharmacyAmount: 0 });
      return months.get(key);
    };
    bills.forEach((i) => { const m = month(i.createdAt); m.billed += i.total; m.collected += collectedOn(i); });
    counter.forEach((s) => { const m = month(s.createdAt); m.billed += s.total; m.collected += s.total; });
    labs.forEach((l) => { const m = month(l.at); m.labTests += 1; m.labAmount += l.amount; });
    pharmacy.forEach((s) => { const m = month(s.createdAt); m.pharmacySales += 1; m.pharmacyAmount += s.total; });

    const tests = new Map();
    labs.forEach((l) => {
      const t = tests.get(l.name) || { name: l.name, count: 0, amount: 0 };
      t.count += 1;
      t.amount += l.amount;
      tests.set(l.name, t);
    });
    const medicines = new Map();
    pharmacy.forEach((s) => s.items.forEach((item) => {
      const m = medicines.get(item.name) || { name: item.name, count: 0, amount: 0 };
      const returned = item.returned || 0;
      if (item.quantity === returned) return;
      m.count += item.quantity - returned;
      m.amount += item.amount - item.price * returned;
      medicines.set(item.name, m);
    }));

    // Patients seen: one row each, with how often and when they last came.
    const encounters = [
      ...visits.filter((v) => v.status !== 'Cancelled' && v.date >= from && v.date <= to).map((v) => ({ ...v, on: v.date, kind: v.type })),
      ...cases.filter((c) => inRange(c.arrivedAt)).map((c) => ({ ...c, on: day(c.arrivedAt), kind: 'ER' }))
    ].filter(forDoctor);
    const patientIds = [...new Set([...encounters.map((e) => id(e.patient)), ...bills.map((i) => id(i.patientId))].filter(Boolean))];
    const registered = new Map((await Patient.find({ _id: { $in: patientIds } }).select('name patientId age gender primaryPhone').lean()).map((p) => [id(p), p]));
    const doctorName = new Map(doctors.map((d) => [id(d), d.name]));

    const seen = new Map();
    encounters.forEach((e) => {
      const p = registered.get(id(e.patient));
      const key = id(e.patient) || id(e);
      const row = seen.get(key) || {
        id: key, patientId: p?.patientId || '', name: p?.name || e.patientName || 'Unknown', age: p?.age ?? null,
        gender: p?.gender || '', phone: p?.primaryPhone || e.phone || '', visits: 0, types: new Set(), doctors: new Set(), lastVisit: ''
      };
      row.visits += 1;
      row.types.add(e.kind);
      if (doctorName.has(id(e.doctor))) row.doctors.add(doctorName.get(id(e.doctor)));
      if (e.on > row.lastVisit) row.lastVisit = e.on;
      seen.set(key, row);
    });

    const billed = sum(bills, 'total') + sum(counter, 'total');
    const collected = bills.reduce((t, i) => t + collectedOn(i), 0) + sum(counter, 'total');
    res.json({
      from,
      to,
      summary: {
        billed, collected, outstanding: billed - collected,
        invoices: bills.length, paidInvoices: paid.length,
        labTests: labs.length, labAmount: sum(labs, 'amount'),
        pharmacySales: pharmacy.length, pharmacyAmount: sum(pharmacy, 'total'),
        patients: seen.size
      },
      revenueByCategory: [...categories].map(([name, amount]) => ({ name, amount: Math.round(amount * 100) / 100 })).sort((a, b) => b.amount - a.amount),
      monthly: [...months.values()].sort((a, b) => a.month.localeCompare(b.month)),
      labTests: [...tests.values()].sort((a, b) => b.count - a.count),
      medicines: [...medicines.values()].sort((a, b) => b.amount - a.amount),
      accounts: [
        ...bills.map((i) => ({
          id: id(i), invoiceNo: i.invoiceNo, date: i.createdAt, status: i.status, total: i.total, paymentMode: i.paymentMode || '',
          patientName: registered.get(id(i.patientId))?.name || 'Removed patient'
        })),
        ...counter.map((s) => ({
          id: id(s), invoiceNo: s.saleNo, date: s.createdAt, status: 'Paid', total: s.total, paymentMode: s.paymentMode || 'Cash',
          patientName: s.customerName || 'Walk-in customer'
        }))
      ].sort((a, b) => new Date(b.date) - new Date(a.date)),
      patients: [...seen.values()]
        .map((r) => ({ ...r, types: [...r.types].join(', '), doctors: [...r.doctors].join(', ') }))
        .sort((a, b) => b.lastVisit.localeCompare(a.lastVisit) || a.name.localeCompare(b.name))
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
