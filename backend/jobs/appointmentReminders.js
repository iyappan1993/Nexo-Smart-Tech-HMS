const cron = require('node-cron');
const Appointment = require('../models/Appointment');
const { notifyAppointmentReminder } = require('../utils/notify');

function tomorrowStr() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return d.toISOString().slice(0, 10);
}

// Sends a one-time WhatsApp reminder for every still-scheduled appointment
// booked for tomorrow that hasn't been reminded yet.
async function sendDueReminders() {
  const targetDate = tomorrowStr();
  const appointments = await Appointment.find({
    date: targetDate,
    status: 'Scheduled',
    reminderSent: { $ne: true }
  })
    .populate('patientId', 'name primaryPhone')
    .populate('doctorId', 'name');

  let sent = 0;
  for (const appt of appointments) {
    if (!appt.patientId?.primaryPhone) continue;

    await notifyAppointmentReminder({
      patientId: appt.patientId._id,
      patientName: appt.patientId.name,
      patientPhone: appt.patientId.primaryPhone,
      doctorName: appt.doctorId?.name || 'the doctor',
      date: appt.date,
      time: appt.time
    });

    appt.reminderSent = true;
    await appt.save();
    sent += 1;
  }

  return sent;
}

function startAppointmentReminderJob() {
  // Every hour on the hour.
  cron.schedule('0 * * * *', () => {
    sendDueReminders().catch((err) => console.error('[Reminder Job] failed:', err.message));
  });
}

module.exports = { startAppointmentReminderJob, sendDueReminders };
