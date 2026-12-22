const mongoose = require('mongoose');

const STATUSES = ['Ordered', 'Partly Received', 'Received', 'Closed', 'Cancelled'];
const OPEN = ['Ordered', 'Partly Received'];

const lineSchema = new mongoose.Schema({
  kind: { type: String, enum: ['Medicine', 'Item'], required: true },
  medicine: { type: mongoose.Schema.Types.ObjectId, ref: 'Medicine' }, // the catalogue entry ordered
  storeItem: { type: mongoose.Schema.Types.ObjectId, ref: 'StoreItem' },
  name: { type: String, required: true },
  quantity: { type: Number, required: true, min: 1 },
  rate: { type: Number, required: true, min: 0 }, // purchase price per unit
  received: { type: Number, default: 0 }
});

const receiptSchema = new mongoose.Schema({
  billNo: { type: String, default: '' }, // the supplier's bill
  byName: String,
  at: Date,
  lines: [{ _id: false, name: String, quantity: Number, batchNo: String, expiryDate: String }]
}, { _id: false });

const purchaseOrderSchema = new mongoose.Schema({
  poNo: { type: String, required: true, unique: true },
  supplier: { type: mongoose.Schema.Types.ObjectId, ref: 'Supplier', required: true },
  items: { type: [lineSchema], validate: [(v) => v.length > 0, 'Add at least one item'] },
  total: { type: Number, required: true, min: 0 },
  status: { type: String, enum: STATUSES, default: 'Ordered', index: true },
  receipts: { type: [receiptSchema], default: [] },
  notes: { type: String, default: '', trim: true, maxlength: [500, 'Notes cannot exceed 500 characters'] },
  createdByName: { type: String, default: '' }
}, { timestamps: true });

module.exports = mongoose.model('PurchaseOrder', purchaseOrderSchema);
module.exports.STATUSES = STATUSES;
module.exports.OPEN = OPEN;
