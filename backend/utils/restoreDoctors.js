// Restores doctor files that were removed while their visits and bed stays remained. The record ID is reused
// so the history links up again. Name and phone come from the appointment messages, department from the visits.
// Only matches that the records prove (or that hospital staff confirm) belong in CONFIRMED.
//
//   node utils/restoreDoctors.js           preview only
//   node utils/restoreDoctors.js --apply   create the missing doctor files
//   node utils/restoreDoctors.js --undo    remove restored files that nobody has completed since
require('dotenv').config();
const mongoose = require('mongoose');

// idEnd: last six characters of the missing doctor's record ID.
const CONFIRMED = [
  { idEnd: 'ad024f', name: 'Lavanya' },
  { idEnd: 'ad0249', name: 'Nirmal' },
  { idEnd: 'ad0235', name: 'Vijaya Kumar' }, // confirmed by hospital staff
  { idEnd: 'ad0227', name: 'Raj kumar' }, // confirmed by hospital staff
  { idEnd: 'ad023b', name: 'Ashwini' }, // confirmed by hospital staff
  { idEnd: 'ad0255', name: 'Kamal kumar' } // confirmed by hospital staff
];

async function plan(db) {
  const doctors = await db.collection('doctors').find({}, { projection: { _id: 1 } }).toArray();
  const have = new Set(doctors.map((d) => String(d._id)));
  const missing = new Map();
  for (const name of ['visits', 'bedadmissions']) {
    const docs = await db.collection(name).find({ doctor: { $ne: null, $exists: true } }, { projection: { doctor: 1, department: 1 } }).toArray();
    docs.forEach((d) => {
      const id = String(d.doctor);
      if (have.has(id)) return;
      const entry = missing.get(id) || { id, department: '' };
      entry.department = entry.department || d.department || '';
      missing.set(id, entry);
    });
  }

  const ready = [];
  const unmatched = [];
  for (const entry of missing.values()) {
    const match = CONFIRMED.find((c) => entry.id.endsWith(c.idEnd));
    if (!match) { unmatched.push(entry); continue; }
    const message = await db.collection('notifications')
      .find({ type: 'Staff', recipientName: new RegExp(`^Dr\\.? *${match.name} \\(Doctor\\)$`, 'i') })
      .sort({ createdAt: -1 }).limit(1).next();
    const phone = String(message?.recipientPhone || '').replace(/\D/g, '').slice(-10);
    // Left out when unknown, so the unique phone index is not filled with blanks.
    ready.push({ _id: new mongoose.Types.ObjectId(entry.id), name: match.name, department: entry.department, ...(phone && { phone }) });
  }
  return { ready, unmatched };
}

(async () => {
  await mongoose.connect(process.env.MONGO_URI);
  const db = mongoose.connection.db;
  console.log(`Database: ${db.databaseName}`);

  if (process.argv.includes('--undo')) {
    const result = await db.collection('doctors').deleteMany({ recoveredFromNotifications: true, qualification: { $exists: false } });
    console.log(`Removed ${result.deletedCount} restored doctor file(s) that had not been completed.`);
  } else {
    const { ready, unmatched } = await plan(db);
    ready.forEach((d) => console.log(`Restore: ${d.name}, ${d.department}${d.phone ? '' : ' (no phone on record)'}`));
    unmatched.forEach((d) => console.log(`Not matched yet: record ...${d.id.slice(-6)}, ${d.department}`));
    if (!process.argv.includes('--apply')) {
      console.log('Preview only. Run with --apply to create them.');
    } else if (ready.length) {
      await db.collection('doctors').insertMany(ready.map((d) => ({
        ...d,
        isDeleted: false,
        recoveredFromNotifications: true,
        createdAt: d._id.getTimestamp(),
        updatedAt: new Date()
      })));
      console.log(`Restored ${ready.length} doctor file(s). Complete their details from the Doctors page.`);
    }
  }
  await mongoose.disconnect();
})().catch(async (err) => {
  console.error(err.message);
  await mongoose.disconnect();
  process.exit(1);
});
