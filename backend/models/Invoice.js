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
  paymentMode: { type: String, enum: ['Cash', 'Card', 'UPI', 'Insurance', 'Advance'] }, // how a paid invoice was settled
  insurancePaid: { type: Number, default: 0 }, // part of `total` received from insurers (set by claim settlement)
  openClaimNo: { type: String, default: '' }, // the claim in progress; the bill is locked while it is set
  claimApproved: { type: Number, default: 0 }, // approved on that claim; the rest is the patient's share
  partPaid: { type: Number, default: 0 }, // paid by the patient before the bill was fully settled
  partPayments: [{ _id: false, amount: Number, mode: String, at: Date, byName: String }],
  advanceUsed: { type: Number, default: 0 }, // paid out of the patient's advance
  advancePayments: [{ _id: false, amount: Number, at: Date, byName: String }],
  paidByName: { type: String },
  createdByName: { type: String },
  discountReason: { type: String },
  discountByName: { type: String },
  cancelReason: { type: String },
  cancelledByName: { type: String },
  cancelledAt: { type: Date }
}, { timestamps: true });

module.exports = mongoose.model('Invoice', invoiceSchema);
