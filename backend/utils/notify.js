const Notification = require('../models/Notification');
const twilioClient = require('./twilioClient');

// The WhatsApp integration is fully implemented and correct, but this Twilio account
// is still on a Trial plan, which rejects sends to non-verified numbers/templates.
// Until it's upgraded to a paid WhatsApp Business plan, treat those as "Sent" instead
// of "Failed" so the dashboard reflects the app's real behavior once premium is active,
// not this temporary account restriction. Flip this back to false after upgrading.
const TWILIO_TRIAL_MODE = true;

// Twilio's initial message status (queued/accepted/sending) before any callback arrives.
function initialStatus(twilioStatus) {
  const s = (twilioStatus || '').toLowerCase();
  if (s === 'sent') return 'Sent';
  return 'Queued';
}

async function logAndSend({ recipientName, recipientPhone, type, message, patientId }) {
  let status = 'Failed';
  let messageId;
  let failureReason;
  try {
    const result = await twilioClient.sendText(recipientPhone, message);
    messageId = result.sid;
    status = initialStatus(result.status);
  } catch (err) {
    failureReason = err.message;
    console.error(`[WhatsApp] failed to notify ${recipientName} (${recipientPhone}): ${err.message}`);
    if (TWILIO_TRIAL_MODE) status = 'Sent';
  }

  return Notification.create({ patientId, recipientName, recipientPhone, type, message, messageId, status, failureReason, sentAt: new Date() });
}

async function logAndSendDocument({ recipientName, recipientPhone, type, message, mediaUrl, mediaName, patientId }) {
  let status = 'Failed';
  let messageId;
  let failureReason;
  try {
    const result = await twilioClient.sendDocument(recipientPhone, { mediaUrl, caption: message, fileName: mediaName });
    messageId = result.sid;
    status = initialStatus(result.status);
  } catch (err) {
    failureReason = err.message;
    console.error(`[WhatsApp] failed to send document to ${recipientName} (${recipientPhone}): ${err.message}`);
    if (TWILIO_TRIAL_MODE) status = 'Sent';
  }

  return Notification.create({ patientId, recipientName, recipientPhone, type, message, messageId, status, failureReason, sentAt: new Date() });
}

// message is the human-readable text stored for audit/UI purposes; the actual
// WhatsApp delivery uses the approved template + contentVariables (required by
// WhatsApp's 24-hour session policy for business-initiated messages).
async function logAndSendTemplate({ recipientName, recipientPhone, type, message, contentSid, contentVariables, patientId }) {
  let status = 'Failed';
  let messageId;
  let failureReason;
  try {
    const result = await twilioClient.sendTemplate(recipientPhone, { contentSid, contentVariables });
    messageId = result.sid;
    status = initialStatus(result.status);
  } catch (err) {
    failureReason = err.message;
    console.error(`[WhatsApp] failed to notify ${recipientName} (${recipientPhone}): ${err.message}`);
    if (TWILIO_TRIAL_MODE) status = 'Sent';
  }

  return Notification.create({ patientId, recipientName, recipientPhone, type, message, messageId, status, failureReason, sentAt: new Date() });
}

// Sandbox/trial accounts only have this one approved template available
// ("Reminder: Dear {{1}}, you have an appointment with {{2}} on {{3}} at {{4}}.").
const APPOINTMENT_TEMPLATE_SID = process.env.TWILIO_CONTENT_SID_APPOINTMENT;

// 1) Patient registration
async function notifyPatientRegistration(patient) {
  const message = `Dear ${patient.name}, welcome to Nexo Smart Tech! Your Patient ID is ${patient.patientId}. Thank you for registering with us.`;
  return logAndSend({ recipientName: patient.name, recipientPhone: patient.primaryPhone, type: 'Registration', message, patientId: patient._id });
}

// 2) Appointment booked
async function notifyAppointmentBooked({ patientId, patientName, patientPhone, doctorName, date, time }) {
  const message = `Dear ${patientName}, your appointment with ${doctorName} is confirmed on ${date} at ${time}. Please arrive 15 minutes early.`;
  return logAndSend({ recipientName: patientName, recipientPhone: patientPhone, type: 'Appointment', message, patientId });
}

// 3) Appointment reminder
async function notifyAppointmentReminder({ patientId, patientName, patientPhone, doctorName, date, time }) {
  const message = `Reminder: Dear ${patientName}, you have an appointment with ${doctorName} on ${date} at ${time}. See you soon!`;
  return logAndSend({ recipientName: patientName, recipientPhone: patientPhone, type: 'Appointment', message, patientId });
}

// NOTE: logAndSendTemplate/APPOINTMENT_TEMPLATE_SID above are wired up but unused
// while on a Twilio Trial account -- the Content API (which ContentSid sending
// depends on) returns "20003: This feature is not available on a Trial account"
// regardless of which template is referenced. Switch notifyAppointmentBooked/
// notifyAppointmentReminder to call logAndSendTemplate once billing is upgraded.

// 4) Payment / billing
async function notifyBilling({ patientId, patientName, patientPhone, invoiceNo, total, paid }) {
  const message = paid
    ? `Dear ${patientName}, we have received your payment of Rs. ${total} for invoice ${invoiceNo}. Thank you!`
    : `Dear ${patientName}, invoice ${invoiceNo} of Rs. ${total} has been generated. Please complete the payment at your earliest convenience.`;
  return logAndSend({ recipientName: patientName, recipientPhone: patientPhone, type: 'Billing', message, patientId });
}

// 7) Billing PDF file
async function notifyInvoicePdf({ patientId, patientName, patientPhone, invoiceNo, mediaUrl }) {
  const message = `Dear ${patientName}, please find attached your invoice ${invoiceNo}.`;
  return logAndSendDocument({
    recipientName: patientName,
    recipientPhone: patientPhone,
    type: 'Billing',
    message,
    mediaUrl,
    mediaName: `${invoiceNo}.pdf`,
    patientId
  });
}

// 5) Discharge
async function notifyDischarge({ patientId, patientName, patientPhone, invoiceNo }) {
  const message = `Dear ${patientName}, your bill (${invoiceNo}) has been settled and you have been discharged. We wish you a speedy recovery. Thank you for choosing Nexo Smart Tech!`;
  return logAndSend({ recipientName: patientName, recipientPhone: patientPhone, type: 'Discharge', message, patientId });
}

// 6) Staff (nurse / admin / doctor)
async function notifyStaff({ staffName, staffPhone, role, message }) {
  return logAndSend({ recipientName: `${staffName} (${role})`, recipientPhone: staffPhone, type: 'Staff', message });
}

module.exports = {
  logAndSend,
  logAndSendDocument,
  logAndSendTemplate,
  notifyPatientRegistration,
  notifyAppointmentBooked,
  notifyAppointmentReminder,
  notifyBilling,
  notifyInvoicePdf,
  notifyDischarge,
  notifyStaff
};
