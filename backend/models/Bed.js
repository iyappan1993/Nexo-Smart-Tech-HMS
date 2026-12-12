const mongoose = require('mongoose');
const { applySoftDelete } = require('../utils/softDelete');

const WARDS = ['General Ward', 'Semi-Private', 'Private Room', 'ICU', 'Emergency', 'Maternity', 'Pediatric'];

const bedSchema = new mongoose.Schema({
  bedNumber: { type: String, required: [true, 'Bed number is required'], trim: true, maxlength: [20, 'Bed number cannot exceed 20 characters'] },
  ward: { type: String, required: true, enum: { values: WARDS, message: 'Please select a valid ward' } },
  floor: { type: String, default: '', trim: true, maxlength: [20, 'Floor cannot exceed 20 characters'] },
  dailyCharge: { type: Number, min: [0, 'Daily charge cannot be negative'], default: 0 },
  status: { type: String, enum: ['Available', 'Occupied', 'Maintenance'], default: 'Available' },
  currentAdmission: { type: mongoose.Schema.Types.ObjectId, ref: 'BedAdmission', default: null }
}, { timestamps: true });

applySoftDelete(bedSchema);
bedSchema.index({ bedNumber: 1 }, { unique: true, partialFilterExpression: { isDeleted: false } });

module.exports = mongoose.model('Bed', bedSchema);
module.exports.WARDS = WARDS;
