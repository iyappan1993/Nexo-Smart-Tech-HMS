const mongoose = require('mongoose');
const vitalsSchema = require('./schemas/vitals');
const prescriptionSchema = require('./schemas/prescription');

const TRIAGE = ['Critical', 'Emergent', 'Urgent', 'Semi-Urgent', 'Non-Urgent'];
const STATUSES = ['Waiting', 'In Treatment', 'Admitted', 'Discharged', 'Referred', 'LAMA', 'Deceased'];

const noteSchema = new mongoose.Schema({
  kind: { type: String, enum: ['Doctor', 'Nurse'], required: true },
  text: { type: String, required: true, trim: true, maxlength: [1000, 'Note cannot exceed 1000 characters'] },
  byName: { type: String, default: '' },
  at: { type: Date, default: Date.now }
});

const labResultSchema = require('./schemas/labResult');

const chargeSchema = new mongoose.Schema({
  description: { type: String, required: true, trim: true, maxlength: 120 },
  amount: { type: Number, required: true, min: [0, 'Amount cannot be negative'] },
  byName: { type: String, default: '' },
  labTest: { type: mongoose.Schema.Types.ObjectId, ref: 'LabTest' }, // set when the charge is an ordered lab test
  result: { type: labResultSchema, default: undefined },
  sale: { type: mongoose.Schema.Types.ObjectId, ref: 'PharmacySale' }, // set when the charge is for dispensed medicines
  invoice: { type: mongoose.Schema.Types.ObjectId, ref: 'Invoice' }, // set when billed on its own, ahead of the case bill
  at: { type: Date, default: Date.now }
});

// One record per emergency / casualty presentation. The patient may be unidentified at arrival, so
// the demographic fields are captured here and the registered patient can be linked later.
const emergencyCaseSchema = new mongoose.Schema({
  caseNo: { type: String, required: true, unique: true },
  patient: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient', default: null, index: true },
  patientName: { type: String, default: '', trim: true, maxlength: [80, 'Name cannot exceed 80 characters'] },
  age: { type: Number, min: [0, 'Age must be between 0 and 120'], max: [120, 'Age must be between 0 and 120'] },
  gender: { type: String, default: '' },
  phone: { type: String, default: '', trim: true, maxlength: 15 },
  triage: { type: String, enum: { values: TRIAGE, message: 'Please select a triage level' }, required: true, index: true },
  arrivalMode: { type: String, enum: ['Walk-in', 'Ambulance', 'Police', 'Referred'], default: 'Walk-in' },
  broughtBy: { type: String, default: '', trim: true, maxlength: 100 },
  complaint: { type: String, required: [true, 'Presenting complaint is required'], trim: true, maxlength: [500, 'Complaint cannot exceed 500 characters'] },
  vitals: { type: vitalsSchema, default: () => ({}) },
  doctor: { type: mongoose.Schema.Types.ObjectId, ref: 'Doctor', default: null },
  status: { type: String, enum: STATUSES, default: 'Waiting', index: true },
  diagnosis: { type: String, default: '', trim: true, maxlength: [500, 'Diagnosis cannot exceed 500 characters'] },
  treatment: { type: String, default: '', trim: true, maxlength: [1000, 'Treatment cannot exceed 1000 characters'] },
  notes: [noteSchema],
  charges: [chargeSchema],
  prescriptions: [prescriptionSchema],
  disposition: { type: String, default: '', trim: true, maxlength: [500, 'Disposition notes cannot exceed 500 characters'] },
  // Filled in from the Discharge Summary module once the case is closed
  advice: { type: String, default: '', trim: true, maxlength: [1000, 'Advice cannot exceed 1000 characters'] },
  followUpDate: { type: String, default: '' },
  followUpNotes: { type: String, default: '', trim: true, maxlength: 500 },
  summaryEditedByName: { type: String, default: '' },
  summaryEditedAt: { type: Date },
  invoice: { type: mongoose.Schema.Types.ObjectId, ref: 'Invoice', default: null },
  arrivedAt: { type: Date, default: Date.now },
  treatmentStartedAt: { type: Date },
  closedAt: { type: Date },
  createdByName: { type: String, default: '' }
}, { timestamps: true });

module.exports = mongoose.model('EmergencyCase', emergencyCaseSchema);
module.exports.TRIAGE = TRIAGE;
module.exports.STATUSES = STATUSES;
