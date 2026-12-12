const mongoose = require('mongoose');

// One record per stay in a bed. A transfer closes the current record and opens a new one.
const bedAdmissionSchema = new mongoose.Schema({
  bed: { type: mongoose.Schema.Types.ObjectId, ref: 'Bed', required: true, index: true },
  patient: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient', required: true, index: true },
  doctor: { type: mongoose.Schema.Types.ObjectId, ref: 'Doctor', default: null },
  reason: { type: String, default: '', trim: true, maxlength: [300, 'Reason cannot exceed 300 characters'] },
  status: { type: String, enum: ['Admitted', 'Discharged', 'Transferred'], default: 'Admitted', index: true },
  admittedAt: { type: Date, default: Date.now },
  endedAt: { type: Date },
  notes: { type: String, default: '', trim: true, maxlength: [500, 'Notes cannot exceed 500 characters'] },
  admittedByName: { type: String, default: '' }
}, { timestamps: true });

module.exports = mongoose.model('BedAdmission', bedAdmissionSchema);
