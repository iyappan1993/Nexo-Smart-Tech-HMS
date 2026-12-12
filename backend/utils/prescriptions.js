const Medicine = require('../models/Medicine');
const { isValidId } = require('./clinical');
const { createSale, SaleError } = require('./pharmacySale');

// Checks a prescription request and returns { item } ready to push, or { error }.
async function buildPrescription(body, byName) {
  const { medicineId, dosage } = body;
  const dose = String(body.dose || '').trim();
  const frequency = String(body.frequency || '').trim();
  const days = Number(body.days);
  const quantity = Number(body.quantity);
  const medicine = isValidId(medicineId) ? await Medicine.findById(medicineId) : null;
  if (!medicine) return { error: 'Please select a medicine' };
  if (!Number.isInteger(quantity) || quantity <= 0) return { error: 'Quantity must be a whole number greater than zero' };
  if (!dose || !frequency) return { error: 'Please enter the dose and frequency' };
  if (!Number.isInteger(days) || days < 1 || days > 365) return { error: 'Days must be a whole number from 1 to 365' };
  return {
    item: {
      medicine: medicine._id,
      name: `${medicine.name}${medicine.strength ? ` ${medicine.strength}` : ''}`,
      quantity,
      dose,
      frequency,
      days,
      dosage: dosage || '',
      byName
    }
  };
}

// Accepts { items: [...] } (several medicines saved together) or a single medicine body.
// Nothing is saved unless every medicine is valid, so the caller gets { items } or { error }.
async function buildPrescriptions(body, byName) {
  const list = Array.isArray(body.items) ? body.items : [body];
  if (list.length === 0) return { error: 'Add at least one medicine' };
  if (list.length > 30) return { error: 'You can send up to 30 medicines at a time' };
  const items = [];
  for (let i = 0; i < list.length; i++) {
    const { item, error } = await buildPrescription(list[i] || {}, byName);
    if (error) return { error: list.length > 1 ? `Medicine ${i + 1}: ${error}` : error };
    items.push(item);
  }
  return { items };
}

// Saves the medicines on a visit / emergency case and bills them straight away through Pharmacy (stock is
// reduced and the bill generated). If the sale fails, e.g. not enough stock, the medicines are taken off
// again so nothing is half-saved. Throws SaleError for problems the user can fix.
async function saveAndBill(doc, items, user, isER, confirmAllergy) {
  const before = doc.prescriptions.length;
  doc.prescriptions.push(...items);
  await doc.save();
  const added = doc.prescriptions.slice(before);
  try {
    return await createSale({
      patientId: doc.patient ? String(doc.patient) : undefined,
      customerName: doc.patient ? undefined : doc.patientName,
      items: added.map((p) => ({ medicineId: String(p.medicine), quantity: p.quantity, prescriptionId: String(p._id) })),
      confirmAllergy,
      prescription: { visitId: String(doc._id), type: isER ? 'ER' : doc.type, ids: added.map((p) => String(p._id)) }
    }, user);
  } catch (err) {
    doc.prescriptions.pull(...added.map((p) => p._id));
    await doc.save().catch(() => {});
    throw err;
  }
}

module.exports = { buildPrescription, buildPrescriptions, saveAndBill, SaleError };
