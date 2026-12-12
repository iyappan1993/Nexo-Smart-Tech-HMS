const mongoose = require('mongoose');

const TYPES = ['Hemodialysis', 'Peritoneal Dialysis', 'CRRT', 'SLED'];
const SHIFTS = ['Morning', 'Afternoon', 'Evening', 'Night'];
const ACCESS = ['AV Fistula', 'AV Graft', 'Central Venous Catheter', 'Peritoneal Catheter', 'Other'];

const dialysisSessionSchema = new mongoose.Schema({
  sessionNo: { type: String, required: true, unique: true },
  patient: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient', required: true, index: true },
  doctor: { type: mongoose.Schema.Types.ObjectId, ref: 'Doctor', default: null },
  technician: { type: String, default: '', trim: true, maxlength: 80 },
  type: { type: String, enum: { values: TYPES, message: 'Please select a dialysis type' }, default: 'Hemodialysis' },
  date: { type: String, required: [true, 'Date is required'], index: true }, // YYYY-MM-DD
  shift: { type: String, enum: { values: SHIFTS, message: 'Please select a shift' }, required: [true, 'Shift is required'] },
  machineNo: { type: String, required: [true, 'Machine is required'], trim: true, maxlength: [20, 'Machine cannot exceed 20 characters'] },
  status: { type: String, enum: ['Scheduled', 'In Progress', 'Completed', 'Cancelled'], default: 'Scheduled', index: true },
  accessType: { type: String, enum: { values: [...ACCESS, ''], message: 'Please select a valid access type' }, default: '' },
  dialyzer: { type: String, default: '', trim: true, maxlength: 60 },
  durationHours: { type: Number, default: 4, min: [0.5, 'Duration must be between 0.5 and 24 hours'], max: [24, 'Duration must be between 0.5 and 24 hours'] },
  bloodFlowRate: { type: Number, min: 0, max: 600 }, // mL/min
  heparin: { type: String, default: '', trim: true, maxlength: 60 },
  dryWeight: { type: Number, min: 0, max: 500 },
  preWeight: { type: Number, min: 0, max: 500 },
  postWeight: { type: Number, min: 0, max: 500 },
  preBP: { type: String, default: '', trim: true, maxlength: 10 },
  postBP: { type: String, default: '', trim: true, maxlength: 10 },
  ufGoal: { type: Number, min: 0, max: 20 }, // litres
  ufAchieved: { type: Number, min: 0, max: 20 },
  complications: { type: String, default: '', trim: true, maxlength: [500, 'Complications cannot exceed 500 characters'] },
  notes: { type: String, default: '', trim: true, maxlength: [1000, 'Notes cannot exceed 1000 characters'] },
  fee: { type: Number, default: 0, min: [0, 'Fee cannot be negative'] },
  invoice: { type: mongoose.Schema.Types.ObjectId, ref: 'Invoice', default: null },
  startedAt: { type: Date },
  endedAt: { type: Date },
  createdByName: { type: String, default: '' }
}, { timestamps: true });

module.exports = mongoose.model('DialysisSession', dialysisSessionSchema);
module.exports.TYPES = TYPES;
module.exports.SHIFTS = SHIFTS;
module.exports.ACCESS = ACCESS;
