const mongoose = require('mongoose');

// Shared vitals sub-document used by the emergency, ICU and dialysis modules.
const vitalsSchema = new mongoose.Schema({
  bp: { type: String, default: '', trim: true, maxlength: 10 },
  pulse: { type: Number, min: 0, max: 300 },
  temperature: { type: Number, min: 80, max: 115 }, // Fahrenheit
  spo2: { type: Number, min: 0, max: 100 },
  respRate: { type: Number, min: 0, max: 100 },
  weight: { type: Number, min: 0, max: 500 },
  height: { type: Number, min: 0, max: 300 }
}, { _id: false });

module.exports = vitalsSchema;
