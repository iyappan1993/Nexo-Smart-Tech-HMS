const AADHAR_REGEX = /^\d{12}$/;
const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MOBILE_REGEX = /^\d{10}$/;
const NAME_REGEX = /^[A-Za-z]+(?:[.' -]+[A-Za-z]+)*\.?$/;
const BP_REGEX = /^\d{2,3}\/\d{2,3}$/;

const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

function isNotFutureDate(value) {
  if (!value) return true;
  return new Date(value).getTime() <= Date.now();
}

// Auto-prefixes doctor names with "Dr." so staff don't have to type it every time.
function ensureDrPrefix(name) {
  const trimmed = (name || '').trim();
  if (!trimmed) return trimmed;
  if (/^dr\.?\s/i.test(trimmed) || /^dr\.?$/i.test(trimmed)) return trimmed;
  return `Dr. ${trimmed}`;
}

module.exports = {
  AADHAR_REGEX,
  PAN_REGEX,
  EMAIL_REGEX,
  MOBILE_REGEX,
  NAME_REGEX,
  BP_REGEX,
  BLOOD_GROUPS,
  isNotFutureDate,
  ensureDrPrefix
};
