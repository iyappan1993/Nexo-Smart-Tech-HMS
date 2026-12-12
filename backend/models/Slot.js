const mongoose = require('mongoose');

const TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

// A recurring weekly availability slot: the doctor is available on `days`
// (0 = Sunday ... 6 = Saturday) between startTime and endTime (24h "HH:mm").
const slotSchema = new mongoose.Schema({
  doctor: { type: mongoose.Schema.Types.ObjectId, ref: 'Doctor', required: true },
  days: {
    type: [{ type: Number, min: 0, max: 6 }],
    validate: [(v) => v.length > 0, 'Select at least one day']
  },
  startTime: { type: String, required: true, match: [TIME_REGEX, 'Start time must be in HH:mm format'] },
  endTime: { type: String, required: true, match: [TIME_REGEX, 'End time must be in HH:mm format'] },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
}, { timestamps: true });

slotSchema.index({ doctor: 1, startTime: 1 });

module.exports = mongoose.model('Slot', slotSchema);
