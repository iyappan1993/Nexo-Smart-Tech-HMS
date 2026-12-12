const mongoose = require('mongoose');

const itemSchema = new mongoose.Schema({
  description: { type: String, required: true },
  amount: { type: Number, required: true }, // line total
  quantity: { type: Number }
}, { _id: false });

const invoiceSchema = new mongoose.Schema({
  invoiceNo: { type: String, required: true, unique: true },
  patientId: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient', required: true },
  items: { type: [itemSchema], required: true },
  subtotal: { type: Number, required: true },
  discount: { type: Number, default: 0 },
  tax: { type: Number, default: 0 },
  total: { type: Number, required: true },
  visitId: { type: mongoose.Schema.Types.ObjectId, ref: 'Visit', default: null },
  status: { type: String, enum: ['Unpaid', 'Paid', 'Pending', 'Overdue', 'Cancelled'], default: 'Unpaid' },
  paidAt: { type: Date },
  paymentMode: { type: String, enum: ['Cash', 'Card', 'UPI'] }, // how a paid invoice was settled
  paidByName: { type: String },
  createdByName: { type: String },
  discountReason: { type: String },
  discountByName: { type: String },
  cancelReason: { type: String },
  cancelledByName: { type: String },
  cancelledAt: { type: Date }
}, { timestamps: true });

module.exports = mongoose.model('Invoice', invoiceSchema);
