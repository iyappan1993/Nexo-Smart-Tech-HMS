const mongoose = require('mongoose');
const { applySoftDelete } = require('../utils/softDelete');

const patientDocumentSchema = new mongoose.Schema({
  patient: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient', required: true, index: true },
  title: { type: String, required: true, trim: true, maxlength: [150, 'Title cannot exceed 150 characters'] },
  category: { type: String, enum: ['Prescription', 'Lab Report', 'Scan / X-Ray', 'Discharge Summary', 'Other'], default: 'Other' },
  fileName: { type: String, required: true },
  mimeType: { type: String, required: true },
  size: { type: Number, required: true },
  storedName: { type: String, required: true },
  uploadedByName: { type: String, default: '' },
  uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
}, { timestamps: true });

applySoftDelete(patientDocumentSchema);

// storedName is an internal disk path component; never expose it.
patientDocumentSchema.set('toJSON', {
  virtuals: true,
  transform: (doc, ret) => {
    delete ret._id;
    delete ret.__v;
    delete ret.storedName;
  }
});

module.exports = mongoose.model('PatientDocument', patientDocumentSchema);
