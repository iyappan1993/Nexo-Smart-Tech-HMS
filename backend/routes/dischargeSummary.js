const express = require('express');
const Visit = require('../models/Visit');
const EmergencyCase = require('../models/EmergencyCase');
const Patient = require('../models/Patient');
const PharmacySale = require('../models/PharmacySale');
const Invoice = require('../models/Invoice');
const { received, awaitingInsurer } = require('../utils/billMoney');
const { auth, requireRole } = require('../middleware/auth');
const { mongooseErrorResponse } = require('../utils/mongooseError');
const { DEFAULT_PAGE_SIZE } = require('../config/pagination');
const { isValidId, escapeRegex } = require('../utils/clinical');
const { todayStr, userName, bedChargesFor } = require('../utils/visits');

// Discharge Summary module: in-patient (IPD) and out-patient (OPD) visits, and emergency cases (ER).
const router = express.Router();
router.use(auth);

// "Admitted" means still in hospital on a visit, but closed (moved to a ward) on an emergency case.
const VISIT_STATUS = {
  active: ['Admitted', 'Registered', 'In Consultation'],
  done: ['Discharged', 'Completed']
};
const CASE_STATUS = {
  active: ['Waiting', 'In Treatment'],
  done: ['Admitted', 'Discharged', 'Referred', 'LAMA', 'Deceased']
};
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s));
const money = (n) => Math.round(n * 100) / 100;

const populateVisit = (q) =>
  q
    .populate('patient', 'name patientId age gender primaryPhone address bloodGroup email allergies')
    .populate('doctor', 'name lastName department qualification')
    .populate({ path: 'admission', populate: { path: 'bed', select: 'bedNumber ward' } });
const populateCase = (q) =>
  q
    .populate('patient', 'name patientId age gender primaryPhone address bloodGroup email allergies')
    .populate('doctor', 'name lastName department qualification');

const doctorName = (d) => (d ? [d.name, d.lastName].filter(Boolean).join(' ') : '');

const visitRow = (v) => ({
  id: v.id,
  type: v.type,
  visitNo: v.visitNo,
  status: v.status,
  closed: VISIT_STATUS.done.includes(v.status),
  patientName: v.patient?.name || 'Unknown',
  patientCode: v.patient?.patientId || '',
  patientAge: v.patient?.age ?? null,
  patientGender: v.patient?.gender || '',
  patientMobile: v.patient?.primaryPhone || '',
  doctorName: doctorName(v.doctor),
  department: v.department || v.doctor?.department || '',
  bedNumber: v.admission?.bed?.bedNumber || '',
  ward: v.admission?.bed?.ward || '',
  diagnosis: v.diagnosis || '',
  complaint: v.complaint || '',
  condition: v.discharge?.condition || '',
  inAt: v.startedAt || v.createdAt,
  outAt: v.endedAt || null
});

const caseRow = (c) => ({
  id: c.id,
  type: 'ER',
  visitNo: c.caseNo,
  status: c.status,
  closed: CASE_STATUS.done.includes(c.status),
  patientName: c.patient?.name || c.patientName || 'Unknown',
  patientCode: c.patient?.patientId || '',
  patientAge: c.patient?.age ?? c.age ?? null,
  patientGender: c.patient?.gender || c.gender || '',
  patientMobile: c.patient?.primaryPhone || c.phone || '',
  doctorName: doctorName(c.doctor),
  department: c.doctor?.department || '',
  bedNumber: '',
  ward: '',
  diagnosis: c.diagnosis || '',
  complaint: c.complaint || '',
  condition: '',
  inAt: c.arrivedAt || c.createdAt,
  outAt: c.closedAt || null
});

// GET /api/discharge-summaries?type=IPD|OPD|ER&status=active|done&from=&to=&search=&page=&limit=
router.get('/', async (req, res, next) => {
  try {
    const { type, status, from, to, search } = req.query;
    const visitQuery = { status: { $ne: 'Cancelled' } };
    const caseQuery = {};
    if (type === 'IPD' || type === 'OPD') visitQuery.type = type;
    if (VISIT_STATUS[status]) {
      visitQuery.status = { $in: VISIT_STATUS[status] };
      caseQuery.status = { $in: CASE_STATUS[status] };
    }
    if (isDate(from) || isDate(to)) {
      visitQuery.date = { ...(isDate(from) ? { $gte: from } : {}), ...(isDate(to) ? { $lte: to } : {}) };
      caseQuery.arrivedAt = {
        ...(isDate(from) ? { $gte: new Date(`${from}T00:00:00`) } : {}),
        ...(isDate(to) ? { $lte: new Date(`${to}T23:59:59.999`) } : {})
      };
    }
    if (search) {
      const regex = new RegExp(escapeRegex(search), 'i');
      const patients = await Patient.find({ $or: [{ name: regex }, { patientId: regex }, { primaryPhone: regex }] }).select('_id');
      const ids = patients.map((p) => p._id);
      visitQuery.$or = [{ patient: { $in: ids } }, { visitNo: regex }];
      caseQuery.$or = [{ patient: { $in: ids } }, { caseNo: regex }, { patientName: regex }];
    }

    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || DEFAULT_PAGE_SIZE));
    const withVisits = type !== 'ER';
    const withCases = !type || type === 'ER';
    // Both lists are cut at the end of the requested page, merged by age, then the page is taken.
    const upTo = page * limit;
    const [visits, cases, visitTotal, caseTotal] = await Promise.all([
      withVisits ? populateVisit(Visit.find(visitQuery).sort({ createdAt: -1 }).limit(upTo)) : [],
      withCases ? populateCase(EmergencyCase.find(caseQuery).sort({ createdAt: -1 }).limit(upTo)) : [],
      withVisits ? Visit.countDocuments(visitQuery) : 0,
      withCases ? EmergencyCase.countDocuments(caseQuery) : 0
    ]);
    const data = [
      ...visits.map((v) => ({ made: v.createdAt, row: visitRow(v) })),
      ...cases.map((c) => ({ made: c.createdAt, row: caseRow(c) }))
    ].sort((a, b) => b.made - a.made).slice(upTo - limit, upTo).map((x) => x.row);
    const total = visitTotal + caseTotal;
    res.json({ data, total, page, pages: Math.max(1, Math.ceil(total / limit)) });
  } catch (err) {
    next(err);
  }
});

router.get('/counts', async (req, res, next) => {
  try {
    const startOfDay = new Date(`${todayStr()}T00:00:00`);
    const [admitted, discharged, dischargedToday, outPatients, outPatientsToday, emergency] = await Promise.all([
      Visit.countDocuments({ type: 'IPD', status: 'Admitted' }),
      Visit.countDocuments({ type: 'IPD', status: 'Discharged' }),
      Visit.countDocuments({ type: 'IPD', status: 'Discharged', endedAt: { $gte: startOfDay } }),
      Visit.countDocuments({ type: 'OPD', status: { $ne: 'Cancelled' } }),
      Visit.countDocuments({ type: 'OPD', date: todayStr(), status: { $ne: 'Cancelled' } }),
      EmergencyCase.countDocuments({})
    ]);
    res.json({ admitted, discharged, dischargedToday, outPatients, outPatientsToday, emergency });
  } catch (err) {
    next(err);
  }
});

// Medicines the doctor ordered and the patient kept, with how to take them.
const prescribed = (record) => record.prescriptions
  .filter((p) => !p.returnedAt)
  .map((p) => ({ name: p.dispensedName || p.name, quantity: p.dispensedQuantity || p.quantity, dose: p.dose, frequency: p.frequency, days: p.days || null, instructions: p.dosage, at: p.at }));

const investigations = (record) => record.charges
  .filter((c) => c.labTest)
  .map((c) => ({ name: c.description.replace(/^Lab Test - /, ''), result: c.result?.text || '', orderedAt: c.at, resultAt: c.result?.at || null }));

// Every bill raised for this visit or case, plus whatever has not been billed yet.
async function billing(record, extraUnbilled = [], alsoMatch = []) {
  const saleIds = record.prescriptions.map((p) => p.sale).filter(Boolean);
  const sales = saleIds.length ? await PharmacySale.find({ _id: { $in: saleIds } }).select('invoice') : [];
  const ids = [record.invoice?._id || record.invoice, ...record.charges.map((c) => c.invoice), ...sales.map((s) => s.invoice)].filter(Boolean);
  const invoices = await Invoice.find({ $or: [{ _id: { $in: ids } }, ...alsoMatch], status: { $ne: 'Cancelled' } }).sort({ createdAt: 1 });

  const bills = invoices.map((i) => ({ invoiceNo: i.invoiceNo, what: i.items.map((x) => x.description).join(', '), amount: i.total, status: i.status }));
  // Once the closing bill exists, every charge without its own invoice is on it.
  const unbilled = record.invoice ? [] : [...extraUnbilled, ...record.charges.filter((c) => !c.invoice)].map((c) => ({ description: c.description, amount: c.amount }));
  const billed = money(bills.reduce((sum, b) => sum + b.amount, 0));
  // Money received on a bill that is still unpaid counts as paid, and what an insurer has approved is not due
  // from the patient.
  const paid = money(invoices.reduce((sum, i) => sum + (i.status === 'Paid' ? i.total : received(i)), 0));
  const insurer = money(invoices.reduce((sum, i) => sum + (i.status === 'Paid' ? 0 : awaitingInsurer(i)), 0));
  return { bills, unbilled, totals: { billed, paid, insurer, due: money(billed - paid - insurer), unbilled: money(unbilled.reduce((sum, c) => sum + c.amount, 0)) } };
}

const patientDetails = (p) => ({
  patientAddress: p?.address || '',
  patientBloodGroup: p?.bloodGroup || '',
  patientEmail: p?.email || '',
  allergies: p?.allergies || []
});

async function visitSummary(v) {
  await v.populate({ path: 'admissions', populate: { path: 'bed', select: 'bedNumber ward' } });
  const stays = [...(v.admissions || [])].sort((a, b) => a.admittedAt - b.admittedAt);
  // Older discharges from Bed Management only left a note on the bed stay, so use it when there is no summary.
  const lastStayNote = stays.filter((s) => s.status === 'Discharged').pop()?.notes || '';
  // Sales made at the Pharmacy counter and added to this visit have no prescription line.
  const saleIds = v.prescriptions.map((p) => p.sale).filter(Boolean);
  const counter = await PharmacySale.find({ visit: v._id, _id: { $nin: saleIds } }).sort({ createdAt: 1 });
  const openStay = v.type === 'IPD' && v.status === 'Admitted';

  return {
    ...visitRow(v),
    ...patientDetails(v.patient),
    doctorQualification: v.doctor?.qualification || '',
    vitals: v.vitals || {},
    advice: v.advice || '',
    followUpDate: v.followUpDate || '',
    summary: v.discharge?.summary || lastStayNote,
    followUpNotes: v.discharge?.followUp || '',
    disposition: '',
    stays: stays.map((s) => ({ id: s.id, bedNumber: s.bed?.bedNumber || '', ward: s.bed?.ward || '', from: s.admittedAt, to: s.endedAt || null })),
    progress: v.progress.map((p) => ({ id: p.id, kind: p.kind, text: p.text, vitals: p.vitals || null, byName: p.byName, at: p.at })),
    medicines: [
      ...prescribed(v),
      ...counter.flatMap((s) => s.items
        .filter((i) => i.quantity > (i.returned || 0))
        .map((i) => ({ name: i.name, quantity: i.quantity - (i.returned || 0), dose: '', frequency: '', days: null, instructions: '', at: s.createdAt })))
    ],
    investigations: investigations(v),
    ...(await billing(v, openStay ? await bedChargesFor(v) : [], [{ visitId: v._id }])),
    editedByName: v.summaryEditedByName || '',
    editedAt: v.summaryEditedAt || null
  };
}

async function caseSummary(c) {
  return {
    ...caseRow(c),
    ...patientDetails(c.patient),
    doctorQualification: c.doctor?.qualification || '',
    arrivalMode: c.arrivalMode,
    vitals: c.vitals || {},
    advice: c.advice || '',
    followUpDate: c.followUpDate || '',
    summary: c.treatment || '',
    followUpNotes: c.followUpNotes || '',
    disposition: c.disposition || '',
    stays: [],
    progress: c.notes.map((n) => ({ id: n.id, kind: n.kind, text: n.text, vitals: null, byName: n.byName, at: n.at })),
    medicines: prescribed(c),
    investigations: investigations(c),
    ...(await billing(c)),
    editedByName: c.summaryEditedByName || '',
    editedAt: c.summaryEditedAt || null
  };
}

// GET /api/discharge-summaries/:id - everything needed to print one visit's or case's summary
router.get('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!isValidId(id)) return res.status(404).json({ message: 'Record not found' });
    const visit = await populateVisit(Visit.findById(id));
    if (visit) return res.json(await visitSummary(visit));
    const found = await populateCase(EmergencyCase.findById(id));
    if (found) return res.json(await caseSummary(found));
    res.status(404).json({ message: 'Record not found' });
  } catch (err) {
    next(err);
  }
});

// PUT /api/discharge-summaries/:id - correct or complete the clinical text of a closed visit or case.
// Open ones are edited from OPD / IPD / Emergency, and discharging would overwrite anything entered here.
router.put('/:id', requireRole('admin', 'doctor'), async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!isValidId(id)) return res.status(404).json({ message: 'Record not found' });
    const visit = await Visit.findById(id);
    const record = visit || await EmergencyCase.findById(id);
    if (!record) return res.status(404).json({ message: 'Record not found' });
    if (!(visit ? VISIT_STATUS : CASE_STATUS).done.includes(record.status)) {
      return res.status(400).json({ message: 'The summary can be edited after the patient is discharged or the consultation or case is closed' });
    }

    const b = req.body;
    ['complaint', 'diagnosis', 'advice'].forEach((f) => {
      if (b[f] !== undefined) record[f] = b[f];
    });
    if (b.followUpDate !== undefined) {
      if (b.followUpDate && !isDate(b.followUpDate)) return res.status(400).json({ message: 'Invalid follow-up date' });
      record.followUpDate = b.followUpDate;
    }
    if (visit) {
      if (b.followUpNotes !== undefined) record.set('discharge.followUp', b.followUpNotes);
      if (record.type === 'IPD') {
        if (b.condition !== undefined) record.set('discharge.condition', b.condition);
        if (b.summary !== undefined) record.set('discharge.summary', b.summary);
      }
    } else {
      if (b.followUpNotes !== undefined) record.followUpNotes = b.followUpNotes;
      if (b.summary !== undefined) record.treatment = b.summary;
    }
    record.summaryEditedByName = userName(req.user);
    record.summaryEditedAt = new Date();
    await record.save();
    res.json({ message: 'Summary saved' });
  } catch (err) {
    const handled = mongooseErrorResponse(err);
    if (handled) return res.status(handled.status).json({ message: handled.message });
    next(err);
  }
});

module.exports = router;
