const express = require('express');
const Bed = require('../models/Bed');
const BedAdmission = require('../models/BedAdmission');
const Patient = require('../models/Patient');
const Doctor = require('../models/Doctor');
const Visit = require('../models/Visit');
const Invoice = require('../models/Invoice');
const { patientDue } = require('../utils/billMoney');
const { advanceBalance } = require('../utils/advances');
const { oneAtATime } = require('../utils/oneAtATime');
const { auth, requireRole } = require('../middleware/auth');
const { mongooseErrorResponse } = require('../utils/mongooseError');
const { DEFAULT_PAGE_SIZE } = require('../config/pagination');
const { createIpdVisit, relinkAdmission, finalizeIpdVisit, bedChargesFor } = require('../utils/visits');

const router = express.Router();
router.use(auth);

const MANAGE = ['admin', 'receptionist', 'nurse']; // admit / discharge / transfer
const isValidId = (id) => /^[a-f\d]{24}$/i.test(String(id));

const admissionView = (a) => ({
  id: a.id,
  bedId: a.bed?._id || a.bed,
  bedNumber: a.bed?.bedNumber || '',
  ward: a.bed?.ward || '',
  patientId: a.patient?._id || a.patient,
  patientName: a.patient?.name || 'Unknown',
  patientCode: a.patient?.patientId || '',
  patientMobile: a.patient?.primaryPhone || '',
  doctorId: a.doctor?._id || null,
  doctorName: a.doctor?.name || '',
  reason: a.reason,
  status: a.status,
  admittedAt: a.admittedAt,
  endedAt: a.endedAt || null,
  notes: a.notes,
  admittedByName: a.admittedByName
});

const populateAdmission = (q) =>
  q.populate('bed', 'bedNumber ward').populate('patient', 'name patientId primaryPhone').populate('doctor', 'name');

const sendError = (err, res, next) => {
  if (err && err.code === 11000) return res.status(400).json({ message: 'Bed number already exists' });
  const handled = mongooseErrorResponse(err);
  if (handled) return res.status(handled.status).json({ message: handled.message });
  return next(err);
};

// GET /api/beds - every bed with its current occupant, plus summary counts
router.get('/', async (req, res) => {
  const beds = await Bed.find({}).sort({ ward: 1, bedNumber: 1 });
  const active = await populateAdmission(
    BedAdmission.find({ _id: { $in: beds.map((b) => b.currentAdmission).filter(Boolean) } })
  );
  const byId = new Map(active.map((a) => [a.id, admissionView(a)]));

  const data = beds.map((b) => ({
    id: b.id,
    bedNumber: b.bedNumber,
    ward: b.ward,
    floor: b.floor,
    dailyCharge: b.dailyCharge,
    status: b.status,
    admission: b.currentAdmission ? byId.get(String(b.currentAdmission)) || null : null
  }));
  const summary = {
    total: data.length,
    available: data.filter((b) => b.status === 'Available').length,
    occupied: data.filter((b) => b.status === 'Occupied').length,
    maintenance: data.filter((b) => b.status === 'Maintenance').length
  };
  res.json({ beds: data, summary });
});

// GET /api/beds/admissions?status=&search=&page=&limit= - paginated stay history
router.get('/admissions', async (req, res) => {
  const query = {};
  if (req.query.status) query.status = req.query.status;

  if (req.query.search) {
    const term = String(req.query.search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(term, 'i');
    const [patients, beds] = await Promise.all([
      Patient.find({ $or: [{ name: regex }, { patientId: regex }, { primaryPhone: regex }] }).select('_id'),
      Bed.find({ bedNumber: regex }).select('_id')
    ]);
    query.$or = [{ patient: { $in: patients.map((p) => p._id) } }, { bed: { $in: beds.map((b) => b._id) } }];
  }

  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || DEFAULT_PAGE_SIZE));
  const total = await BedAdmission.countDocuments(query);
  const list = await populateAdmission(
    BedAdmission.find(query).sort({ admittedAt: -1 }).skip((page - 1) * limit).limit(limit)
  );
  res.json({ data: list.map(admissionView), total, page, pages: Math.max(1, Math.ceil(total / limit)) });
});

router.post('/', requireRole('admin'), async (req, res, next) => {
  const { bedNumber, ward, floor, dailyCharge } = req.body;
  try {
    const bed = await Bed.create({ bedNumber, ward, floor, dailyCharge: dailyCharge === '' ? 0 : dailyCharge });
    res.status(201).json(bed);
  } catch (err) {
    sendError(err, res, next);
  }
});

router.put('/:id', requireRole('admin'), async (req, res, next) => {
  try {
    const bed = await Bed.findById(req.params.id);
    if (!bed) return res.status(404).json({ message: 'Bed not found' });
    const { bedNumber, ward, floor, dailyCharge, status } = req.body;

    if (status !== undefined && status !== bed.status) {
      if (!['Available', 'Maintenance'].includes(status)) {
        return res.status(400).json({ message: 'Status can only be set to Available or Maintenance' });
      }
      if (bed.status === 'Occupied') {
        return res.status(400).json({ message: "Discharge the patient before changing this bed's status" });
      }
      bed.status = status;
    }
    if (bedNumber !== undefined) bed.bedNumber = bedNumber;
    if (ward !== undefined) bed.ward = ward;
    if (floor !== undefined) bed.floor = floor;
    if (dailyCharge !== undefined) bed.dailyCharge = dailyCharge === '' ? 0 : dailyCharge;
    await bed.save();
    res.json(bed);
  } catch (err) {
    sendError(err, res, next);
  }
});

router.delete('/:id', requireRole('admin'), async (req, res) => {
  const bed = await Bed.findById(req.params.id);
  if (!bed) return res.status(404).json({ message: 'Bed not found' });
  if (bed.status === 'Occupied') return res.status(400).json({ message: 'Discharge the patient before removing this bed' });
  bed.isDeleted = true;
  bed.deletedAt = new Date();
  await bed.save();
  res.json({ message: 'Bed removed' });
});

// Opens a stay: claims the bed atomically so two people can't take it at once.
async function openAdmission(bedId, { patientId, doctorId, reason }, user) {
  const admission = await BedAdmission.create({
    bed: bedId,
    patient: patientId,
    doctor: doctorId || null,
    reason,
    admittedByName: user.name || user.username || ''
  });
  const claimed = await Bed.findOneAndUpdate(
    { _id: bedId, status: 'Available', isDeleted: { $ne: true } },
    { status: 'Occupied', currentAdmission: admission._id },
    { new: true }
  );
  if (!claimed) {
    await BedAdmission.deleteOne({ _id: admission._id });
    return null;
  }
  return admission;
}

router.post('/:id/admit', requireRole(...MANAGE), async (req, res, next) => {
  try {
    const { patientId, doctorId, reason, visitId } = req.body; // visitId: the OPD visit this admission continues
    if (!isValidId(patientId)) return res.status(400).json({ message: 'Please select a patient' });
    const bed = await Bed.findById(req.params.id);
    if (!bed) return res.status(404).json({ message: 'Bed not found' });
    if (bed.status !== 'Available') return res.status(400).json({ message: `Bed ${bed.bedNumber} is ${bed.status.toLowerCase()}` });

    const patient = await Patient.findById(patientId);
    if (!patient) return res.status(404).json({ message: 'Patient not found' });
    if (doctorId && !(await Doctor.findById(doctorId))) return res.status(404).json({ message: 'Doctor not found' });

    const current = await BedAdmission.findOne({ patient: patient._id, status: 'Admitted' }).populate('bed', 'bedNumber');
    if (current) {
      return res.status(400).json({ message: `${patient.name} is already admitted in bed ${current.bed?.bedNumber || ''}. Transfer or discharge first.` });
    }

    const admission = await openAdmission(bed._id, { patientId: patient._id, doctorId, reason }, req.user);
    if (!admission) return res.status(409).json({ message: 'This bed was just taken. Please choose another bed.' });
    await createIpdVisit(admission, { opdVisitId: isValidId(visitId) ? visitId : null, user: req.user });
    res.status(201).json(admissionView(await populateAdmission(BedAdmission.findById(admission._id))));
  } catch (err) {
    sendError(err, res, next);
  }
});

// GET /api/beds/:id/discharge-check - what the final bill will contain, what the patient still owes and which
// lab results are still missing, so staff can see all of it before discharging.
router.get('/:id/discharge-check', requireRole(...MANAGE), async (req, res, next) => {
  try {
    const bed = isValidId(req.params.id) ? await Bed.findById(req.params.id) : null;
    const visit = bed?.currentAdmission ? await Visit.findOne({ admission: bed.currentAdmission, type: 'IPD' }) : null;
    if (!visit) return res.status(404).json({ message: 'No admitted patient with an IPD visit on this bed' });

    const lines = [...(await bedChargesFor(visit)), ...visit.charges.filter((c) => c.byName !== 'System' && !c.invoice)]
      .map((c) => ({ description: c.description, amount: c.amount }));
    const unpaid = await Invoice.find({ patientId: visit.patient, status: { $nin: ['Paid', 'Cancelled'] } }).sort({ createdAt: 1 });
    const sum = (list, key) => Math.round(list.reduce((total, x) => total + x[key], 0) * 100) / 100;
    // What an insurer has approved is not the patient's due.
    const dues = unpaid
      .map((i) => ({ invoiceNo: i.invoiceNo, what: i.items.map((x) => x.description).join(', '), total: patientDue(i) }))
      .filter((d) => d.total > 0);

    res.json({
      visitNo: visit.visitNo,
      lines,
      finalTotal: sum(lines, 'amount'),
      dues,
      duesTotal: sum(dues, 'total'),
      advanceHeld: await advanceBalance(visit.patient),
      pendingResults: visit.charges.filter((c) => c.labTest && !c.result).map((c) => c.description.replace(/^Lab Test - /, ''))
    });
  } catch (err) {
    sendError(err, res, next);
  }
});

router.post('/:id/discharge', oneAtATime(), requireRole(...MANAGE), async (req, res, next) => {
  try {
    const bed = await Bed.findById(req.params.id);
    if (!bed) return res.status(404).json({ message: 'Bed not found' });
    if (bed.status !== 'Occupied' || !bed.currentAdmission) return res.status(400).json({ message: 'This bed has no admitted patient' });

    const admission = await BedAdmission.findById(bed.currentAdmission);
    // The discharge summary needs it, so no screen may discharge without one.
    if (admission && !String(req.body.condition || '').trim()) return res.status(400).json({ message: 'Select the condition at discharge' });
    if (admission) {
      admission.status = 'Discharged';
      admission.endedAt = new Date();
      admission.notes = req.body.notes || '';
      await admission.save();
    }
    bed.status = 'Available';
    bed.currentAdmission = null;
    await bed.save();

    // The bed is already free at this point, so a billing problem is reported rather than blocking the discharge.
    let warning;
    if (admission) {
      try {
        await finalizeIpdVisit(admission._id, req.body);
      } catch (err) {
        console.error('[IPD] discharge billing failed:', err.message);
        warning = 'Patient discharged, but the bill could not be generated. Please check the visit.';
      }
    }
    res.json({ message: 'Patient discharged', ...(warning ? { warning } : {}) });
  } catch (err) {
    sendError(err, res, next);
  }
});

router.post('/:id/transfer', requireRole(...MANAGE), async (req, res, next) => {
  try {
    const { toBedId, notes } = req.body;
    if (!isValidId(toBedId)) return res.status(400).json({ message: 'Please select the bed to transfer to' });
    if (toBedId === req.params.id) return res.status(400).json({ message: 'Patient is already in this bed' });

    const from = await Bed.findById(req.params.id);
    if (!from) return res.status(404).json({ message: 'Bed not found' });
    if (from.status !== 'Occupied' || !from.currentAdmission) return res.status(400).json({ message: 'This bed has no admitted patient' });
    const to = await Bed.findById(toBedId);
    if (!to) return res.status(404).json({ message: 'Destination bed not found' });
    if (to.status !== 'Available') return res.status(400).json({ message: `Bed ${to.bedNumber} is ${to.status.toLowerCase()}` });

    const old = await BedAdmission.findById(from.currentAdmission);
    const moved = await openAdmission(to._id, { patientId: old.patient, doctorId: old.doctor, reason: old.reason }, req.user);
    if (!moved) return res.status(409).json({ message: 'The destination bed was just taken. Please choose another bed.' });

    await relinkAdmission(old._id, moved._id);
    old.status = 'Transferred';
    old.endedAt = new Date();
    old.notes = notes || `Transferred to bed ${to.bedNumber}`;
    await old.save();
    from.status = 'Available';
    from.currentAdmission = null;
    await from.save();
    res.json({ message: `Patient moved to bed ${to.bedNumber}` });
  } catch (err) {
    sendError(err, res, next);
  }
});

module.exports = router;
