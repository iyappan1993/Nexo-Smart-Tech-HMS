const mongoose = require('mongoose');

const ancVisitSchema = new mongoose.Schema({
  visitDate: { type: String, required: true },
  weight: { type: Number },
  bp: { type: String, default: '' },
  notes: { type: String, default: '' }
}, { _id: false });

const mchRecordSchema = new mongoose.Schema({
  motherId: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient', required: true },
  lmpDate: { type: String, required: true },
  expectedDeliveryDate: { type: String, required: true },
  ancVisits: { type: [ancVisitSchema], default: [] },
  status: { type: String, enum: ['Pregnant', 'Delivered'], default: 'Pregnant' },
  deliveryDate: { type: String, default: '' },
  deliveryOutcome: { type: String, enum: ['', 'Normal', 'Cesarean', 'Miscarriage'], default: '' },
  babyGender: { type: String, default: '' },
  babyWeight: { type: Number }
}, { timestamps: true });

module.exports = mongoose.model('MchRecord', mchRecordSchema);
