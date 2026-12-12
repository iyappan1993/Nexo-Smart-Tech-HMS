const mongoose = require('mongoose');
const bankDetailsSchema = require('./schemas/bankDetails');
const { AADHAR_REGEX, PAN_REGEX, EMAIL_REGEX, MOBILE_REGEX, NAME_REGEX, isNotFutureDate } = require('../utils/validators');
const { applySoftDelete } = require('../utils/softDelete');

const nurseSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    match: [NAME_REGEX, 'Name must contain only letters and spaces']
  },
  department: { type: String, required: true },
  shift: { type: String, enum: ['Morning', 'Evening', 'Night'], default: 'Morning' },
  wardAssigned: { type: String, required: true },
  qualification: { type: String, required: true },
  phone: {
    type: String,
    required: true,
    match: [MOBILE_REGEX, 'Phone number must be exactly 10 digits']
  },
  email: {
    type: String,
    required: true,
    match: [EMAIL_REGEX, 'Please enter a valid email address']
  },
  avatar: { type: String, default: '' },
  gender: { type: String, required: true, enum: ['Male', 'Female', 'Other'] },
  maritalStatus: { type: String, enum: ['Single', 'Married', 'Divorced', 'Widowed', ''], default: '' },
  languagesSpoken: { type: String, default: '' },
  dob: {
    type: Date,
    required: true,
    validate: [isNotFutureDate, 'Date of birth cannot be in the future']
  },
  aadhar: { type: String, required: true, match: [AADHAR_REGEX, 'Aadhar number must be 12 digits'] },
  pan: { type: String, required: true, uppercase: true, match: [PAN_REGEX, 'Enter a valid PAN (e.g. ABCDE1234F)'] },
  experienceYears: { type: Number, min: [0, 'Years of experience must be between 0 and 60'], max: [60, 'Years of experience must be between 0 and 60'] },
  bankDetails: { type: bankDetailsSchema, default: () => ({}) },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  registeredBy: { type: String, default: '' },
  registeredById: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
}, { timestamps: true });

applySoftDelete(nurseSchema);
nurseSchema.index({ phone: 1 }, { unique: true, partialFilterExpression: { isDeleted: false } });
nurseSchema.index({ email: 1 }, { unique: true, partialFilterExpression: { isDeleted: false, email: { $exists: true } } });

module.exports = mongoose.model('Nurse', nurseSchema);
