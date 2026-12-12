const mongoose = require('mongoose');

const nurseAttendanceSchema = new mongoose.Schema({
  nurse: { type: mongoose.Schema.Types.ObjectId, ref: 'Nurse', required: true },
  date: { type: String, required: true }, // YYYY-MM-DD
  status: { type: String, enum: ['Present', 'Absent', 'Leave', 'Half Day'], default: 'Present' },
  shift: { type: String, enum: ['Morning', 'Evening', 'Night'], default: 'Morning' },
  remarks: { type: String, default: '' }
}, { timestamps: true });

nurseAttendanceSchema.index({ nurse: 1, date: 1 }, { unique: true });

module.exports = mongoose.model('NurseAttendance', nurseAttendanceSchema);
