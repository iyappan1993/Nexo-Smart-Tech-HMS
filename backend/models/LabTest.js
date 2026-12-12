const mongoose = require('mongoose');
const { applySoftDelete } = require('../utils/softDelete');

// Lab test master: the list of tests that can be ordered on an OPD or IPD visit.
const labTestSchema = new mongoose.Schema({
  name: { type: String, required: [true, 'Test name is required'], trim: true, maxlength: [100, 'Name cannot exceed 100 characters'] },
  category: { type: String, default: '', trim: true, maxlength: [60, 'Category cannot exceed 60 characters'] },
  sampleType: { type: String, default: '', trim: true, maxlength: [60, 'Sample type cannot exceed 60 characters'] },
  price: { type: Number, required: [true, 'Price is required'], min: [1, 'Price must be at least 1'] }
}, { timestamps: true });

applySoftDelete(labTestSchema);
// Case-insensitive, so "CBC" and "cbc" can't both exist.
labTestSchema.index(
  { name: 1 },
  { unique: true, collation: { locale: 'en', strength: 2 }, partialFilterExpression: { isDeleted: false } }
);

module.exports = mongoose.model('LabTest', labTestSchema);
