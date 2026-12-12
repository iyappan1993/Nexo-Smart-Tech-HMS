const mongoose = require('mongoose');
const { applySoftDelete } = require('../utils/softDelete');

const FORMS = ['Tablet', 'Capsule', 'Syrup', 'Injection', 'Ointment', 'Drops', 'Inhaler', 'Infusion', 'Other'];

// Medicine master + stock. One document per medicine batch.
const medicineSchema = new mongoose.Schema({
  name: { type: String, required: [true, 'Medicine name is required'], trim: true, maxlength: [100, 'Name cannot exceed 100 characters'] },
  genericName: { type: String, default: '', trim: true, maxlength: [100, 'Generic name cannot exceed 100 characters'] },
  form: { type: String, enum: { values: FORMS, message: 'Please select a valid form' }, default: 'Tablet' },
  strength: { type: String, default: '', trim: true, maxlength: [30, 'Strength cannot exceed 30 characters'] },
  manufacturer: { type: String, default: '', trim: true, maxlength: [100, 'Manufacturer cannot exceed 100 characters'] },
  batchNo: { type: String, default: '', trim: true, maxlength: [30, 'Batch number cannot exceed 30 characters'] },
  expiryDate: { type: String, default: '' }, // YYYY-MM-DD
  price: { type: Number, required: [true, 'Unit price is required'], min: [0, 'Price cannot be negative'] },
  stock: { type: Number, default: 0, min: [0, 'Stock cannot be negative'], validate: { validator: Number.isInteger, message: 'Stock must be a whole number' } },
  reorderLevel: { type: Number, default: 10, min: [0, 'Reorder level cannot be negative'] }
}, { timestamps: true });

applySoftDelete(medicineSchema);
medicineSchema.index(
  { name: 1, strength: 1, batchNo: 1 },
  { unique: true, partialFilterExpression: { isDeleted: false } }
);

module.exports = mongoose.model('Medicine', medicineSchema);
module.exports.FORMS = FORMS;
