const mongoose = require('mongoose');

const saleItemSchema = new mongoose.Schema({
  medicine: { type: mongoose.Schema.Types.ObjectId, ref: 'Medicine', required: true },
  name: { type: String, required: true },
  quantity: { type: Number, required: true, min: 1 },
  price: { type: Number, required: true, min: 0 },
  amount: { type: Number, required: true, min: 0 },
  returned: { type: Number, default: 0 } // quantity taken back; `total` on the sale is net of it
}, { _id: false });

const returnSchema = new mongoose.Schema({
  medicine: { type: mongoose.Schema.Types.ObjectId, ref: 'Medicine' },
  name: String,
  quantity: Number,
  amount: Number,
  byName: String,
  at: Date
}, { _id: false });

// A pharmacy dispensing. Billed to an open visit, to a new invoice (registered patient), or as a cash walk-in sale.
const pharmacySaleSchema = new mongoose.Schema({
  saleNo: { type: String, required: true, unique: true },
  patient: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient', default: null, index: true },
  customerName: { type: String, default: '', trim: true, maxlength: 80 },
  visit: { type: mongoose.Schema.Types.ObjectId, ref: 'Visit', default: null },
  items: { type: [saleItemSchema], validate: [(v) => v.length > 0, 'Add at least one medicine'] },
  total: { type: Number, required: true, min: 0 },
  returns: { type: [returnSchema], default: [] },
  billing: { type: String, enum: ['Visit', 'Emergency', 'Invoice', 'Cash'], required: true },
  invoice: { type: mongoose.Schema.Types.ObjectId, ref: 'Invoice', default: null },
  notes: { type: String, default: '', trim: true, maxlength: 300 },
  paymentMode: { type: String, enum: ['Cash', 'Card', 'UPI'] }, // walk-in sales, paid at the counter
  dispensedByName: { type: String, default: '' }
}, { timestamps: true });

module.exports = mongoose.model('PharmacySale', pharmacySaleSchema);
