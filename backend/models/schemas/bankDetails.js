const mongoose = require('mongoose');

const bankDetailsSchema = new mongoose.Schema({
  accountHolderName: { type: String, default: '' },
  accountNumber: { type: String, default: '' },
  ifsc: { type: String, default: '' },
  bankName: { type: String, default: '' },
  branch: { type: String, default: '' }
}, { _id: false });

module.exports = bankDetailsSchema;
