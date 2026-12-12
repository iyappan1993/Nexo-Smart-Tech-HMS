const express = require('express');
const Appointment = require('../models/Appointment');
const Patient = require('../models/Patient');
const Doctor = require('../models/Doctor');
const { auth } = require('../middleware/auth');
const { notifyAppointmentBooked, notifyStaff } = require('../utils/notify');

const router = express.Router();
router.use(auth);

function isFutureDateTime(date, time) {
  const scheduledAt = new Date(`${date}T${time}:00`);
  return !Number.isNaN(scheduledAt.getTime()) && scheduledAt.getTime() > Date.now();
}

router.get('/', async (req, res) => {
  const { status, date } = req.query;
  const query = {};
  if (status) query.status = status;
  if (date) query.date = date;

  const appointments = await Appointment.find(query)
    .populate('patientId', 'name patientId primaryPhone gender')
    .populate('doctorId', 'name')
    .sort({ date: -1 });

  const enriched = appointments.map((a) => ({
    id: a.id,
    patientId: a.patientId?._id,
    doctorId: a.doctorId?._id,
    patientName: a.patientId?.name || 'Unknown',
    patientCode: a.patientId?.patientId || '',
    patientMobile: a.patientId?.primaryPhone || '',
    patientGender: a.patientId?.gender || '',
    doctorName: a.doctorId?.name || 'Unknown',
    date: a.date,
    time: a.time,
    reason: a.reason,
    visitType: a.visitType,
    status: a.status,
    rescheduled: !!a.rescheduled,
    createdAt: a.createdAt
  }));

  res.json(enriched);
});

router.post('/', async (req, res) => {
  const { patientId, doctorId, date, time, reason, visitType } = req.body;
  if (!patientId || !doctorId || !date || !time) {
    return res.status(400).json({ message: 'patientId, doctorId, date and time are required' });
  }
  if (!isFutureDateTime(date, time)) {
    return res.status(400).json({ message: 'Please select a future date and time' });
  }
  if (visitType && !['New', 'Follow-up'].includes(visitType)) {
    return res.status(400).json({ message: 'visitType must be New or Follow-up' });
  }

  const patient = await Patient.findById(patientId);
  const doctor = await Doctor.findById(doctorId);
  if (!patient) return res.status(404).json({ message: 'Patient not found' });
  if (!doctor) return res.status(404).json({ message: 'Doctor not found' });

  const appointment = await Appointment.create({
    patientId,
    doctorId,
    date,
    time,
    reason: reason || '',
    visitType: visitType || 'New',
    status: 'Scheduled'
  });

  res.status(201).json(appointment);

  notifyAppointmentBooked({
    patientId: patient._id,
    patientName: patient.name,
    patientPhone: patient.primaryPhone,
    doctorName: doctor.name,
    date,
    time
  }).catch((err) => console.error('[Notify] appointment booked failed:', err.message));

  notifyStaff({
    staffName: doctor.name,
    staffPhone: doctor.phone,
    role: 'Doctor',
    message: `New appointment: ${patient.name} on ${date} at ${time}${reason ? ` (${reason})` : ''}.`
  }).catch((err) => console.error('[Notify] staff (doctor) notify failed:', err.message));
});

router.put('/:id', async (req, res) => {
  const appointment = await Appointment.findById(req.params.id);
  if (!appointment) return res.status(404).json({ message: 'Appointment not found' });

  const { id, ...updates } = req.body;
  // Rescheduling to a new date/time means any prior reminder no longer applies.
  if ((updates.date && updates.date !== appointment.date) || (updates.time && updates.time !== appointment.time)) {
    const newDate = updates.date || appointment.date;
    const newTime = updates.time || appointment.time;
    if (!isFutureDateTime(newDate, newTime)) {
      return res.status(400).json({ message: 'Please select a future date and time' });
    }
    updates.reminderSent = false;
    updates.rescheduled = true;
  }
  Object.assign(appointment, updates);
  await appointment.save();

  res.json(appointment);
});

router.delete('/:id', async (req, res) => {
  const appointment = await Appointment.findByIdAndDelete(req.params.id);
  if (!appointment) return res.status(404).json({ message: 'Appointment not found' });

  res.json({ message: 'Appointment cancelled' });
});

module.exports = router;
