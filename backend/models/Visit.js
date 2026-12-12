const mongoose = require('mongoose');
const prescriptionSchema = require('./schemas/prescription');

const vitalsSchema = new mongoose.Schema({
  bp: { type: String, default: '', trim: true, maxlength: 10 },
  pulse: { type: Number, min: 0, max: 300 },
  temperature: { type: Number, min: 80, max: 115 }, // Fahrenheit
  spo2: { type: Number, min: 0, max: 100 },
  respRate: { type: Number, min: 0, max: 100 },
  weight: { type: Number, min: 0, max: 500 },
  height: { type: Number, min: 0, max: 300 }
}, { _id: false });

const progressSchema = new mongoose.Schema({
  kind: { type: String, enum: ['Doctor', 'Nurse'], required: true },
  text: { type: String, required: true, trim: true, maxlength: [1000, 'Note cannot exceed 1000 characters'] },
  vitals: { type: vitalsSchema, default: undefined },
  byName: { type: String, default: '' },
  at: { type: Date, default: Date.now }
});

const labResultSchema = require('./schemas/labResult');

const chargeSchema = new mongoose.Schema({
  description: { type: String, required: true, trim: true, maxlength: 120 },
  amount: { type: Number, required: true, min: [0, 'Amount cannot be negative'] },
  labTest: { type: mongoose.Schema.Types.ObjectId, ref: 'LabTest' }, // set when the charge is an ordered lab test
  result: { type: labResultSchema, default: undefined },
  sale: { type: mongoose.Schema.Types.ObjectId, ref: 'PharmacySale' }, // set when the charge is for dispensed medicines
  byName: { type: String, default: '' },
  invoice: { type: mongoose.Schema.Types.ObjectId, ref: 'Invoice' }, // set when billed on its own, ahead of the visit bill
  at: { type: Date, default: Date.now }
});

// One record per patient encounter. OPD = a consultation, IPD = a hospital stay (one or more beds).
const visitSchema = new mongoose.Schema({
  type: { type: String, enum: ['OPD', 'IPD'], required: true, index: true },
  visitNo: { type: String, required: true, unique: true },
  patient: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient', required: true, index: true },
  doctor: { type: mongoose.Schema.Types.ObjectId, ref: 'Doctor', default: null },
  department: { type: String, default: '' },
  date: { type: String, required: true, index: true }, // YYYY-MM-DD the visit started
  tokenNo: { type: Number }, // OPD queue number, per doctor per day
  status: {
    type: String,
    enum: ['Registered', 'In Consultation', 'Completed', 'Cancelled', 'Admitted', 'Discharged'],
    required: true,
    index: true
  },
  appointment: { type: mongoose.Schema.Types.ObjectId, ref: 'Appointment', default: null },

  complaint: { type: String, default: '', trim: true, maxlength: [500, 'Complaint cannot exceed 500 characters'] },
  vitals: { type: vitalsSchema, default: () => ({}) },
  diagnosis: { type: String, default: '', trim: true, maxlength: [500, 'Diagnosis cannot exceed 500 characters'] },
  advice: { type: String, default: '', trim: true, maxlength: [1000, 'Advice cannot exceed 1000 characters'] },
  followUpDate: { type: String, default: '' },

  // IPD
  admission: { type: mongoose.Schema.Types.ObjectId, ref: 'BedAdmission', default: null }, // current bed stay
  admissions: [{ type: mongoose.Schema.Types.ObjectId, ref: 'BedAdmission' }], // every stay, for billing
  opdVisit: { type: mongoose.Schema.Types.ObjectId, ref: 'Visit', default: null }, // OPD visit this admission came from
  progress: [progressSchema],
  discharge: {
    condition: { type: String, default: '', trim: true, maxlength: 100 },
    summary: { type: String, default: '', trim: true, maxlength: [2000, 'Summary cannot exceed 2000 characters'] },
    followUp: { type: String, default: '', trim: true, maxlength: 500 }
  },
  // Who last corrected the record from the Discharge Summary module after the visit was closed
  summaryEditedByName: { type: String, default: '' },
  summaryEditedAt: { type: Date },

  charges: [chargeSchema],
  prescriptions: [prescriptionSchema],
  invoice: { type: mongoose.Schema.Types.ObjectId, ref: 'Invoice', default: null },
  startedAt: { type: Date },
  endedAt: { type: Date },
  createdByName: { type: String, default: '' }
}, { timestamps: true });

module.exports = mongoose.model('Visit', visitSchema);
