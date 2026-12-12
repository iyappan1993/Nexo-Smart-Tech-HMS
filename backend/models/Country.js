const mongoose = require('mongoose');

const countrySchema = new mongoose.Schema({
  name: { type: String, required: true, unique: true, trim: true }
}, { timestamps: true, collection: 'master_data_countries' });

module.exports = mongoose.model('Country', countrySchema);
