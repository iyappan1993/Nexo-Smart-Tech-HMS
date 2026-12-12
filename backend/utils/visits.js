const Visit = require('../models/Visit');
const BedAdmission = require('../models/BedAdmission');
const Doctor = require('../models/Doctor');
const { insertInvoice } = require('./clinical');

const DAY_MS = 24 * 60 * 60 * 1000;
const todayStr = () => new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD, server local time
const userName = (user) => (user && (user.name || user.username)) || '';

// Visit numbers are sequential per type (OPD-0001, IPD-0001). The unique index guards races, so retry on a clash.
async function createVisit(data) {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const last = await Visit.findOne({ type: data.type }).sort({ visitNo: -1 }).select('visitNo');
    const next = (last ? parseInt(String(last.visitNo).split('-')[1], 10) : 0) + 1;
    try {
      return await Visit.create({ ...data, visitNo: `${data.type}-${String(next).padStart(4, '0')}` });
    } catch (err) {
      if (!(err && err.code === 11000)) throw err;
    }
  }
  throw new Error('Could not generate a visit number');
}

async function nextToken(doctorId, date) {
  const last = await Visit.findOne({ type: 'OPD', doctor: doctorId, date }).sort({ tokenNo: -1 }).select('tokenNo');
  return (last?.tokenNo || 0) + 1;
}

// Builds an invoice from a visit's charges and links it back. No charges means nothing to bill.
async function invoiceVisit(visit) {
  // Charges that already have their own invoice (lab tests) are left out so they aren't billed twice.
  const items = visit.charges.filter((c) => !c.invoice).map((c) => ({ description: c.description, amount: c.amount }));
  if (items.length === 0) return null;
  const subtotal = items.reduce((sum, i) => sum + i.amount, 0);
  const invoice = await insertInvoice({
    patientId: visit.patient,
    visitId: visit._id,
    items,
    subtotal,
    total: subtotal,
    status: 'Unpaid'
  });
  visit.invoice = invoice._id;
  return invoice;
}

// Called whenever a bed admission opens. `opdVisitId` links the stay to the OPD visit it came from.
async function createIpdVisit(admission, { opdVisitId, user } = {}) {
  const doctor = admission.doctor ? await Doctor.findById(admission.doctor).select('department') : null;
  const opd = opdVisitId ? await Visit.findOne({ _id: opdVisitId, type: 'OPD', patient: admission.patient }) : null;
  return createVisit({
    type: 'IPD',
    patient: admission.patient,
    doctor: admission.doctor || null,
    department: doctor?.department || '',
    date: todayStr(),
    status: 'Admitted',
    complaint: admission.reason || opd?.complaint || '',
    diagnosis: opd?.diagnosis || '',
    vitals: opd?.vitals,
    opdVisit: opd?._id || null,
    admission: admission._id,
    admissions: [admission._id],
    startedAt: admission.admittedAt,
    createdByName: userName(user)
  });
}

// A transfer opens a new stay: keep the visit pointing at the current bed and remember the old one for billing.
async function relinkAdmission(oldAdmissionId, newAdmissionId) {
  await Visit.updateOne(
    { admission: oldAdmissionId },
    { $set: { admission: newAdmissionId }, $addToSet: { admissions: newAdmissionId } }
  );
}

// One line per bed stay, counting a started day as a full day. A stay still running is counted up to now.
async function bedChargesFor(visit) {
  const stays = await BedAdmission.find({ _id: { $in: visit.admissions } })
    .populate('bed', 'bedNumber ward dailyCharge')
    .sort({ admittedAt: 1 });
  const bedCharges = [];
  for (const stay of stays) {
    const days = Math.max(1, Math.ceil(((stay.endedAt || new Date()) - stay.admittedAt) / DAY_MS));
    const rate = stay.bed?.dailyCharge || 0;
    if (rate > 0) {
      bedCharges.push({
        description: `Bed ${stay.bed.bedNumber} (${stay.bed.ward}) - ${days} day${days > 1 ? 's' : ''} x ${rate}`,
        amount: days * rate,
        byName: 'System'
      });
    }
  }
  return bedCharges;
}

// Called when a bed admission is discharged: bills every bed stay plus extra charges and closes the visit.
async function finalizeIpdVisit(admissionId, { condition, summary, followUp } = {}) {
  const visit = await Visit.findOne({ admission: admissionId, type: 'IPD' });
  if (!visit) return null;

  const bedCharges = await bedChargesFor(visit);
  visit.charges = [...bedCharges, ...visit.charges.filter((c) => c.byName !== 'System')];
  visit.status = 'Discharged';
  visit.endedAt = new Date();
  visit.discharge = { condition: condition || '', summary: summary || '', followUp: followUp || '' };
  await visit.validate(); // before the invoice exists, so a bad record can't leave an orphan bill
  await invoiceVisit(visit);
  await visit.save();
  return visit;
}

// One-off: beds occupied before visits existed get an IPD visit so they show up in the IPD list.
async function backfillIpdVisits() {
  const active = await BedAdmission.find({ status: 'Admitted' });
  for (const admission of active) {
    if (await Visit.exists({ admissions: admission._id })) continue;
    await createIpdVisit(admission, { user: { name: admission.admittedByName } });
  }
}

module.exports = {
  todayStr,
  userName,
  createVisit,
  nextToken,
  invoiceVisit,
  bedChargesFor,
  createIpdVisit,
  relinkAdmission,
  finalizeIpdVisit,
  backfillIpdVisits
};
