const mongoose = require('mongoose');

// Every time a store item's stock goes up (goods received) or down (issued to a department).
const storeMovementSchema = new mongoose.Schema({
  item: { type: mongoose.Schema.Types.ObjectId, ref: 'StoreItem', required: true, index: true },
  type: { type: String, enum: ['Received', 'Issued'], required: true },
  quantity: { type: Number, required: true, min: 1 },
  detail: { type: String, default: '', trim: true, maxlength: 100 }, // order number, or who it was issued to
  byName: { type: String, default: '' }
}, { timestamps: true });

storeMovementSchema.index({ createdAt: -1 });

module.exports = mongoose.model('StoreMovement', storeMovementSchema);
