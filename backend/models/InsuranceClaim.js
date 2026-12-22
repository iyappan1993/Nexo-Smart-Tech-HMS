const mongoose = require('mongoose');

const STATUSES = ['Pre-Authorisation', 'Submitted', 'Approved', 'Rejected', 'Settled'];
const ACTIVE = ['Pre-Authorisation', 'Submitted', 'Approved'];

const historySchema = new mongoose.Schema({
  status: { type: String, enum: STATUSES, required: true },
  at: { type: Date, default: Date.now },
  byName: { type: String, default: '' }
}, { _id: false });

const insuranceClaimSchema = new mongoose.Schema({
  claimNo: { type: String, required: true, unique: true },
  patient: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient', required: true, index: true },
  invoice: { type: mongoose.Schema.Types.ObjectId, ref: 'Invoice', required: true, index: true },
  insurer: { type: String, default: '', trim: true, maxlength: [100, 'Insurer cannot exceed 100 characters'] },
  tpa: { type: String, default: '', trim: true, maxlength: [100, 'TPA cannot exceed 100 characters'] },
  policyNo: { type: String, required: [true, 'Policy number is required'], trim: true, maxlength: [50, 'Policy number cannot exceed 50 characters'] },
  preAuthNo: { type: String, default: '', trim: true, maxlength: [50, 'Pre-authorisation number cannot exceed 50 characters'] },
  claimedAmount: { type: Number, required: [true, 'Claimed amount is required'] },
  approvedAmount: { type: Number },
  settledAmount: { type: Number },
  settlementRef: { type: String, default: '', trim: true, maxlength: [60, 'Payment reference cannot exceed 60 characters'] },
  rejectionReason: { type: String, default: '', trim: true, maxlength: [300, 'Reason cannot exceed 300 characters'] },
  notes: { type: String, default: '', trim: true, maxlength: [1000, 'Notes cannot exceed 1000 characters'] },
  status: { type: String, enum: STATUSES, default: 'Pre-Authorisation', index: true },
  history: { type: [historySchema], default: [] },
  createdByName: { type: String, default: '' }
}, { timestamps: true });

module.exports = mongoose.model('InsuranceClaim', insuranceClaimSchema);
module.exports.STATUSES = STATUSES;
module.exports.ACTIVE = ACTIVE;
