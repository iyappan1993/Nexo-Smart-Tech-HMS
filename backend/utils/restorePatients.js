// Restores patient files that were removed from the database while their visits, bills and notes remained
// (those records show "Unknown"). Name and phone come from the notification history; the original record
// ID is reused so everything links up again. Age, gender, address and vitals cannot be recovered.
//
//   node utils/restorePatients.js           preview only
//   node utils/restorePatients.js --apply   create the missing patient files
//   node utils/restorePatients.js --undo    remove restored files that nobody has completed since
require('dotenv').config();
const mongoose = require('mongoose');

const REFERENCES = [
  ['appointments', 'patientId'], ['invoices', 'patientId'], ['visits', 'patient'], ['bedadmissions', 'patient'],
  ['notifications', 'patientId'], ['patientnotes', 'patient'], ['patientdocuments', 'patient'],
  ['emergencycases', 'patient'], ['pharmacysales', 'patient'], ['dialysissessions', 'patient'], ['mchrecords', 'motherId']
];
const code = (n) => `SRH-P-${String(n).padStart(4, '0')}`;

async function findRecoverable(db) {
  const existing = await db.collection('patients').find({}, { projection: { patientId: 1 } }).toArray();
  const have = new Set(existing.map((p) => String(p._id)));
  const missing = new Set();
  for (const [name, field] of REFERENCES) {
    const docs = await db.collection(name).find({ [field]: { $ne: null, $exists: true } }, { projection: { [field]: 1 } }).toArray();
    docs.forEach((d) => { if (!have.has(String(d[field]))) missing.add(String(d[field])); });
  }

  const found = [];
  const unnamed = [];
  for (const id of [...missing].sort()) {
    const _id = new mongoose.Types.ObjectId(id);
    const notes = await db.collection('notifications').find({ patientId: _id }).sort({ createdAt: 1 }).toArray();
    const latest = (values) => values.filter(Boolean).pop() || '';
    const name = latest(notes.map((n) => n.recipientName));
    if (!name) { unnamed.push(id); continue; }
    found.push({
      _id,
      name,
      primaryPhone: latest(notes.map((n) => String(n.recipientPhone || '').replace(/\D/g, '').slice(-10))),
      originalCode: latest(notes.map((n) => (String(n.message).match(/SRH-P-\d+/) || [])[0]))
    });
  }

  // Keep the original patient ID where a message recorded it; otherwise use the lowest free number.
  const taken = new Set(existing.map((p) => p.patientId));
  found.forEach((p) => {
    if (p.originalCode && !taken.has(p.originalCode)) { p.patientId = p.originalCode; taken.add(p.originalCode); }
  });
  let next = 1;
  found.forEach((p) => {
    if (p.patientId) return;
    while (taken.has(code(next))) next += 1;
    p.patientId = code(next);
    taken.add(p.patientId);
  });
  return { found, unnamed };
}

(async () => {
  await mongoose.connect(process.env.MONGO_URI);
  const db = mongoose.connection.db;
  console.log(`Database: ${db.databaseName}`);

  if (process.argv.includes('--undo')) {
    const result = await db.collection('patients').deleteMany({ recoveredFromNotifications: true, age: { $exists: false } });
    console.log(`Removed ${result.deletedCount} restored patient file(s) that had not been completed.`);
  } else {
    const { found, unnamed } = await findRecoverable(db);
    found.forEach((p) => console.log(`${p.patientId}  ${p.name}${p.patientId === p.originalCode ? '' : '  (new patient ID)'}`));
    console.log(`${found.length} patient file(s) can be restored; ${unnamed.length} have no recorded name.`);
    if (!process.argv.includes('--apply')) {
      console.log('Preview only. Run with --apply to create them.');
    } else if (found.length) {
      // Inserted directly: the required age, gender, address and vitals are unknown and must not be made up.
      await db.collection('patients').insertMany(found.map(({ originalCode, ...p }) => ({
        ...p,
        isDeleted: false,
        recoveredFromNotifications: true,
        createdAt: p._id.getTimestamp(),
        updatedAt: new Date()
      })));
      console.log(`Restored ${found.length} patient file(s). Complete their details from the Patients page.`);
    }
  }
  await mongoose.disconnect();
})().catch(async (err) => {
  console.error(err.message);
  await mongoose.disconnect();
  process.exit(1);
});
