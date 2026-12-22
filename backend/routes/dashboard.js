const express = require('express');
const Patient = require('../models/Patient');
const Doctor = require('../models/Doctor');
const Nurse = require('../models/Nurse');
const User = require('../models/User');
const Appointment = require('../models/Appointment');
const Invoice = require('../models/Invoice');
const PharmacySale = require('../models/PharmacySale');
const { received } = require('../utils/billMoney');
const { auth } = require('../middleware/auth');

const router = express.Router();
router.use(auth);

function isUpcoming(a) {
  const scheduledAt = new Date(`${a.date}T${a.time}:00`);
  return a.status === 'Scheduled' && !Number.isNaN(scheduledAt.getTime()) && scheduledAt.getTime() > Date.now();
}

router.get('/stats', async (req, res) => {
  const [patients, doctors, nurses, totalAdmins, appointments, invoices, counterSales] = await Promise.all([
    Patient.find().sort({ createdAt: -1 }),
    Doctor.find(),
    Nurse.find(),
    User.countDocuments({ role: 'admin' }),
    Appointment.find().populate('patientId', 'name').populate('doctorId', 'name'),
    Invoice.find(),
    PharmacySale.find({ billing: 'Cash' }).select('total')
  ]);

  const today = new Date().toISOString().slice(0, 10);
  const todaysAppointments = appointments.filter((a) => a.date === today);
  // A part-paid bill splits into what has been received (collected) and the rest (pending). Once it is
  // marked Paid only its total counts, so nothing is added twice.
  const open = invoices.filter((i) => i.status !== 'Paid' && i.status !== 'Cancelled');
  const partial = open.reduce((s, i) => s + received(i), 0);
  const revenue = [...invoices.filter((i) => i.status === 'Paid'), ...counterSales].reduce((s, i) => s + i.total, 0) + partial;
  const pendingRevenue = open.reduce((s, i) => s + i.total, 0) - partial;

  const upcomingAppointmentsAll = appointments
    .filter(isUpcoming)
    .sort((a, b) => `${a.date}T${a.time}`.localeCompare(`${b.date}T${b.time}`));

  const historyAppointmentsCount = appointments.filter((a) => !isUpcoming(a)).length;

  const upcomingAppointments = upcomingAppointmentsAll.slice(0, 5).map((a) => ({
    id: a.id,
    patientName: a.patientId?.name || 'Unknown',
    doctorName: a.doctorId?.name || 'Unknown',
    date: a.date,
    time: a.time
  }));

  const byDepartment = new Map();
  doctors.forEach((d) => { const name = d.department || 'Other'; byDepartment.set(name, (byDepartment.get(name) || 0) + 1); });

  res.json({
    // Busiest departments first, then A–Z so equal counts are easy to scan.
    doctorsByDepartment: [...byDepartment].map(([department, count]) => ({ department, count }))
      .sort((a, b) => b.count - a.count || a.department.localeCompare(b.department)),
    totalPatients: patients.length,
    totalDoctors: doctors.length,
    totalNurses: nurses.length,
    totalAdmins,
    totalAppointments: appointments.length,
    todaysAppointments: todaysAppointments.length,
    completedAppointments: appointments.filter((a) => a.status === 'Completed').length,
    upcomingAppointmentsCount: upcomingAppointmentsAll.length,
    historyAppointmentsCount,
    totalRevenue: revenue,
    pendingRevenue,
    recentPatients: patients.slice(0, 5),
    upcomingAppointments
  });
});

module.exports = router;
