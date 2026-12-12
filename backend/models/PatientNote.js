const mongoose = require('mongoose');
const { applySoftDelete } = require('../utils/softDelete');

const patientNoteSchema = new mongoose.Schema({
  patient: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient', required: true, index: true },
  title: { type: String, default: '', trim: true, maxlength: [150, 'Title cannot exceed 150 characters'] },
  content: { type: String, required: true, trim: true, maxlength: [10000, 'Note cannot exceed 10000 characters'] },
  createdByName: { type: String, default: '' },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
}, { timestamps: true });

applySoftDelete(patientNoteSchema);

module.exports = mongoose.model('PatientNote', patientNoteSchema);
