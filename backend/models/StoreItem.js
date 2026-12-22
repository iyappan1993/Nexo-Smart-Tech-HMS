const mongoose = require('mongoose');

const CATEGORIES = ['Surgical', 'Consumable', 'Linen', 'Stationery', 'Housekeeping', 'Equipment', 'Other'];

// A non-medicine item kept in stores. Medicines have their own master (Medicine), one record per batch.
const storeItemSchema = new mongoose.Schema({
  name: { type: String, required: [true, 'Item name is required'], unique: true, trim: true, maxlength: [100, 'Name cannot exceed 100 characters'] },
  category: { type: String, enum: { values: CATEGORIES, message: 'Please select a category' }, default: 'Consumable' },
  unit: { type: String, default: 'pcs', trim: true, maxlength: [20, 'Unit cannot exceed 20 characters'] },
  stock: { type: Number, default: 0, min: [0, 'Stock cannot be negative'] },
  reorderLevel: { type: Number, default: 10, min: [0, 'Reorder level cannot be negative'] }
}, { timestamps: true });

module.exports = mongoose.model('StoreItem', storeItemSchema);
module.exports.CATEGORIES = CATEGORIES;
