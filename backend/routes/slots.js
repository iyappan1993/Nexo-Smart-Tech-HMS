const express = require('express');
const mongoose = require('mongoose');
const Slot = require('../models/Slot');
const Doctor = require('../models/Doctor');
const { auth, requireRole } = require('../middleware/auth');
const { mongooseErrorResponse } = require('../utils/mongooseError');

const router = express.Router();
router.use(auth, requireRole('admin', 'doctor'));

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const to12h = (t) => {
  const [h, m] = t.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};
const doctorLabel = (d) => `${d.name} ${d.lastName || ''}`.trim();

// A doctor account is linked to its Doctor profile through Doctor.userId.
async function ownDoctor(req) {
  return Doctor.findOne({ userId: req.user.id });
}

async function loadSlot(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) {
    res.status(404).json({ message: 'Slot not found' });
    return null;
  }
  const slot = await Slot.findById(req.params.id);
  if (!slot) {
    res.status(404).json({ message: 'Slot not found' });
    return null;
  }
  if (req.user.role === 'doctor') {
    const me = await ownDoctor(req);
    if (!me || slot.doctor.toString() !== me._id.toString()) {
      res.status(403).json({ message: 'Forbidden: you can only manage your own slots' });
      return null;
    }
  }
  return slot;
}

// Admin sees every doctor's slots (optionally filtered); a doctor sees only their own.
router.get('/', async (req, res) => {
  const filter = { days: { $exists: true, $not: { $size: 0 } } };
  if (req.user.role === 'doctor') {
    const me = await ownDoctor(req);
    if (!me) return res.json([]);
    filter.doctor = me._id;
  } else if (req.query.doctorId && mongoose.isValidObjectId(req.query.doctorId)) {
    filter.doctor = req.query.doctorId;
  }
  const slots = await Slot.find(filter).sort({ startTime: 1 }).populate('doctor', 'name lastName department');
  res.json(slots);
});

router.post('/', async (req, res, next) => {
  const { doctorId, days, startTime, endTime } = req.body;
  const dayList = Array.isArray(days) ? [...new Set(days.map(Number))] : [];
  if (!dayList.length || dayList.some((d) => !Number.isInteger(d) || d < 0 || d > 6)) {
    return res.status(400).json({ message: 'Select at least one day' });
  }
  if (!startTime || !endTime) {
    return res.status(400).json({ message: 'Start time and end time are required' });
  }
  if (startTime >= endTime) {
    return res.status(400).json({ message: 'End time must be after start time' });
  }

  let doctor;
  if (req.user.role === 'doctor') {
    doctor = await ownDoctor(req);
    if (!doctor) return res.status(404).json({ message: 'No doctor profile is linked to your account' });
  } else {
    if (!doctorId || !mongoose.isValidObjectId(doctorId)) {
      return res.status(400).json({ message: 'A valid doctor is required' });
    }
    doctor = await Doctor.findById(doctorId);
    if (!doctor) return res.status(404).json({ message: 'Doctor not found' });
  }

  const overlap = await Slot.findOne({
    doctor: doctor._id,
    days: { $in: dayList },
    startTime: { $lt: endTime },
    endTime: { $gt: startTime }
  });
  if (overlap) {
    const clash = overlap.days.filter((d) => dayList.includes(d)).map((d) => DAY_NAMES[d]).join(', ');
    return res.status(409).json({
      message: `${doctorLabel(doctor)} already has a slot on ${clash} from ${to12h(overlap.startTime)} to ${to12h(overlap.endTime)}. Please choose a different time.`
    });
  }

  try {
    const slot = await Slot.create({
      doctor: doctor._id, days: dayList.sort(), startTime, endTime, createdBy: req.user.id
    });
    res.status(201).json(await slot.populate('doctor', 'name lastName department'));
  } catch (err) {
    const handled = mongooseErrorResponse(err);
    if (handled) return res.status(handled.status).json({ message: handled.message });
    next(err);
  }
});

router.put('/:id', async (req, res, next) => {
  const slot = await loadSlot(req, res);
  if (!slot) return;

  const dayList = Array.isArray(req.body.days) ? [...new Set(req.body.days.map(Number))] : [];
  if (!dayList.length || dayList.some((d) => !Number.isInteger(d) || d < 0 || d > 6)) {
    return res.status(400).json({ message: 'Select at least one day' });
  }

  try {
    slot.days = dayList.sort();
    await slot.save();
    res.json(await slot.populate('doctor', 'name lastName department'));
  } catch (err) {
    const handled = mongooseErrorResponse(err);
    if (handled) return res.status(handled.status).json({ message: handled.message });
    next(err);
  }
});

router.delete('/:id', async (req, res) => {
  const slot = await loadSlot(req, res);
  if (!slot) return;
  await slot.deleteOne();
  res.json({ message: 'Slot deleted' });
});

module.exports = router;
