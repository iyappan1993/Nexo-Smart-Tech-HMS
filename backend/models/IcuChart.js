const mongoose = require('mongoose');
const vitalsSchema = require('./schemas/vitals');

// One ICU monitoring entry (a "chart round") for an admitted patient.
const icuChartSchema = new mongoose.Schema({
  visit: { type: mongoose.Schema.Types.ObjectId, ref: 'Visit', required: true, index: true },
  patient: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient', required: true },
  recordedAt: { type: Date, default: Date.now, index: true },
  vitals: { type: vitalsSchema, default: () => ({}) },
  gcs: { type: Number, min: [3, 'GCS must be between 3 and 15'], max: [15, 'GCS must be between 3 and 15'] },
  onVentilator: { type: Boolean, default: false },
  ventMode: { type: String, default: '', trim: true, maxlength: 30 },
  fio2: { type: Number, min: [21, 'FiO2 must be between 21 and 100'], max: [100, 'FiO2 must be between 21 and 100'] },
  peep: { type: Number, min: 0, max: 40 },
  intake: { type: Number, default: 0, min: [0, 'Intake cannot be negative'] }, // mL
  output: { type: Number, default: 0, min: [0, 'Output cannot be negative'] }, // mL (urine + drains)
  infusions: { type: String, default: '', trim: true, maxlength: [300, 'Infusions cannot exceed 300 characters'] },
  notes: { type: String, default: '', trim: true, maxlength: [1000, 'Notes cannot exceed 1000 characters'] },
  byName: { type: String, default: '' },
  byRole: { type: String, default: '' }
}, { timestamps: true });

module.exports = mongoose.model('IcuChart', icuChartSchema);
