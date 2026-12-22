const mongoose = require('mongoose');

// Money taken from a patient ahead of a bill (Deposit), or given back from it (Refund). What is used against
// bills is recorded on those invoices, so: held = deposits - refunds - invoice.advanceUsed.
const patientAdvanceSchema = new mongoose.Schema({
  receiptNo: { type: String, required: true, unique: true },
  type: { type: String, enum: ['Deposit', 'Refund'], required: true },
  patient: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient', required: true, index: true },
  amount: { type: Number, required: true, min: [0.01, 'Amount must be greater than zero'] },
  mode: { type: String, enum: { values: ['Cash', 'Card', 'UPI'], message: 'Select the payment type: Cash, Card or UPI' }, required: [true, 'Select the payment type: Cash, Card or UPI'] },
  note: { type: String, default: '', trim: true, maxlength: [200, 'Note cannot exceed 200 characters'] },
  byName: { type: String, default: '' }
}, { timestamps: true });

patientAdvanceSchema.index({ createdAt: -1 });

module.exports = mongoose.model('PatientAdvance', patientAdvanceSchema);
