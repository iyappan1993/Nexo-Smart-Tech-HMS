const express = require('express');
const DialysisSession = require('../models/DialysisSession');
const Patient = require('../models/Patient');
const Doctor = require('../models/Doctor');
const { auth, requireRole } = require('../middleware/auth');
const { mongooseErrorResponse } = require('../utils/mongooseError');
const { DEFAULT_PAGE_SIZE } = require('../config/pagination');
const { isValidId, escapeRegex, createNumbered, createInvoice } = require('../utils/clinical');
const { todayStr, userName } = require('../utils/visits');
const { oneAtATime } = require('../utils/oneAtATime');

const router = express.Router();
router.use(auth);

const SCHEDULERS = ['admin', 'receptionist', 'doctor', 'nurse'];
const CLINICAL = ['admin', 'doctor', 'nurse'];
const ACTIVE = ['Scheduled', 'In Progress'];

const sendError = (err, res, next) => {
  const handled = mongooseErrorResponse(err);
  if (handled) return res.status(handled.status).json({ message: handled.message });
  return next(err);
};

const sessionView = (s) => ({
  id: s.id,
  sessionNo: s.sessionNo,
  patientId: s.patient?._id || s.patient,
  patientName: s.patient?.name || 'Unknown',
  patientCode: s.patient?.patientId || '',
  patientMobile: s.patient?.primaryPhone || '',
  doctorId: s.doctor?._id || null,
  doctorName: s.doctor?.name || '',
  technician: s.technician,
  type: s.type,
  date: s.date,
  shift: s.shift,
  machineNo: s.machineNo,
  status: s.status,
  accessType: s.accessType,
  dialyzer: s.dialyzer,
  durationHours: s.durationHours,
  bloodFlowRate: s.bloodFlowRate ?? null,
  heparin: s.heparin,
  dryWeight: s.dryWeight ?? null,
  preWeight: s.preWeight ?? null,
  postWeight: s.postWeight ?? null,
  preBP: s.preBP,
  postBP: s.postBP,
  ufGoal: s.ufGoal ?? null,
  ufAchieved: s.ufAchieved ?? null,
  complications: s.complications,
  notes: s.notes,
  fee: s.fee,
  invoiceId: s.invoice?._id || s.invoice || null,
  invoiceNo: s.invoice?.invoiceNo || '',
  invoiceStatus: s.invoice?.status || '',
  startedAt: s.startedAt || null,
  endedAt: s.endedAt || null
});

const populateSession = (q) =>
  q.populate('patient', 'name patientId primaryPhone').populate('doctor', 'name').populate('invoice', 'invoiceNo status');

const num = (v) => (v === undefined || v === null || v === '' ? undefined : Number(v));

// Which fields each kind of caller may change. Empty numeric inputs are dropped, not stored as 0.
const SCHEDULE_FIELDS = ['type', 'date', 'shift', 'machineNo']; // only while the session is still Scheduled
const PLAN_TEXT = ['technician', 'accessType', 'dialyzer', 'heparin']; // scheduling staff and clinicians
const PLAN_NUM = ['durationHours', 'bloodFlowRate', 'dryWeight', 'ufGoal', 'fee'];
const CLINICAL_TEXT = ['preBP', 'postBP', 'complications', 'notes']; // clinicians only
const CLINICAL_NUM = ['preWeight', 'postWeight', 'ufAchieved'];

function applyBody(session, body, { schedule, clinical }) {
  const copy = (fields, asNumber) => fields.forEach((f) => {
    if (body[f] !== undefined) session[f] = asNumber ? num(body[f]) : body[f];
  });
  if (schedule) copy(SCHEDULE_FIELDS, false);
  copy(PLAN_TEXT, false);
  copy(PLAN_NUM, true);
  if (clinical) {
    copy(CLINICAL_TEXT, false);
    copy(CLINICAL_NUM, true);
  }
}

// A machine can only run one active session per date and shift.
async function machineBusy(session) {
  return DialysisSession.exists({
    _id: { $ne: session._id },
    machineNo: session.machineNo,
    date: session.date,
    shift: session.shift,
    status: { $in: ACTIVE }
  });
}

// GET /api/dialysis?status=&date=&search=&page=&limit=
router.get('/', async (req, res) => {
  const { status, date, search } = req.query;
  const query = {};
  if (status) query.status = status === 'active' ? { $in: ACTIVE } : status;
  if (date) query.date = date;
  if (search) {
    const regex = new RegExp(escapeRegex(search), 'i');
    const patients = await Patient.find({ $or: [{ name: regex }, { patientId: regex }, { primaryPhone: regex }] }).select('_id');
    query.$or = [{ patient: { $in: patients.map((p) => p._id) } }, { sessionNo: regex }, { machineNo: regex }];
  }
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || DEFAULT_PAGE_SIZE));
  const total = await DialysisSession.countDocuments(query);
  const list = await populateSession(
    DialysisSession.find(query).sort({ date: date ? 1 : -1, createdAt: -1 }).skip((page - 1) * limit).limit(limit)
  );
  res.json({ data: list.map(sessionView), total, page, pages: Math.max(1, Math.ceil(total / limit)) });
});

router.get('/summary', async (req, res) => {
  const today = todayStr();
  const [scheduledToday, inProgress, completedToday, machinesInUse] = await Promise.all([
    DialysisSession.countDocuments({ date: today, status: 'Scheduled' }),
    DialysisSession.countDocuments({ status: 'In Progress' }),
    DialysisSession.countDocuments({ date: today, status: 'Completed' }),
    DialysisSession.distinct('machineNo', { status: 'In Progress' })
  ]);
  res.json({ scheduledToday, inProgress, completedToday, machinesInUse: machinesInUse.length });
});

router.get('/:id', async (req, res) => {
  if (!isValidId(req.params.id)) return res.status(404).json({ message: 'Session not found' });
  const s = await populateSession(DialysisSession.findById(req.params.id));
  if (!s) return res.status(404).json({ message: 'Session not found' });
  res.json(sessionView(s));
});

// POST /api/dialysis - schedule a session
router.post('/', requireRole(...SCHEDULERS), async (req, res, next) => {
  try {
    const { patientId, doctorId } = req.body;
    if (!isValidId(patientId)) return res.status(400).json({ message: 'Please select a patient' });
    const patient = await Patient.findById(patientId);
    if (!patient) return res.status(404).json({ message: 'Patient not found' });
    if (doctorId && (!isValidId(doctorId) || !(await Doctor.findById(doctorId)))) return res.status(404).json({ message: 'Doctor not found' });
    if (req.body.date && req.body.date < todayStr()) return res.status(400).json({ message: 'Date cannot be in the past' });

    const draft = new DialysisSession({ patient: patient._id, doctor: doctorId || null, createdByName: userName(req.user), sessionNo: 'TMP' });
    applyBody(draft, req.body, { schedule: true, clinical: false });
    await draft.validate(['date', 'shift', 'machineNo', 'type', 'accessType', 'durationHours', 'fee']);

    if (await machineBusy(draft)) return res.status(400).json({ message: `Machine ${draft.machineNo} is already booked for the ${draft.shift.toLowerCase()} shift on ${draft.date}` });
    if (await DialysisSession.exists({ patient: patient._id, date: draft.date, shift: draft.shift, status: { $in: ACTIVE } })) {
      return res.status(400).json({ message: `${patient.name} already has a session in this shift` });
    }

    const data = draft.toObject();
    delete data._id;
    delete data.sessionNo;
    const session = await createNumbered(DialysisSession, 'sessionNo', 'DLY', data);
    res.status(201).json(sessionView(await populateSession(DialysisSession.findById(session._id))));
  } catch (err) {
    sendError(err, res, next);
  }
});

async function activeSession(req, res, statuses = ACTIVE) {
  if (!isValidId(req.params.id)) {
    res.status(404).json({ message: 'Session not found' });
    return null;
  }
  const s = await DialysisSession.findById(req.params.id);
  if (!s) {
    res.status(404).json({ message: 'Session not found' });
    return null;
  }
  if (!statuses.includes(s.status)) {
    res.status(400).json({ message: `This session is already ${s.status.toLowerCase()}` });
    return null;
  }
  return s;
}

// PUT /api/dialysis/:id - update the setup (scheduled) and the clinical record (nurse/doctor)
router.put('/:id', requireRole(...SCHEDULERS), async (req, res, next) => {
  try {
    const s = await activeSession(req, res);
    if (!s) return;
    const isClinical = CLINICAL.includes(req.user.role);
    const canReschedule = s.status === 'Scheduled';

    if (canReschedule && req.body.date && req.body.date < todayStr()) return res.status(400).json({ message: 'Date cannot be in the past' });
    applyBody(s, req.body, { schedule: canReschedule, clinical: isClinical });
    if (req.body.doctorId !== undefined && canReschedule) {
      if (req.body.doctorId && (!isValidId(req.body.doctorId) || !(await Doctor.findById(req.body.doctorId)))) return res.status(404).json({ message: 'Doctor not found' });
      s.doctor = req.body.doctorId || null;
    }
    if (canReschedule && (await machineBusy(s))) {
      return res.status(400).json({ message: `Machine ${s.machineNo} is already booked for the ${s.shift.toLowerCase()} shift on ${s.date}` });
    }
    await s.save();
    res.json({ message: 'Saved' });
  } catch (err) {
    sendError(err, res, next);
  }
});

// POST /api/dialysis/:id/start { preWeight?, preBP? }
router.post('/:id/start', requireRole(...CLINICAL), async (req, res, next) => {
  try {
    const s = await activeSession(req, res, ['Scheduled']);
    if (!s) return;
    if (s.date > todayStr()) return res.status(400).json({ message: 'This session is scheduled for a later date' });
    if (await DialysisSession.exists({ _id: { $ne: s._id }, machineNo: s.machineNo, status: 'In Progress' })) {
      return res.status(400).json({ message: `Machine ${s.machineNo} is currently running another session` });
    }
    if (req.body.preWeight !== undefined) s.preWeight = num(req.body.preWeight);
    if (req.body.preBP !== undefined) s.preBP = req.body.preBP;
    s.status = 'In Progress';
    s.startedAt = new Date();
    await s.save();
    res.json({ message: 'Session started' });
  } catch (err) {
    sendError(err, res, next);
  }
});

// POST /api/dialysis/:id/complete { postWeight, postBP, ufAchieved, complications, notes, fee }
router.post('/:id/complete', oneAtATime(), requireRole(...CLINICAL), async (req, res, next) => {
  try {
    const s = await activeSession(req, res, ['In Progress']);
    if (!s) return;
    applyBody(s, req.body, { schedule: false, clinical: true });
    s.status = 'Completed';
    s.endedAt = new Date();
    if (s.fee > 0) {
      const invoice = await createInvoice({
        patientId: s.patient,
        items: [{ description: `${s.type} session ${s.sessionNo}`, amount: s.fee }]
      });
      if (invoice) s.invoice = invoice._id;
    }
    await s.save();
    res.json({ message: 'Session completed', invoiceId: s.invoice || null });
  } catch (err) {
    sendError(err, res, next);
  }
});

router.post('/:id/cancel', requireRole(...SCHEDULERS), async (req, res, next) => {
  try {
    const s = await activeSession(req, res, ['Scheduled']);
    if (!s) return;
    s.status = 'Cancelled';
    await s.save();
    res.json({ message: 'Session cancelled' });
  } catch (err) {
    sendError(err, res, next);
  }
});

module.exports = router;
