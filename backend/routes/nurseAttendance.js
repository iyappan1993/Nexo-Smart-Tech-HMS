const express = require('express');
const NurseAttendance = require('../models/NurseAttendance');
const Nurse = require('../models/Nurse');
const { auth } = require('../middleware/auth');
const { mongooseErrorResponse } = require('../utils/mongooseError');

const router = express.Router();
router.use(auth);

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_REGEX = /^\d{4}-\d{2}$/;
const todayStr = () => new Date().toISOString().slice(0, 10);

// Daily roster: every nurse plus their attendance status for the given date (defaults to today)
router.get('/', async (req, res) => {
  const date = req.query.date || todayStr();
  if (!DATE_REGEX.test(date)) {
    return res.status(400).json({ message: 'date must be in YYYY-MM-DD format' });
  }

  const [nurses, records] = await Promise.all([
    Nurse.find().sort({ name: 1 }),
    NurseAttendance.find({ date })
  ]);

  const byNurse = {};
  records.forEach((r) => { byNurse[r.nurse.toString()] = r; });

  const roster = nurses.map((n) => {
    const record = byNurse[n._id.toString()];
    return {
      nurseId: n._id,
      name: n.name,
      avatar: n.avatar || '',
      department: n.department,
      defaultShift: n.shift,
      attendanceId: record?._id || null,
      status: record?.status || 'Not Marked',
      shift: record?.shift || n.shift,
      remarks: record?.remarks || ''
    };
  });

  res.json({ date, roster });
});

// Mark/update one nurse's attendance for a date (upsert)
router.put('/', async (req, res, next) => {
  const { nurseId, date, status, shift, remarks } = req.body;
  if (!nurseId || !date || !status) {
    return res.status(400).json({ message: 'nurseId, date and status are required' });
  }
  if (!DATE_REGEX.test(date)) {
    return res.status(400).json({ message: 'date must be in YYYY-MM-DD format' });
  }

  const nurse = await Nurse.findById(nurseId);
  if (!nurse) return res.status(404).json({ message: 'Nurse not found' });

  try {
    const record = await NurseAttendance.findOneAndUpdate(
      { nurse: nurseId, date },
      { status, shift: shift || nurse.shift, remarks: remarks || '' },
      { new: true, upsert: true, runValidators: true }
    );
    res.json(record);
  } catch (err) {
    const handled = mongooseErrorResponse(err);
    if (handled) return res.status(handled.status).json({ message: handled.message });
    next(err);
  }
});

// Clear every nurse's attendance for a date (Reset)
router.delete('/', async (req, res) => {
  const date = req.query.date;
  if (!date || !DATE_REGEX.test(date)) {
    return res.status(400).json({ message: 'date must be in YYYY-MM-DD format' });
  }
  const result = await NurseAttendance.deleteMany({ date });
  res.json({ deleted: result.deletedCount });
});

// Monthly summary for one nurse: per-day records + status counts
router.get('/summary/:nurseId', async (req, res) => {
  const month = req.query.month || todayStr().slice(0, 7);
  if (!MONTH_REGEX.test(month)) {
    return res.status(400).json({ message: 'month must be in YYYY-MM format' });
  }

  const nurse = await Nurse.findById(req.params.nurseId);
  if (!nurse) return res.status(404).json({ message: 'Nurse not found' });

  const records = await NurseAttendance.find({
    nurse: req.params.nurseId,
    date: { $gte: `${month}-01`, $lte: `${month}-31` }
  }).sort({ date: 1 });

  const counts = { Present: 0, Absent: 0, Leave: 0, 'Half Day': 0 };
  records.forEach((r) => { counts[r.status] = (counts[r.status] || 0) + 1; });

  res.json({ nurseId: nurse._id, nurseName: nurse.name, month, counts, records });
});

module.exports = router;
