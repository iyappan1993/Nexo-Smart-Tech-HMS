export const MOBILE_REGEX = /^\d{10}$/;
export const NAME_REGEX = /^[A-Za-z]+(?:[.' -]+[A-Za-z]+)*\.?$/;
export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const AADHAR_REGEX = /^\d{12}$/;
export const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]$/;

export const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
export const BP_REGEX = /^\d{2,3}\/\d{2,3}$/;

export function validateName(value, label = 'Name') {
  if (!value || !value.trim()) return `${label} is required`;
  if (!NAME_REGEX.test(value.trim())) return `${label} must contain only letters and spaces`;
  return '';
}

export function validateMobile(value, label = 'Phone number', required = true) {
  if (!value) return required ? `${label} is required` : '';
  if (!MOBILE_REGEX.test(value)) return `${label} must be exactly 10 digits`;
  return '';
}

export function validateSecondaryMobile(value, primaryValue, label = 'Secondary phone number') {
  if (!value) return '';
  if (!MOBILE_REGEX.test(value)) return `${label} must be exactly 10 digits`;
  if (primaryValue && value === primaryValue) return `${label} must be different from primary phone number`;
  return '';
}

export function validateEmail(value, required = false) {
  if (!value) return required ? 'Email is required' : '';
  if (!EMAIL_REGEX.test(value)) return 'Please enter a valid email address';
  return '';
}

export function validateAge(value) {
  if (value === '' || value === null || value === undefined) return 'Age is required';
  const n = Number(value);
  if (!Number.isFinite(n)) return 'Age must be a number';
  if (n < 0 || n > 120) return 'Age must be between 0 and 120';
  return '';
}

export function validateExperienceYears(value) {
  if (value === '' || value === null || value === undefined) return '';
  const n = Number(value);
  if (!Number.isFinite(n)) return 'Years of experience must be a number';
  if (n < 0 || n > 60) return 'Years of experience must be between 0 and 60';
  return '';
}

export function validateDob(value, required = false) {
  if (!value) return required ? 'Date of birth is required' : '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Please enter a valid date';
  if (date.getTime() > Date.now()) return 'Date of birth cannot be in the future';
  return '';
}

export function validateOptionalName(value, label = 'Name') {
  if (!value || !value.trim()) return '';
  if (!NAME_REGEX.test(value.trim())) return `${label} must contain only letters and spaces`;
  return '';
}

export function validateOptionalPastDate(value, label = 'Date') {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Please enter a valid date';
  if (date.getTime() > Date.now()) return `${label} cannot be in the future`;
  return '';
}

export function validateHeartRate(value, required = false) {
  if (value === '' || value === null || value === undefined) return required ? 'Heart rate is required' : '';
  const n = Number(value);
  if (!Number.isFinite(n)) return 'Heart rate must be a number';
  if (n < 20 || n > 300) return 'Heart rate must be between 20 and 300 bpm';
  return '';
}

export function validateBloodPressure(value, required = false) {
  if (!value) return required ? 'Blood pressure is required' : '';
  if (!BP_REGEX.test(value)) return 'Blood pressure must be in the format systolic/diastolic (e.g. 120/80)';
  return '';
}

export function validateRequiredText(value, label) {
  if (!value || !String(value).trim()) return `${label} is required`;
  return '';
}

export function validateHeight(value) {
  if (value === '' || value === null || value === undefined) return '';
  const n = Number(value);
  if (!Number.isFinite(n)) return 'Height must be a number';
  if (n < 30 || n > 300) return 'Height must be between 30 and 300 cm';
  return '';
}

export function validateWeight(value) {
  if (value === '' || value === null || value === undefined) return '';
  const n = Number(value);
  if (!Number.isFinite(n)) return 'Weight must be a number';
  if (n < 1 || n > 500) return 'Weight must be between 1 and 500 kg';
  return '';
}

function validateRange(value, label, min, max, unit) {
  if (value === '' || value === null || value === undefined) return '';
  const n = Number(value);
  if (!Number.isFinite(n)) return `${label} must be a number`;
  if (n < min || n > max) return `${label} must be between ${min} and ${max} ${unit}`;
  return '';
}
export const validateRespRate = (v) => validateRange(v, 'Respiratory rate', 4, 100, '/min');
export const validateSpo2 = (v) => validateRange(v, 'SpO2', 50, 100, '%');
export const validateTemperature = (v) => validateRange(v, 'Temperature', 90, 110, '°F');

export function validateBloodGroup(value) {
  if (!value) return '';
  if (!BLOOD_GROUPS.includes(value)) return 'Please select a valid blood group';
  return '';
}

export function validateAadhar(value, required = false) {
  if (!value) return required ? 'Aadhar number is required' : '';
  if (!AADHAR_REGEX.test(value)) return 'Aadhar number must be 12 digits';
  return '';
}

export function validatePan(value, required = false) {
  if (!value) return required ? 'PAN number is required' : '';
  if (!PAN_REGEX.test(value.toUpperCase())) return 'Enter a valid PAN (e.g. ABCDE1234F)';
  return '';
}

export function validateGender(value, required = false) {
  if (!value) return required ? 'Gender is required' : '';
  return '';
}

export function validateBankDetails(bankDetails, required = false) {
  if (!required) return '';
  const bank = bankDetails || {};
  return firstError(
    validateRequiredText(bank.accountHolderName, 'Bank account holder name'),
    validateRequiredText(bank.accountNumber, 'Bank account number'),
    validateRequiredText(bank.ifsc, 'IFSC code'),
    validateRequiredText(bank.bankName, 'Bank name')
  );
}

// Returns the first error message found, or '' if all pass.
export function firstError(...errors) {
  return errors.find(Boolean) || '';
}

// Shared validation for Doctor staff form (name, phone required; rest optional).
export function validateStaffForm(form, { requirePhone = true } = {}) {
  return firstError(
    validateName(form.name, 'Full name'),
    validateOptionalName(form.lastName, 'Last name'),
    requirePhone ? validateMobile(form.phone, 'Phone number') : validateMobile(form.phone, 'Phone number', false),
    validateEmail(form.email),
    validateDob(form.dob),
    validateAadhar(form.aadhar),
    validatePan(form.pan),
    validateExperienceYears(form.experienceYears),
    validateOptionalPastDate(form.dateOfQualification, 'Date of qualification')
  );
}

// Nurse form: every field, including bank details, is mandatory.
export function validateNurseForm(form) {
  return firstError(
    validateName(form.name, 'Full name'),
    validateRequiredText(form.department, 'Department'),
    validateRequiredText(form.wardAssigned, 'Ward assigned'),
    validateRequiredText(form.qualification, 'Qualification'),
    validateMobile(form.phone, 'Phone number'),
    validateEmail(form.email, true),
    validateGender(form.gender, true),
    validateDob(form.dob, true),
    validateAadhar(form.aadhar, true),
    validatePan(form.pan, true),
    validateExperienceYears(form.experienceYears),
    validateBankDetails(form.bankDetails, true)
  );
}

// Admin/receptionist user form: every field is mandatory; password only required on create.
export function validateUserForm(form, { isCreate = false } = {}) {
  return firstError(
    validateRequiredText(form.username, 'Username'),
    validateName(form.name, 'Full name'),
    validateEmail(form.email, true),
    isCreate ? validateRequiredText(form.password, 'Password') : '',
    validateRequiredText(form.qualification, 'Qualification'),
    validateGender(form.gender, true),
    validateDob(form.dob, true),
    validateAadhar(form.aadhar, true),
    validatePan(form.pan, true),
    validateExperienceYears(form.experienceYears),
    validateBankDetails(form.bankDetails, true)
  );
}

// Login credentials for doctor/nurse accounts; password only required when creating.
export function validateLoginCredentials(form, { isCreate = false } = {}) {
  if (!/^[A-Za-z0-9._-]{3,30}$/.test(form.username || '')) {
    return 'Username must be 3-30 characters (letters, numbers, dot, underscore or hyphen)';
  }
  if (isCreate && !form.password) return 'Password is required';
  if (form.password && form.password.length < 6) return 'Password must be at least 6 characters';
  return '';
}
