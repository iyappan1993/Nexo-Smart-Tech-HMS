const Medicine = require('../models/Medicine');
const PharmacySale = require('../models/PharmacySale');
const Patient = require('../models/Patient');
const Visit = require('../models/Visit');
const EmergencyCase = require('../models/EmergencyCase');
const { isValidId, createNumbered, createInvoice } = require('./clinical');
const { todayStr, userName } = require('./visits');

const OPEN_STATUSES = ['Registered', 'In Consultation', 'Admitted'];
const OPEN_CASE_STATUSES = ['Waiting', 'In Treatment'];

// A problem the user can fix (not enough stock, wrong patient, ...). `status` is the HTTP status to answer with.
class SaleError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Takes stock, records the sale and bills it (visit/case bill, invoice or cash). Used by the Pharmacy counter
// and by "save medicines" on a visit or emergency case. Returns { sale, warning }; throws SaleError for
// problems the user can fix. Stock is put back if anything fails after it was taken.
async function createSale(body, user) {
  const reserved = []; // stock already taken, restored if anything later fails
  const restore = async () => {
    const taken = reserved.splice(0); // emptied so a second call can never restore twice
    await Promise.all(taken.map((r) => Medicine.updateOne({ _id: r.id }, { $inc: { stock: r.quantity } })));
  };

  try {
    const { patientId, customerName, visitId, notes } = body;
    const rawItems = Array.isArray(body.items) ? body.items : [];
    if (rawItems.length === 0) throw new SaleError(400, 'Add at least one medicine');

    // Merge duplicate rows so each medicine is reserved once.
    const wanted = new Map();
    for (const item of rawItems) {
      const quantity = Number(item.quantity);
      if (!isValidId(item.medicineId)) throw new SaleError(400, 'Please select a medicine for every row');
      if (!Number.isInteger(quantity) || quantity <= 0) throw new SaleError(400, 'Quantity must be a whole number greater than zero');
      wanted.set(String(item.medicineId), (wanted.get(String(item.medicineId)) || 0) + quantity);
    }

    let patient = null;
    let visit = null;
    if (visitId) {
      if (!isValidId(visitId)) throw new SaleError(400, 'Invalid visit');
      visit = await Visit.findById(visitId);
      if (!visit) throw new SaleError(404, 'Visit not found');
      if (!OPEN_STATUSES.includes(visit.status)) throw new SaleError(400, `Visit ${visit.visitNo} is already ${visit.status.toLowerCase()}`);
      patient = await Patient.findById(visit.patient);
    } else if (patientId) {
      if (!isValidId(patientId)) throw new SaleError(400, 'Invalid patient');
      patient = await Patient.findById(patientId);
      if (!patient) throw new SaleError(404, 'Patient not found');
    } else if (!String(customerName || '').trim()) {
      throw new SaleError(400, 'Select a patient or enter the customer name');
    }

    // Checked before any stock is taken, so one prescription can't be dispensed twice.
    const prescriptionVisitId = body.prescription?.visitId;
    let paidNow = false;
    let erCase = null; // open emergency case whose bill takes this sale
    const isER = body.prescription?.type === 'ER';
    const Source = isER ? EmergencyCase : Visit;
    const prescriptionIds = (Array.isArray(body.prescription?.ids) ? body.prescription.ids : []).filter(isValidId).map(String);
    if (prescriptionIds.length) {
      const source = isValidId(prescriptionVisitId) ? await Source.findById(prescriptionVisitId) : null;
      // An unregistered emergency patient is sold to by name, so both sides have no patient.
      if (!source || String(source.patient || '') !== String(patient?._id || '') || (!patient && !isER)) {
        throw new SaleError(400, 'This prescription does not belong to the selected patient');
      }
      if (prescriptionIds.some((id) => !source.prescriptions.id(id) || source.prescriptions.id(id).sale)) {
        throw new SaleError(400, 'This prescription has already been dispensed or removed');
      }
      paidNow = !isER && source.type === 'OPD';
      visit = !isER && source.type === 'IPD' && OPEN_STATUSES.includes(source.status) ? source : null;
      erCase = isER && OPEN_CASE_STATUSES.includes(source.status) ? source : null;
    }

    const today = todayStr();
    const items = [];
    for (const [medicineId, quantity] of wanted) {
      const medicine = await Medicine.findOneAndUpdate(
        {
          _id: medicineId,
          isDeleted: { $ne: true },
          stock: { $gte: quantity },
          $or: [{ expiryDate: '' }, { expiryDate: { $gte: today } }]
        },
        { $inc: { stock: -quantity } },
        { new: true }
      );
      if (!medicine) {
        await restore();
        const existing = await Medicine.findById(medicineId);
        const label = existing ? `${existing.name}${existing.strength ? ` ${existing.strength}` : ''}` : 'This medicine';
        const reason = existing && existing.expiryDate && existing.expiryDate < today ? 'has expired' : `has less than ${quantity} in stock`;
        throw new SaleError(400, `${label} ${reason}`);
      }
      reserved.push({ id: medicine._id, quantity });
      items.push({
        medicine: medicine._id,
        name: `${medicine.name}${medicine.strength ? ` ${medicine.strength}` : ''}`,
        quantity,
        price: medicine.price,
        amount: medicine.price * quantity
      });
    }
    const total = items.reduce((sum, i) => sum + i.amount, 0);

    const billing = visit ? 'Visit' : erCase ? 'Emergency' : patient ? 'Invoice' : 'Cash';
    const sale = await createNumbered(PharmacySale, 'saleNo', 'PH', {
      patient: patient?._id || null,
      customerName: patient ? '' : String(customerName).trim(),
      visit: visit?._id || null,
      items,
      total,
      billing,
      notes: notes || '',
      dispensedByName: userName(user)
    });

    if (prescriptionIds.length) {
      await Source.updateOne(
        { _id: prescriptionVisitId },
        { $set: { 'prescriptions.$[item].sale': sale._id } },
        { arrayFilters: [{ 'item._id': { $in: prescriptionIds } }] }
      ).catch((err) => console.error('[Pharmacy] could not mark prescription:', err.message));
    }

    // Billing failures after stock is taken are surfaced, but the dispensing itself stands.
    let warning;
    try {
      const bill = visit || erCase;
      if (bill) {
        bill.charges.push({ description: `Pharmacy ${sale.saleNo} - ${items.length} item${items.length > 1 ? 's' : ''}`, amount: total, byName: userName(user) });
        await bill.save();
      } else if (patient) {
        const invoice = await createInvoice({
          patientId: patient._id,
          visitId: prescriptionIds.length ? prescriptionVisitId : null,
          items: items.map((i) => ({ description: `${i.name} x ${i.quantity}`, amount: i.amount }))
        });
        if (invoice) {
          if (paidNow) {
            invoice.status = 'Paid';
            invoice.paidAt = new Date();
            await invoice.save();
          }
          sale.invoice = invoice._id;
          await sale.save();
        }
      }
    } catch (err) {
      console.error('[Pharmacy] billing failed:', err.message);
      warning = 'Medicines dispensed, but the bill could not be generated. Please add the charge manually.';
    }

    return { sale, warning };
  } catch (err) {
    await restore().catch(() => {});
    throw err;
  }
}

module.exports = { createSale, SaleError, OPEN_STATUSES, OPEN_CASE_STATUSES };
