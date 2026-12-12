const mongoose = require('mongoose');

// The result of an ordered lab test, kept on the charge that ordered it (OPD/IPD visit or emergency case).
module.exports = new mongoose.Schema({
  text: { type: String, required: true, trim: true, maxlength: [2000, 'Result cannot exceed 2000 characters'] },
  byName: { type: String, default: '' }, // who last entered or corrected it
  at: { type: Date, default: Date.now }
}, { _id: false });
