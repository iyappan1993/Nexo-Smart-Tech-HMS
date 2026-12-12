const mongoose = require('mongoose');

const addressSchema = new mongoose.Schema({
  doorNo: { type: String, default: '' },
  street: { type: String, default: '' },
  city: { type: String, default: '' },
  state: { type: String, default: '' },
  country: { type: String, default: '' },
  zipcode: { type: String, default: '' }
}, { _id: false });

module.exports = addressSchema;
