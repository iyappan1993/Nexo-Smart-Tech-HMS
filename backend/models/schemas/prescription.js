const mongoose = require('mongoose');

// A medicine the doctor ordered on an OPD/IPD visit or emergency case. It stays pending until Pharmacy dispenses it.
module.exports = new mongoose.Schema({
  medicine: { type: mongoose.Schema.Types.ObjectId, ref: 'Medicine', required: true },
  name: { type: String, required: true },
  quantity: { type: Number, required: true, min: 1 },
  dose: { type: String, default: '', trim: true, maxlength: [50, 'Dose cannot exceed 50 characters'] },
  frequency: { type: String, default: '', trim: true, maxlength: 40 },
  days: { type: Number, min: 1, max: 365 },
  dosage: { type: String, default: '', trim: true, maxlength: [200, 'Dosage cannot exceed 200 characters'] },
  byName: { type: String, default: '' },
  at: { type: Date, default: Date.now },
  sale: { type: mongoose.Schema.Types.ObjectId, ref: 'PharmacySale', default: null },
  // What was actually handed over: the pharmacy may use another batch or give fewer than ordered
  dispensedMedicine: { type: mongoose.Schema.Types.ObjectId, ref: 'Medicine' },
  dispensedName: { type: String },
  dispensedQuantity: { type: Number },
  returnedAt: { type: Date }, // set when the dispensed medicine is taken back
  returnedByName: { type: String }
});
