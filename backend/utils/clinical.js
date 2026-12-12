const Invoice = require('../models/Invoice');

const VITAL_FIELDS = ['bp', 'pulse', 'temperature', 'spo2', 'respRate', 'weight', 'height'];

// Empty inputs are dropped so they don't fail the numeric range checks.
function cleanVitals(input) {
  const out = {};
  VITAL_FIELDS.forEach((f) => {
    const v = input?.[f];
    if (v === undefined || v === null || v === '') return;
    out[f] = f === 'bp' ? String(v).trim() : Number(v);
  });
  return out;
}

const isValidId = (id) => /^[a-f\d]{24}$/i.test(String(id));
const escapeRegex = (s) => String(s).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// A short random pause, so requests that clashed on a number don't all retry at the same instant.
const pause = (attempt) => new Promise((resolve) => setTimeout(resolve, Math.random() * 15 * (attempt + 1)));

// Sequential reference numbers (EMR-0001, DLY-0001 ...). The unique index guards races, so retry on a clash.
async function createNumbered(Model, field, prefix, data) {
  for (let attempt = 0; attempt < 25; attempt += 1) {
    const last = await Model.findOne({ [field]: new RegExp(`^${prefix}-`) }).sort({ [field]: -1 }).select(field);
    const next = (last ? parseInt(String(last[field]).split('-')[1], 10) : 0) + 1;
    try {
      return await Model.create({ ...data, [field]: `${prefix}-${String(next).padStart(4, '0')}` });
    } catch (err) {
      if (!(err && err.code === 11000)) throw err;
      await pause(attempt);
    }
  }
  throw new Error('Could not generate a reference number');
}

// Saves an invoice under the next number, trying again if another one took it first.
async function insertInvoice(data) {
  for (let attempt = 0; attempt < 25; attempt += 1) {
    // Steps further ahead if the count alone keeps landing on a number that exists.
    const next = (await Invoice.countDocuments()) + 1 + Math.floor(attempt / 5);
    try {
      return await Invoice.create({ ...data, invoiceNo: `SRH-INV-${String(next).padStart(4, '0')}` });
    } catch (err) {
      if (!(err && err.code === 11000)) throw err;
      await pause(attempt);
    }
  }
  throw new Error('Could not generate an invoice number');
}

// Creates an Unpaid invoice (same numbering as the Billing module). Returns null when there is nothing to bill.
async function createInvoice({ patientId, items, visitId = null }) {
  const clean = items
    .filter((i) => Number(i.amount) > 0)
    .map((i) => ({ description: i.description, amount: Number(i.amount), ...(i.quantity ? { quantity: i.quantity } : {}) }));
  if (!patientId || clean.length === 0) return null;
  const subtotal = clean.reduce((sum, i) => sum + i.amount, 0);
  return insertInvoice({
    patientId,
    visitId,
    items: clean,
    subtotal,
    total: subtotal,
    status: 'Unpaid'
  });
}

module.exports = { cleanVitals, isValidId, escapeRegex, createNumbered, createInvoice, insertInvoice };
