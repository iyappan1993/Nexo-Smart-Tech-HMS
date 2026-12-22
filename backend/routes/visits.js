const express = require('express');
const Visit = require('../models/Visit');
const Patient = require('../models/Patient');
const Doctor = require('../models/Doctor');
const Appointment = require('../models/Appointment');
const LabTest = require('../models/LabTest');
const { buildPrescriptions, saveAndBill, SaleError } = require('../utils/prescriptions');
const { isMedicineCharge } = require('../utils/pharmacySale');
const Invoice = require('../models/Invoice');
const PharmacySale = require('../models/PharmacySale');
const { auth, requireRole } = require('../middleware/auth');
const { mongooseErrorResponse } = require('../utils/mongooseError');
const { createInvoice } = require('../utils/clinical');
const { insuranceBlock, UNTOUCHED } = require('../utils/billMoney');
const { oneAtATime } = require('../utils/oneAtATime');
const { DEFAULT_PAGE_SIZE } = require('../config/pagination');
const { todayStr, userName, createVisit, nextToken, invoiceVisit } = require('../utils/visits');

const router = express.Router();
router.use(auth);
// Completing, cancelling, charging and prescribing on one visit never overlap.
router.post('/:id/:action', oneAtATime());
router.delete('/:id/:list/:itemId', oneAtATime());

const FRONT_DESK = ['admin', 'receptionist', 'nurse']; // check-in
const CLINICAL = ['admin', 'doctor']; // consult, complete, doctor notes
const BILLERS = ['admin', 'receptionist', 'doctor'];
const OPEN_STATUSES = ['Registered', 'In Consultation', 'Admitted'];
const isValidId = (id) => /^[a-f\d]{24}$/i.test(String(id));
const VITAL_FIELDS = ['bp', 'pulse', 'temperature', 'spo2', 'respRate', 'weight', 'height'];

// Empty inputs are dropped so they don't fail the numeric range checks.
function cleanVitals(input) {
  const out = {};
  VITAL_FIELDS.forEach((f) => {
    const v = input?.[f];
    if (v === undefined || v === null || v === '') return;
    out[f] = f === 'bp' ? String(v).trim() : Number(v);
  });
  return out;
}

const visitView = (v, full = false) => {
  const base = {
    id: v.id,
    type: v.type,
    visitNo: v.visitNo,
    patientId: v.patient?._id || v.patient,
    patientName: v.patient?.name || 'Unknown',
    patientCode: v.patient?.patientId || '',
    patientMobile: v.patient?.primaryPhone || '',
    patientAge: v.patient?.age ?? null,
    patientGender: v.patient?.gender || '',
    doctorId: v.doctor?._id || null,
    doctorName: v.doctor?.name || '',
    department: v.department,
    date: v.date,
    tokenNo: v.tokenNo || null,
    status: v.status,
    appointmentId: v.appointment || null,
    complaint: v.complaint,
    diagnosis: v.diagnosis,
    bedNumber: v.admission?.bed?.bedNumber || '',
    ward: v.admission?.bed?.ward || '',
    bedId: v.admission?.bed?._id || null,
    startedAt: v.startedAt || v.createdAt,
    endedAt: v.endedAt || null,
    invoiceId: v.invoice?._id || v.invoice || null,
    createdAt: v.createdAt
  };
  if (!full) return base;
  return {
    ...base,
    vitals: v.vitals || {},
    advice: v.advice,
    followUpDate: v.followUpDate,
    opdVisitId: v.opdVisit?._id || v.opdVisit || null,
    opdVisitNo: v.opdVisit?.visitNo || '',
    progress: v.progress,
    discharge: v.discharge,
    charges: v.charges,
    prescriptions: v.prescriptions,
    invoiceNo: v.invoice?.invoiceNo || '',
    invoiceStatus: v.invoice?.status || '',
    createdByName: v.createdByName
  };
};

// Medicine sales billed on their own invoice (OPD), which the visit's charges don't include.
async function medicineBills(visit) {
  const ids = visit.prescriptions.map((p) => p.sale).filter(Boolean);
  if (ids.length === 0) return [];
  const sales = await PharmacySale.find({ _id: { $in: ids }, billing: 'Invoice' }).sort({ createdAt: 1 }).populate('invoice', 'invoiceNo status total');
  return sales.map((s) => ({
    saleNo: s.saleNo,
    invoiceNo: s.invoice?.invoiceNo || '',
    status: s.invoice?.status || 'Not billed',
    amount: s.invoice && s.invoice.status !== 'Cancelled' ? s.invoice.total : s.total
  }));
}

const populateVisit = (q) =>
  q
    .populate('patient', 'name patientId primaryPhone age gender')
    .populate('doctor', 'name')
    .populate({ path: 'admission', populate: { path: 'bed', select: 'bedNumber ward' } });

const sendError = (err, res, next) => {
  const handled = mongooseErrorResponse(err);
  if (handled) return res.status(handled.status).json({ message: handled.message });
  return next(err);
};

// GET /api/visits?type=&status=&date=&doctorId=&patientId=&search=&page=&limit=
router.get('/', async (req, res) => {
  const query = {};
  const { type, status, date, doctorId, patientId, search } = req.query;
  if (type) query.type = type;
  if (status) query.status = status === 'open' ? { $in: OPEN_STATUSES } : status;
  if (date) query.date = date;
  if (isValidId(doctorId)) query.doctor = doctorId;
  if (isValidId(patientId)) query.patient = patientId;

  if (search) {
    const term = String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(term, 'i');
    const patients = await Patient.find({ $or: [{ name: regex }, { patientId: regex }, { primaryPhone: regex }] }).select('_id');
    query.$or = [{ patient: { $in: patients.map((p) => p._id) } }, { visitNo: regex }];
  }

  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || DEFAULT_PAGE_SIZE));
  // The OPD queue reads best in arrival order; everything else is newest first.
  const sort = type === 'OPD' && date ? { tokenNo: 1, createdAt: 1 } : { createdAt: -1 };
  const total = await Visit.countDocuments(query);
  const list = await populateVisit(Visit.find(query).sort(sort).skip((page - 1) * limit).limit(limit));
  res.json({ data: list.map((v) => visitView(v)), total, page, pages: Math.max(1, Math.ceil(total / limit)) });
});

// GET /api/visits/summary - counts for the OPD / IPD headers and the dashboard
router.get('/summary', async (req, res) => {
  const today = todayStr();
  const [opdToday, opdByStatus, ipdAdmitted, ipdDischargedToday] = await Promise.all([
    Visit.countDocuments({ type: 'OPD', date: today, status: { $ne: 'Cancelled' } }),
    Visit.aggregate([{ $match: { type: 'OPD', date: today } }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
    Visit.countDocuments({ type: 'IPD', status: 'Admitted' }),
    Visit.countDocuments({ type: 'IPD', status: 'Discharged', endedAt: { $gte: new Date(`${today}T00:00:00`) } })
  ]);
  const by = Object.fromEntries(opdByStatus.map((s) => [s._id, s.n]));
  res.json({
    opdToday,
    opdWaiting: by.Registered || 0,
    opdInConsultation: by['In Consultation'] || 0,
    opdCompleted: by.Completed || 0,
    ipdAdmitted,
    ipdDischargedToday
  });
});

router.get('/:id', async (req, res) => {
  if (!isValidId(req.params.id)) return res.status(404).json({ message: 'Visit not found' });
  const visit = await populateVisit(Visit.findById(req.params.id))
    .populate('opdVisit', 'visitNo')
    .populate('invoice', 'invoiceNo status')
    .populate('charges.invoice', 'invoiceNo status');
  if (!visit) return res.status(404).json({ message: 'Visit not found' });
  res.json({ ...visitView(visit, true), medicineBills: await medicineBills(visit) });
});

// POST /api/visits/opd - check a patient in (walk-in, or from a scheduled appointment)
router.post('/opd', requireRole(...FRONT_DESK), async (req, res, next) => {
  try {
    const { patientId, appointmentId, complaint } = req.body;
    let { doctorId } = req.body;

    let appointment = null;
    if (appointmentId) {
      if (!isValidId(appointmentId)) return res.status(400).json({ message: 'Invalid appointment' });
      appointment = await Appointment.findById(appointmentId);
      if (!appointment) return res.status(404).json({ message: 'Appointment not found' });
      if (appointment.status !== 'Scheduled') return res.status(400).json({ message: `This appointment is ${appointment.status.toLowerCase()}` });
      if (await Visit.exists({ appointment: appointment._id, status: { $ne: 'Cancelled' } })) {
        return res.status(400).json({ message: 'This appointment is already checked in' });
      }
    }
    const pId = appointment ? appointment.patientId : patientId;
    doctorId = appointment ? appointment.doctorId : doctorId;
    if (!isValidId(pId)) return res.status(400).json({ message: 'Please select a patient' });
    if (!isValidId(doctorId)) return res.status(400).json({ message: 'Please select a doctor' });

    const [patient, doctor] = await Promise.all([Patient.findById(pId), Doctor.findById(doctorId)]);
    if (!patient) return res.status(404).json({ message: 'Patient not found' });
    if (!doctor) return res.status(404).json({ message: 'Doctor not found' });

    const date = todayStr();
    const active = await Visit.findOne({ type: 'OPD', patient: patient._id, date, status: { $in: ['Registered', 'In Consultation'] } });
    if (active) return res.status(400).json({ message: `${patient.name} is already checked in (${active.visitNo})` });

    const visit = await createVisit({
      type: 'OPD',
      patient: patient._id,
      doctor: doctor._id,
      department: doctor.department || '',
      date,
      tokenNo: await nextToken(doctor._id, date),
      status: 'Registered',
      appointment: appointment?._id || null,
      complaint: complaint || appointment?.reason || '',
      startedAt: new Date(),
      createdByName: userName(req.user)
    });
    res.status(201).json(visitView(await populateVisit(Visit.findById(visit._id))));
  } catch (err) {
    sendError(err, res, next);
  }
});

// Loads a visit and rejects edits once it is closed.
async function openVisit(req, res, types) {
  if (!isValidId(req.params.id)) {
    res.status(404).json({ message: 'Visit not found' });
    return null;
  }
  const visit = await Visit.findById(req.params.id);
  if (!visit) {
    res.status(404).json({ message: 'Visit not found' });
    return null;
  }
  if (types && !types.includes(visit.type)) {
    res.status(400).json({ message: `This action is only for ${types.join('/')} visits` });
    return null;
  }
  if (!OPEN_STATUSES.includes(visit.status)) {
    res.status(400).json({ message: `This visit is already ${visit.status.toLowerCase()}` });
    return null;
  }
  return visit;
}

// PUT /api/visits/:id/consultation - vitals (nurse/doctor), complaint, diagnosis, advice, follow-up (doctor)
router.put('/:id/consultation', requireRole('admin', 'doctor', 'nurse'), async (req, res, next) => {
  try {
    const visit = await openVisit(req, res);
    if (!visit) return;
    if (req.body.vitals !== undefined) visit.vitals = cleanVitals(req.body.vitals);
    if (req.user.role !== 'nurse') {
      ['complaint', 'diagnosis', 'advice', 'followUpDate'].forEach((f) => {
        if (req.body[f] !== undefined) visit[f] = req.body[f];
      });
    }
    await visit.save();
    res.json({ message: 'Saved' });
  } catch (err) {
    sendError(err, res, next);
  }
});

router.post('/:id/start', requireRole(...CLINICAL), async (req, res, next) => {
  try {
    const visit = await openVisit(req, res, ['OPD']);
    if (!visit) return;
    if (visit.status !== 'Registered') return res.status(400).json({ message: 'Consultation has already started' });
    visit.status = 'In Consultation';
    await visit.save();
    res.json({ message: 'Consultation started' });
  } catch (err) {
    sendError(err, res, next);
  }
});

// POST /api/visits/:id/complete { consultationFee? } - closes the consultation and raises the bill
router.post('/:id/complete', requireRole(...CLINICAL), async (req, res, next) => {
  try {
    const visit = await openVisit(req, res, ['OPD']);
    if (!visit) return;
    const doctor = visit.doctor ? await Doctor.findById(visit.doctor).select('name fee') : null;
    const feeInput = req.body.consultationFee;
    const fee = feeInput === undefined || feeInput === '' ? doctor?.fee || 0 : Number(feeInput);
    if (!Number.isFinite(fee) || fee < 0) return res.status(400).json({ message: 'Consultation fee must be zero or more' });

    if (fee > 0) {
      visit.charges.unshift({ description: `Consultation${doctor ? ` - Dr. ${doctor.name.replace(/^Dr\.?\s+/i, '')}` : ''}`, amount: fee, byName: 'System' });
    }
    visit.status = 'Completed';
    visit.endedAt = new Date();
    await invoiceVisit(visit);
    await visit.save();
    if (visit.appointment) await Appointment.updateOne({ _id: visit.appointment }, { status: 'Completed' });
    res.json({ message: 'Consultation completed', invoiceId: visit.invoice || null });
  } catch (err) {
    sendError(err, res, next);
  }
});

router.post('/:id/cancel', requireRole('admin', 'receptionist', 'doctor'), async (req, res, next) => {
  try {
    const visit = await openVisit(req, res, ['OPD']);
    if (!visit) return;
    // Dispensed medicines must come back, or be paid for, before the visit can be dropped.
    const dispensed = visit.prescriptions.filter((p) => p.sale && !p.returnedAt).map((p) => p.sale);
    const sales = dispensed.length ? await PharmacySale.find({ _id: { $in: dispensed } }).populate('invoice', 'status') : [];
    if (sales.some((s) => s.invoice?.status !== 'Paid') || visit.charges.some(isMedicineCharge)) {
      return res.status(400).json({ message: 'Medicines were dispensed on this visit. Return them, or collect payment in Billing, before cancelling' });
    }
    const billed = visit.charges.map((c) => c.invoice).filter(Boolean);
    const unpaid = billed.length ? await Invoice.find({ _id: { $in: billed }, status: { $nin: ['Paid', 'Cancelled'] } }) : [];
    const block = unpaid.map(insuranceBlock).find(Boolean);
    if (block) return res.status(400).json({ message: `${block}, so this visit cannot be cancelled` });
    visit.status = 'Cancelled';
    visit.endedAt = new Date();
    await visit.save();
    // Unpaid lab bills go with the visit; paid ones stay on record.
    if (billed.length) await Invoice.updateMany({ _id: { $in: billed }, status: { $ne: 'Paid' }, ...UNTOUCHED }, { status: 'Cancelled' });
    res.json({ message: 'Visit cancelled' });
  } catch (err) {
    sendError(err, res, next);
  }
});

// POST /api/visits/:id/notes { kind, text, vitals? } - IPD progress note; doctors write Doctor notes, nurses Nurse notes
router.post('/:id/notes', requireRole('admin', 'doctor', 'nurse'), async (req, res, next) => {
  try {
    const visit = await openVisit(req, res, ['IPD']);
    if (!visit) return;
    const kind = req.user.role === 'nurse' ? 'Nurse' : req.user.role === 'doctor' ? 'Doctor' : req.body.kind;
    if (!['Doctor', 'Nurse'].includes(kind)) return res.status(400).json({ message: 'kind must be Doctor or Nurse' });
    if (!String(req.body.text || '').trim()) return res.status(400).json({ message: 'Please enter a note' });

    const vitals = cleanVitals(req.body.vitals);
    visit.progress.push({
      kind,
      text: req.body.text,
      vitals: Object.keys(vitals).length ? vitals : undefined,
      byName: userName(req.user)
    });
    await visit.save();
    res.status(201).json({ message: 'Note added' });
  } catch (err) {
    sendError(err, res, next);
  }
});

// POST /api/visits/:id/charges { description, amount } - extra services (procedures, medication, tests ...)
router.post('/:id/charges', requireRole(...BILLERS), async (req, res, next) => {
  try {
    const visit = await openVisit(req, res);
    if (!visit) return;
    const amount = Number(req.body.amount);
    if (!String(req.body.description || '').trim()) return res.status(400).json({ message: 'Please enter a description' });
    if (!Number.isFinite(amount) || amount <= 0) return res.status(400).json({ message: 'Amount must be greater than zero' });
    visit.charges.push({ description: req.body.description, amount, byName: userName(req.user) });
    await visit.save();
    res.status(201).json({ message: 'Charge added' });
  } catch (err) {
    sendError(err, res, next);
  }
});

// POST /api/visits/:id/lab-tests { labTestId } - orders a test from the master (name and price come from there)
// and raises its Unpaid invoice straight away, so it can be paid before the test.
router.post('/:id/lab-tests', requireRole(...BILLERS), async (req, res, next) => {
  try {
    const visit = await openVisit(req, res);
    if (!visit) return;
    const { labTestId } = req.body;
    const test = isValidId(labTestId) ? await LabTest.findById(labTestId) : null;
    if (!test) return res.status(400).json({ message: 'Please select a lab test' });
    visit.charges.push({ description: `Lab Test - ${test.name}`, amount: test.price, labTest: test._id, byName: userName(req.user) });
    await visit.validate(); // before the invoice exists, so a bad visit can't leave an orphan bill
    const charge = visit.charges[visit.charges.length - 1];
    const invoice = await createInvoice({ patientId: visit.patient, visitId: visit._id, items: [charge] });
    charge.invoice = invoice?._id;
    await visit.save();
    res.status(201).json({ message: 'Lab test added', invoiceNo: invoice?.invoiceNo || '' });
  } catch (err) {
    sendError(err, res, next);
  }
});

// POST /api/visits/:id/prescriptions { items: [{ medicineId, dose, frequency, days, quantity, dosage? }] } (or one medicine directly) - sends medicines to Pharmacy
router.post('/:id/prescriptions', requireRole(...CLINICAL), async (req, res, next) => {
  try {
    const visit = await openVisit(req, res);
    if (!visit) return;
    const { items, error } = await buildPrescriptions(req.body, userName(req.user));
    if (error) return res.status(400).json({ message: error });
    const { sale, warning } = await saveAndBill(visit, items, req.user, false, req.body.confirmAllergy);
    res.status(201).json({ message: `${items.length > 1 ? `${items.length} medicines` : 'Medicine'} saved and billed in Pharmacy (${sale.saleNo})`, saleNo: sale.saleNo, ...(warning ? { warning } : {}) });
  } catch (err) {
    if (err instanceof SaleError) return res.status(err.status).json({ message: err.message, code: err.code });
    sendError(err, res, next);
  }
});

router.delete('/:id/prescriptions/:prescriptionId', requireRole(...CLINICAL), async (req, res, next) => {
  try {
    const visit = await openVisit(req, res);
    if (!visit) return;
    const item = visit.prescriptions.id(req.params.prescriptionId);
    if (!item) return res.status(404).json({ message: 'Medicine not found on this visit' });
    if (item.sale) return res.status(400).json({ message: 'This medicine has already been dispensed' });
    item.deleteOne();
    await visit.save();
    res.json({ message: 'Medicine removed' });
  } catch (err) {
    sendError(err, res, next);
  }
});

router.delete('/:id/charges/:chargeId', requireRole(...BILLERS), async (req, res, next) => {
  try {
    const visit = await openVisit(req, res);
    if (!visit) return;
    const charge = visit.charges.id(req.params.chargeId);
    if (!charge) return res.status(404).json({ message: 'Charge not found' });
    if (isMedicineCharge(charge)) return res.status(400).json({ message: 'Medicine charges cannot be removed. Use Return on the medicine instead' });
    if (charge.result) return res.status(400).json({ message: 'This test has a result recorded, so it cannot be removed' });
    const invoice = charge.invoice ? await Invoice.findById(charge.invoice) : null;
    if (invoice?.status === 'Paid') return res.status(400).json({ message: `${invoice.invoiceNo} is already paid, so this charge cannot be removed` });
    const block = insuranceBlock(invoice);
    if (block) return res.status(400).json({ message: `${block}, so this charge cannot be removed` });
    charge.deleteOne();
    await visit.save();
    // Cancelled rather than deleted: invoice numbers come from the invoice count.
    if (invoice) await Invoice.updateOne({ _id: invoice._id, ...UNTOUCHED }, { status: 'Cancelled' });
    res.json({ message: 'Charge removed' });
  } catch (err) {
    sendError(err, res, next);
  }
});

module.exports = router;
