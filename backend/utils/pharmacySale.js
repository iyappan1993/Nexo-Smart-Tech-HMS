const Medicine = require('../models/Medicine');
const PharmacySale = require('../models/PharmacySale');
const Patient = require('../models/Patient');
const Visit = require('../models/Visit');
const EmergencyCase = require('../models/EmergencyCase');
const Invoice = require('../models/Invoice');
const { insuranceBlock, UNTOUCHED } = require('./billMoney');
const { isValidId, createNumbered, createInvoice } = require('./clinical');
const { todayStr, userName } = require('./visits');
const { findAllergyConflicts } = require('./allergies');

const OPEN_STATUSES = ['Registered', 'In Consultation', 'Admitted'];
const OPEN_CASE_STATUSES = ['Waiting', 'In Treatment'];
const PAYMENT_MODES = ['Cash', 'Card', 'UPI'];

// A problem the user can fix (not enough stock, wrong patient, ...). `status` is the HTTP status to answer with.
class SaleError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code; // lets the screen recognise problems it can ask the user to confirm
  }
}

const medicineChargeText = (saleNo, count) => `Pharmacy ${saleNo} - ${count} item${count > 1 ? 's' : ''}`;

// A visit / case bill line for dispensed medicines. Older lines have no `sale` link, only the text.
const isMedicineCharge = (charge) => Boolean(charge.sale) || /^Pharmacy PH-\d+ - /.test(charge.description);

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
      if (patientId && String(visit.patient) !== String(patientId)) throw new SaleError(400, `Visit ${visit.visitNo} belongs to another patient`);
    } else if (patientId) {
      if (!isValidId(patientId)) throw new SaleError(400, 'Invalid patient');
      patient = await Patient.findById(patientId);
      if (!patient) throw new SaleError(404, 'Patient not found');
    } else if (!String(customerName || '').trim()) {
      throw new SaleError(400, 'Select a patient or enter the customer name');
    }

    // Checked before any stock is taken, so one prescription can't be dispensed twice.
    const prescriptionVisitId = body.prescription?.visitId;
    let erCase = null; // open emergency case whose bill takes this sale
    const isER = body.prescription?.type === 'ER';
    const Source = isER ? EmergencyCase : Visit;
    const prescriptionIds = (Array.isArray(body.prescription?.ids) ? body.prescription.ids : []).filter(isValidId).map(String);
    let given = []; // which row of this sale fills each prescription line
    if (prescriptionIds.length) {
      const source = isValidId(prescriptionVisitId) ? await Source.findById(prescriptionVisitId) : null;
      // An unregistered emergency patient is sold to by name, so both sides have no patient.
      if (!source || String(source.patient || '') !== String(patient?._id || '') || (!patient && !isER)) {
        throw new SaleError(400, 'This prescription does not belong to the selected patient');
      }
      if (prescriptionIds.some((id) => !source.prescriptions.id(id) || source.prescriptions.id(id).sale)) {
        throw new SaleError(400, 'This prescription has already been dispensed or removed');
      }
      if (source.status === 'Cancelled') throw new SaleError(400, 'This visit was cancelled, so its prescription cannot be dispensed');
      given = prescriptionIds.map((id) => {
        const line = source.prescriptions.id(id);
        const named = rawItems.find((i) => String(i.prescriptionId) === id);
        const row = named || rawItems.find((i) => !i.prescriptionId && String(i.medicineId) === String(line.medicine));
        if (!row) throw new SaleError(400, `No medicine was entered for ${line.name}`);
        return { id, medicineId: String(row.medicineId), quantity: named ? Number(row.quantity) : Math.min(line.quantity, Number(row.quantity)) };
      });
      visit = !isER && source.type === 'IPD' && OPEN_STATUSES.includes(source.status) ? source : null;
      erCase = isER && OPEN_CASE_STATUSES.includes(source.status) ? source : null;
    }

    // Checked before any stock is taken. The user can confirm and go ahead; that is noted on the sale.
    const conflicts = findAllergyConflicts(patient?.allergies, await Medicine.find({ _id: { $in: [...wanted.keys()] } }));
    if (conflicts.length && body.confirmAllergy !== true) {
      const list = conflicts.map((c) => `${c.medicine} (allergy: ${c.allergy})`).join(', ');
      throw new SaleError(409, `${patient.name} has a recorded allergy that matches ${list}.`, 'ALLERGY');
    }
    const allergyNote = conflicts.length ? `Allergy warning (${conflicts.map((c) => c.allergy).join(', ')}) confirmed by ${userName(user)}` : '';

    const walkIn = !visit && !erCase && !patient;
    const paymentMode = walkIn ? body.paymentMode || 'Cash' : undefined;
    if (walkIn && !PAYMENT_MODES.includes(paymentMode)) throw new SaleError(400, 'Select the payment type: Cash, Card or UPI');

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
      paymentMode,
      notes: [notes, allergyNote].filter(Boolean).join(' · '),
      dispensedByName: userName(user)
    });

    for (const line of given) {
      await Source.updateOne(
        { _id: prescriptionVisitId, 'prescriptions._id': line.id },
        {
          $set: {
            'prescriptions.$.sale': sale._id,
            'prescriptions.$.dispensedMedicine': line.medicineId,
            'prescriptions.$.dispensedName': items.find((i) => String(i.medicine) === line.medicineId)?.name,
            'prescriptions.$.dispensedQuantity': line.quantity
          }
        }
      ).catch((err) => console.error('[Pharmacy] could not mark prescription:', err.message));
    }

    // Billing failures after stock is taken are surfaced, but the dispensing itself stands.
    let warning;
    try {
      const bill = visit || erCase;
      if (bill) {
        bill.charges.push({ description: medicineChargeText(sale.saleNo, items.length), amount: total, sale: sale._id, byName: userName(user) });
        await bill.save();
      } else if (patient) {
        const invoice = await createInvoice({
          patientId: patient._id,
          visitId: prescriptionIds.length ? prescriptionVisitId : null,
          items: items.map((i) => ({ description: `${i.name} x ${i.quantity}`, amount: i.amount, quantity: i.quantity }))
        });
        // Left Unpaid: the money is recorded when it is collected in Billing.
        if (invoice) {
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

// Takes one medicine of a sale back: the bill that carried it is reduced and the stock restored. A bill that has
// been paid, or closed into a final bill, is left alone because there is no refund step. Throws SaleError.
async function returnSaleLine(saleId, medicineId, user) {
  const sale = isValidId(saleId) ? await PharmacySale.findById(saleId) : null;
  const line = sale?.items.find((i) => String(i.medicine) === String(medicineId));
  if (!line) throw new SaleError(404, 'Medicine not found on this sale');
  const alreadyReturned = new SaleError(400, 'This medicine has already been returned');
  if (line.returned) throw alreadyReturned;
  if (sale.billing === 'Cash') throw new SaleError(400, 'This was paid at the counter, so it cannot be returned here');

  const paid = (invoice) => new SaleError(400, `${invoice.invoiceNo} is already paid, so this medicine cannot be returned here`);
  const insured = (invoice) => new SaleError(400, `${insuranceBlock(invoice)}, so this medicine cannot be returned here`);
  const closed = new SaleError(400, 'This visit or case is closed and its bill has been made, so the medicine cannot be returned here');
  let Source = null;
  let record = null;
  let openStatuses = [];
  if (sale.billing === 'Invoice') {
    const invoice = sale.invoice ? await Invoice.findById(sale.invoice) : null;
    if (invoice?.status === 'Paid') throw paid(invoice);
    if (insuranceBlock(invoice)) throw insured(invoice);
  } else {
    Source = sale.billing === 'Visit' ? Visit : EmergencyCase;
    openStatuses = sale.billing === 'Visit' ? OPEN_STATUSES : OPEN_CASE_STATUSES;
    record = sale.billing === 'Visit'
      ? await Visit.findById(sale.visit)
      : await EmergencyCase.findOne({ $or: [{ 'prescriptions.sale': sale._id }, { 'charges.sale': sale._id }, { 'charges.description': new RegExp(`^Pharmacy ${sale.saleNo} - `) }] });
    if (!record || !openStatuses.includes(record.status)) throw closed;
  }

  // Claimed first, so two people pressing Return cannot restore the stock twice.
  const claim = await PharmacySale.updateOne(
    { _id: sale._id, items: { $elemMatch: { medicine: line.medicine, returned: { $in: [0, null] } } } },
    {
      $set: { 'items.$.returned': line.quantity },
      $inc: { total: -line.amount },
      $push: { returns: { medicine: line.medicine, name: line.name, quantity: line.quantity, amount: line.amount, byName: userName(user), at: new Date() } }
    }
  );
  if (!claim.modifiedCount) throw alreadyReturned;

  try {
    const left = (await PharmacySale.findById(sale._id)).items.filter((i) => !i.returned).length;
    if (sale.billing === 'Invoice' && sale.invoice) {
      // Retried if another return changed the invoice in between.
      let done = false;
      for (let attempt = 0; attempt < 5 && !done; attempt += 1) {
        const invoice = await Invoice.findById(sale.invoice);
        if (!invoice) break;
        if (invoice.status === 'Paid') throw paid(invoice);
        if (insuranceBlock(invoice)) throw insured(invoice);
        let change = { status: 'Cancelled' };
        if (left) {
          const at = invoice.items.findIndex((i) => i.description === `${line.name} x ${line.quantity}` && i.amount === line.amount);
          if (at < 0) break;
          const subtotal = invoice.subtotal - line.amount;
          const gross = subtotal + (invoice.tax || 0);
          const discount = Math.min(invoice.discount || 0, gross); // a discount never exceeds what is left
          change = { items: invoice.items.filter((_, i) => i !== at), subtotal, discount, total: gross - discount };
        }
        const result = await Invoice.updateOne({ _id: invoice._id, status: { $ne: 'Paid' }, total: invoice.total, ...UNTOUCHED }, change);
        done = result.matchedCount > 0;
      }
      if (!done) throw new SaleError(409, 'The bill changed while returning the medicine. Please try again.');
    }

    const charge = record?.charges.find((c) => String(c.sale || '') === String(sale._id) || c.description.startsWith(`Pharmacy ${sale.saleNo} - `));
    if (charge) {
      const result = await Source.updateOne(
        { _id: record._id, status: { $in: openStatuses }, 'charges._id': charge._id },
        left
          ? { $inc: { 'charges.$.amount': -line.amount }, $set: { 'charges.$.description': medicineChargeText(sale.saleNo, left) } }
          : { $pull: { charges: { _id: charge._id } } }
      );
      if (!result.matchedCount) throw closed;
    }
  } catch (err) {
    await PharmacySale.updateOne(
      { _id: sale._id, 'items.medicine': line.medicine },
      { $set: { 'items.$.returned': 0 }, $inc: { total: line.amount }, $pull: { returns: { medicine: line.medicine } } }
    );
    throw err;
  }

  await Medicine.updateOne({ _id: line.medicine }, { $inc: { stock: line.quantity } });
  // Matched on what was handed over; older records only have what was ordered.
  const handedOver = [{ 'item.dispensedMedicine': line.medicine }, { 'item.dispensedMedicine': null, 'item.medicine': line.medicine }];
  for (const Model of [Visit, EmergencyCase]) {
    for (const match of handedOver) {
      await Model.updateMany(
        { 'prescriptions.sale': sale._id },
        { $set: { 'prescriptions.$[item].returnedAt': new Date(), 'prescriptions.$[item].returnedByName': userName(user) } },
        { arrayFilters: [{ 'item.sale': sale._id, ...match }] }
      );
    }
  }
  return { name: line.name, quantity: line.quantity };
}

module.exports = { createSale, returnSaleLine, isMedicineCharge, SaleError, OPEN_STATUSES, OPEN_CASE_STATUSES };
