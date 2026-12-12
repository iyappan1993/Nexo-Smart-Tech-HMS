// One-time backfill: link existing records' registeredBy snapshot to a live
// User via registeredById, so a later name change is reflected everywhere.
// Only fills records that don't have registeredById yet; matches by looking
// up the User whose *current* name equals the stored snapshot, falling back
// to the sole admin account when the snapshot no longer matches any user
// (e.g. that admin has since renamed themselves).
require('dotenv').config();
const mongoose = require('mongoose');
const User = require('../models/User');
const Patient = require('../models/Patient');
const Doctor = require('../models/Doctor');
const Nurse = require('../models/Nurse');

async function backfill(Model, label, fallbackUserId) {
  const docs = await Model.find({
    registeredBy: { $ne: '' },
    registeredById: { $exists: false }
  }).select('registeredBy');

  let updated = 0;
  for (const doc of docs) {
    const match = await User.findOne({ name: doc.registeredBy });
    const registeredById = match ? match._id : fallbackUserId;
    if (!registeredById) continue;
    await Model.updateOne({ _id: doc._id }, { $set: { registeredById } });
    updated += 1;
  }
  console.log(`${label}: backfilled ${updated}/${docs.length}`);
}

async function run() {
  await mongoose.connect(process.env.MONGO_URI);

  const admins = await User.find({ role: 'admin' }).sort({ createdAt: 1 });
  const fallback = admins[0]?._id;
  if (fallback) {
    console.log(`Falling back to earliest admin account (${admins[0].name}) for unmatched snapshots.`);
  }

  await backfill(User, 'Users', fallback);
  await backfill(Patient, 'Patients', fallback);
  await backfill(Doctor, 'Doctors', fallback);
  await backfill(Nurse, 'Nurses', fallback);

  await mongoose.disconnect();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
