const mongoose = require('mongoose');

const notificationSchema = new mongoose.Schema({
  patientId: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient' },
  recipientName: { type: String, required: true },
  recipientPhone: { type: String, required: true },
  type: { type: String, enum: ['Registration', 'Appointment', 'Immunization', 'Billing', 'Discharge', 'Staff', 'General'], default: 'General' },
  message: { type: String, required: true },
  messageId: { type: String },
  status: {
    type: String,
    enum: ['Queued', 'Sent', 'Delivered', 'Read', 'Failed', 'Undelivered'],
    default: 'Queued'
  },
  sentAt: { type: Date, default: Date.now },
  deliveredAt: { type: Date },
  readAt: { type: Date },
  failureReason: { type: String }
}, { timestamps: true });

notificationSchema.index({ messageId: 1 });

module.exports = mongoose.model('Notification', notificationSchema);
