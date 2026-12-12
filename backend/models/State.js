const mongoose = require('mongoose');

const stateSchema = new mongoose.Schema({
  name: { type: String, required: true, unique: true, trim: true }
}, { timestamps: true, collection: 'master_data_states' });

module.exports = mongoose.model('State', stateSchema);
