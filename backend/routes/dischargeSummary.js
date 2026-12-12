const express = require('express');
const Visit = require('../models/Visit');
const Patient = require('../models/Patient');
const PharmacySale = require('../models/PharmacySale');
const { auth, requireRole } = require('../middleware/auth');
const { mongooseErrorResponse } = require('../utils/mongooseError');
const { DEFAULT_PAGE_SIZE } = require('../config/pagination');
const { isValidId, escapeRegex } = require('../utils/clinical');
const { todayStr, userName } = require('../utils/visits');

// IPD (in-patient) and OPD (out-patient) visits for the Discharge Summary module.
const router = express.Router();
router.use(auth);

const STATUS_GROUPS = {
  active: ['Admitted', 'Registered', 'In Consultation'], // still in hospital / in consultation
  done: ['Discharged', 'Completed']
};
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s));

const populateBase = (q) =>
  q
    .populate('patient', 'name patientId age gender primaryPhone address bloodGroup email')
    .populate('doctor', 'name lastName department qualification')
    .populate({ path: 'admission', populate: { path: 'bed', select: 'bedNumber ward' } });

const row = (v) => ({
  id: v.id,
  type: v.type,
  visitNo: v.visitNo,
  status: v.status,
  patientName: v.patient?.name || 'Unknown',
  patientCode: v.patient?.patientId || '',
  patientAge: v.patient?.age ?? null,
  patientGender: v.patient?.gender || '',
  patientMobile: v.patient?.primaryPhone || '',
  doctorName: v.doctor ? [v.doctor.name, v.doctor.lastName].filter(Boolean).join(' ') : '',
  department: v.department || v.doctor?.department || '',
  bedNumber: v.admission?.bed?.bedNumber || '',
  ward: v.admission?.bed?.ward || '',
  diagnosis: v.diagnosis || '',
  complaint: v.complaint || '',
  condition: v.discharge?.condition || '',
  inAt: v.startedAt || v.createdAt,
  outAt: v.endedAt || null
});

// GET /api/discharge-summaries?type=IPD|OPD&status=active|done&from=&to=&search=&page=&limit=
router.get('/', async (req, res) => {
  const { type, status, from, to, search } = req.query;
  const query = { status: { $ne: 'Cancelled' } };
  if (type === 'IPD' || type === 'OPD') query.type = type;
  if (STATUS_GROUPS[status]) query.status = { $in: STATUS_GROUPS[status] };
  if (isDate(from) || isDate(to)) {
    query.date = { ...(isDate(from) ? { $gte: from } : {}), ...(isDate(to) ? { $lte: to } : {}) };
  }
  if (search) {
    const regex = new RegExp(escapeRegex(search), 'i');
    const patients = await Patient.find({ $or: [{ name: regex }, { patientId: regex }, { primaryPhone: regex }] }).select('_id');
    query.$or = [{ patient: { $in: patients.map((p) => p._id) } }, { visitNo: regex }];
  }

  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || DEFAULT_PAGE_SIZE));
  const total = await Visit.countDocuments(query);
  const list = await populateBase(Visit.find(query).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit));
  res.json({ data: list.map(row), total, page, pages: Math.max(1, Math.ceil(total / limit)) });
});

router.get('/counts', async (req, res) => {
  const startOfDay = new Date(`${todayStr()}T00:00:00`);
  const [admitted, discharged, dischargedToday, outPatients, outPatientsToday] = await Promise.all([
    Visit.countDocuments({ type: 'IPD', status: 'Admitted' }),
    Visit.countDocuments({ type: 'IPD', status: 'Discharged' }),
    Visit.countDocuments({ type: 'IPD', status: 'Discharged', endedAt: { $gte: startOfDay } }),
    Visit.countDocuments({ type: 'OPD', status: { $ne: 'Cancelled' } }),
    Visit.countDocuments({ type: 'OPD', date: todayStr(), status: { $ne: 'Cancelled' } })
  ]);
  res.json({ admitted, discharged, dischargedToday, outPatients, outPatientsToday });
});

// GET /api/discharge-summaries/:id - everything needed to print one visit's summary
router.get('/:id', async (req, res) => {
  if (!isValidId(req.params.id)) return res.status(404).json({ message: 'Visit not found' });
  const v = await populateBase(Visit.findById(req.params.id))
    .populate({ path: 'admissions', populate: { path: 'bed', select: 'bedNumber ward' } })
    .populate('invoice', 'invoiceNo status total')
    .populate('charges.invoice', 'invoiceNo status');
  if (!v) return res.status(404).json({ message: 'Visit not found' });

  const sales = await PharmacySale.find({ visit: v._id }).sort({ createdAt: 1 });
  const stays = [...(v.admissions || [])].sort((a, b) => a.admittedAt - b.admittedAt);
  // Discharges done from Bed Management only record a note on the bed stay, so use it when there is no summary.
  const lastStayNote = stays.filter((s) => s.status === 'Discharged').pop()?.notes || '';

  res.json({
    ...row(v),
    patientAddress: v.patient?.address || '',
    patientBloodGroup: v.patient?.bloodGroup || '',
    patientEmail: v.patient?.email || '',
    doctorQualification: v.doctor?.qualification || '',
    vitals: v.vitals || {},
    advice: v.advice || '',
    followUpDate: v.followUpDate || '',
    summary: v.discharge?.summary || lastStayNote,
    followUpNotes: v.discharge?.followUp || '',
    stays: stays.map((s) => ({
      id: s.id,
      bedNumber: s.bed?.bedNumber || '',
      ward: s.bed?.ward || '',
      from: s.admittedAt,
      to: s.endedAt || null
    })),
    progress: v.progress.map((p) => ({ id: p.id, kind: p.kind, text: p.text, byName: p.byName, at: p.at })),
    medicines: sales.flatMap((s) => s.items.map((i) => ({ name: i.name, quantity: i.quantity, at: s.createdAt }))),
    charges: v.charges.map((c) => ({
      id: c.id,
      description: c.invoice?.invoiceNo ? `${c.description} (billed in ${c.invoice.invoiceNo})` : c.description,
      amount: c.amount
    })),
    invoiceNo: v.invoice?.invoiceNo || '',
    invoiceStatus: v.invoice?.status || '',
    editedByName: v.summaryEditedByName || '',
    editedAt: v.summaryEditedAt || null
  });
});

// PUT /api/discharge-summaries/:id - correct or complete the clinical text of a closed visit.
// Open visits are edited from OPD / IPD, and discharging would overwrite anything entered here.
router.put('/:id', requireRole('admin', 'doctor'), async (req, res, next) => {
  try {
    if (!isValidId(req.params.id)) return res.status(404).json({ message: 'Visit not found' });
    const visit = await Visit.findById(req.params.id);
    if (!visit) return res.status(404).json({ message: 'Visit not found' });
    if (!STATUS_GROUPS.done.includes(visit.status)) {
      return res.status(400).json({ message: 'The summary can be edited after the patient is discharged or the consultation is completed' });
    }

    const b = req.body;
    ['complaint', 'diagnosis', 'advice'].forEach((f) => {
      if (b[f] !== undefined) visit[f] = b[f];
    });
    if (b.followUpDate !== undefined) {
      if (b.followUpDate && !isDate(b.followUpDate)) return res.status(400).json({ message: 'Invalid follow-up date' });
      visit.followUpDate = b.followUpDate;
    }
    if (b.followUpNotes !== undefined) visit.set('discharge.followUp', b.followUpNotes);
    if (visit.type === 'IPD') {
      if (b.condition !== undefined) visit.set('discharge.condition', b.condition);
      if (b.summary !== undefined) visit.set('discharge.summary', b.summary);
    }
    visit.summaryEditedByName = userName(req.user);
    visit.summaryEditedAt = new Date();
    await visit.save();
    res.json({ message: 'Summary saved' });
  } catch (err) {
    const handled = mongooseErrorResponse(err);
    if (handled) return res.status(handled.status).json({ message: handled.message });
    next(err);
  }
});

module.exports = router;
