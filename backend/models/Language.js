const mongoose = require('mongoose');

const languageSchema = new mongoose.Schema({
  name: { type: String, required: true, unique: true, trim: true }
}, { timestamps: true, collection: 'master_data_languages' });

module.exports = mongoose.model('Language', languageSchema);
