const FIELD_LABELS = {
  primaryPhone: 'Primary phone number',
  secondaryPhone: 'Secondary phone number',
  phone: 'Phone number',
  email: 'Email address',
  patientId: 'Patient ID'
};

function mongooseErrorResponse(err) {
  if (err && err.code === 11000) {
    const field = Object.keys(err.keyPattern || err.keyValue || {})[0] || 'field';
    const label = FIELD_LABELS[field] || field;
    return { status: 400, message: `${label} already exists` };
  }

  if (err && err.name === 'ValidationError') {
    const firstError = Object.values(err.errors)[0];
    return { status: 400, message: firstError?.message || 'Validation failed' };
  }

  if (err && err.name === 'CastError') {
    const label = FIELD_LABELS[err.path] || err.path;
    return { status: 400, message: `Invalid value provided for ${label}` };
  }

  return null;
}

module.exports = { mongooseErrorResponse };
