const dns = require('dns');
const mongoose = require('mongoose');

// On some Windows machines Node only picks up 127.0.0.1 as its DNS server, so
// the SRV lookup behind mongodb+srv:// URIs fails with "querySrv ECONNREFUSED".
// Fall back to public resolvers in that case only.
if (dns.getServers().every((s) => s === '127.0.0.1' || s === '::1')) {
  dns.setServers(['8.8.8.8', '1.1.1.1']);
}

mongoose.set('toJSON', {
  virtuals: true,
  transform: (doc, ret) => {
    delete ret._id;
    delete ret.__v;
  }
});

async function connectDB() {
  const uri = process.env.MONGO_URI || 'mongodb://localhost:27017/nexo_smart_tech';
  await mongoose.connect(uri);
  // Host and database only: the URI itself carries the database password.
  console.log(`MongoDB connected -> ${mongoose.connection.host}/${mongoose.connection.name}`);

  // Rebuild indexes for soft-delete-aware models so old full-uniqueness
  // indexes (e.g. on phone/email/username) are replaced by the partial
  // ones that ignore soft-deleted records.
  const Patient = require('../models/Patient');
  const Doctor = require('../models/Doctor');
  const Nurse = require('../models/Nurse');
  const User = require('../models/User');
  const Bed = require('../models/Bed');
  await Promise.all([Patient, Doctor, Nurse, User, Bed].map((Model) => Model.syncIndexes()));
}

module.exports = connectDB;
