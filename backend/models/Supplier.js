const mongoose = require('mongoose');

const supplierSchema = new mongoose.Schema({
  name: { type: String, required: [true, 'Supplier name is required'], unique: true, trim: true, maxlength: [100, 'Name cannot exceed 100 characters'] },
  phone: { type: String, default: '', trim: true, maxlength: [20, 'Phone cannot exceed 20 characters'] },
  email: { type: String, default: '', trim: true, maxlength: [100, 'Email cannot exceed 100 characters'] },
  gstNo: { type: String, default: '', trim: true, maxlength: [20, 'GST number cannot exceed 20 characters'] },
  address: { type: String, default: '', trim: true, maxlength: [300, 'Address cannot exceed 300 characters'] }
}, { timestamps: true });

module.exports = mongoose.model('Supplier', supplierSchema);
