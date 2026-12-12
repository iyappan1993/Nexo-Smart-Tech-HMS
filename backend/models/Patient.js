const mongoose = require('mongoose');
const { applySoftDelete } = require('../utils/softDelete');
const { EMAIL_REGEX, MOBILE_REGEX, NAME_REGEX, BP_REGEX, BLOOD_GROUPS, isNotFutureDate } = require('../utils/validators');

const patientSchema = new mongoose.Schema({
  patientId: { type: String, required: true, unique: true },
  name: {
    type: String,
    required: true,
    match: [NAME_REGEX, 'Name must contain only letters and spaces']
  },
  age: {
    type: Number,
    required: true,
    min: [0, 'Age must be between 0 and 120'],
    max: [120, 'Age must be between 0 and 120']
  },
  dob: {
    type: Date,
    validate: [isNotFutureDate, 'Date of birth cannot be in the future']
  },
  gender: { type: String, required: true },
  maritalStatus: { type: String, enum: ['Single', 'Married', 'Divorced', 'Widowed', ''], default: '' },
  occupation: { type: String, trim: true, default: '' },
  primaryPhone: {
    type: String,
    required: true,
    match: [MOBILE_REGEX, 'Primary phone number must be exactly 10 digits']
  },
  secondaryPhone: {
    type: String,
    default: '',
    validate: [
      {
        validator: function (v) { return !v || MOBILE_REGEX.test(v); },
        message: 'Secondary phone number must be exactly 10 digits'
      },
      {
        validator: function (v) { return !v || v !== this.primaryPhone; },
        message: 'Secondary phone number must be different from primary phone number'
      }
    ]
  },
  email: {
    type: String,
    match: [EMAIL_REGEX, 'Please enter a valid email address']
  },
  heartRate: {
    type: Number,
    required: true,
    min: [20, 'Heart rate must be between 20 and 300 bpm'],
    max: [300, 'Heart rate must be between 20 and 300 bpm']
  },
  bloodPressure: {
    type: String,
    required: true,
    match: [BP_REGEX, 'Blood pressure must be in the format systolic/diastolic (e.g. 120/80)']
  },
  allergies: { type: [String], default: [] }, // medicines, foods or materials the patient reacts to
  height: {
    type: Number,
    min: [30, 'Height must be between 30 and 300 cm'],
    max: [300, 'Height must be between 30 and 300 cm']
  },
  weight: {
    type: Number,
    min: [1, 'Weight must be between 1 and 500 kg'],
    max: [500, 'Weight must be between 1 and 500 kg']
  },
  respRate: {
    type: Number,
    min: [4, 'Respiratory rate must be between 4 and 100 /min'],
    max: [100, 'Respiratory rate must be between 4 and 100 /min']
  },
  spo2: {
    type: Number,
    min: [50, 'SpO2 must be between 50 and 100 %'],
    max: [100, 'SpO2 must be between 50 and 100 %']
  },
  temperature: {
    type: Number,
    min: [90, 'Temperature must be between 90 and 110 °F'],
    max: [110, 'Temperature must be between 90 and 110 °F']
  },
  address: { type: String, required: true },
  bloodGroup: {
    type: String,
    default: '',
    enum: { values: [...BLOOD_GROUPS, ''], message: 'Please select a valid blood group' }
  },
  registeredBy: { type: String, default: '' },
  registeredById: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
}, { timestamps: true });

applySoftDelete(patientSchema);
// Not unique: family members (parent, spouse, children) can share one mobile number.
// Each patient is identified by their unique patientId.
patientSchema.index({ primaryPhone: 1 });
patientSchema.index({ email: 1 }, { unique: true, partialFilterExpression: { isDeleted: false, email: { $exists: true } } });

module.exports = mongoose.model('Patient', patientSchema);
