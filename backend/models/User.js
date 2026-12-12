const mongoose = require('mongoose');
const bankDetailsSchema = require('./schemas/bankDetails');
const { AADHAR_REGEX, PAN_REGEX, EMAIL_REGEX, NAME_REGEX, isNotFutureDate } = require('../utils/validators');
const { applySoftDelete } = require('../utils/softDelete');

// Doctor/nurse login accounts are created from their staff profile, where these
// details may be optional, so they are only mandatory for admin/receptionist users.
function requiredForAdminUsers() {
  return !['doctor', 'nurse'].includes(this.role);
}

const userSchema = new mongoose.Schema({
  username: { type: String, required: true },
  email: {
    type: String,
    required: requiredForAdminUsers,
    match: [EMAIL_REGEX, 'Please enter a valid email address']
  },
  passwordHash: { type: String, required: true },
  passwordEnc: { type: String, default: '' },
  name: {
    type: String,
    required: true,
    match: [NAME_REGEX, 'Name must contain only letters and spaces']
  },
  role: { type: String, enum: ['admin', 'receptionist', 'doctor', 'nurse'], default: 'receptionist' },
  qualification: { type: String, required: requiredForAdminUsers },
  avatar: { type: String, default: '' },
  gender: { type: String, required: requiredForAdminUsers, enum: ['Male', 'Female', 'Other'] },
  maritalStatus: { type: String, enum: ['Single', 'Married', 'Divorced', 'Widowed', ''], default: '' },
  languagesSpoken: { type: String, default: '' },
  dob: {
    type: Date,
    required: requiredForAdminUsers,
    validate: [isNotFutureDate, 'Date of birth cannot be in the future']
  },
  aadhar: { type: String, required: requiredForAdminUsers, match: [AADHAR_REGEX, 'Aadhar number must be 12 digits'] },
  pan: { type: String, required: requiredForAdminUsers, uppercase: true, match: [PAN_REGEX, 'Enter a valid PAN (e.g. ABCDE1234F)'] },
  experienceYears: { type: Number, min: [0, 'Years of experience must be between 0 and 60'], max: [60, 'Years of experience must be between 0 and 60'] },
  bankDetails: { type: bankDetailsSchema, default: () => ({}) },
  registeredBy: { type: String, default: '' },
  registeredById: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
}, { timestamps: true });

applySoftDelete(userSchema);
userSchema.index({ username: 1 }, { unique: true, partialFilterExpression: { isDeleted: false } });
userSchema.index({ email: 1 }, { unique: true, partialFilterExpression: { isDeleted: false, email: { $exists: true } } });

module.exports = mongoose.model('User', userSchema);
