const express = require('express');
const EmergencyCase = require('../models/EmergencyCase');
const Patient = require('../models/Patient');
const Doctor = require('../models/Doctor');
const LabTest = require('../models/LabTest');
const Invoice = require('../models/Invoice');
const { insuranceBlock, UNTOUCHED } = require('../utils/billMoney');
const { buildPrescriptions, saveAndBill, SaleError } = require('../utils/prescriptions');
const { isMedicineCharge } = require('../utils/pharmacySale');
const { auth, requireRole } = require('../middleware/auth');
const { mongooseErrorResponse } = require('../utils/mongooseError');
const { DEFAULT_PAGE_SIZE } = require('../config/pagination');
const { cleanVitals, isValidId, escapeRegex, createNumbered, createInvoice } = require('../utils/clinical');
const { oneAtATime } = require('../utils/oneAtATime');
const { todayStr, userName } = require('../utils/visits');

const router = express.Router();
router.use(auth);
router.post('/:id/:action', oneAtATime());
router.delete('/:id/:list/:itemId', oneAtATime());

const INTAKE = ['admin', 'receptionist', 'doctor', 'nurse']; // register arrivals, triage, vitals
const CLINICAL = ['admin', 'doctor']; // treatment, disposition
const BILLERS = ['admin', 'receptionist', 'doctor'];
const OPEN_STATUSES = ['Waiting', 'In Treatment'];
const OUTCOMES = ['Admitted', 'Discharged', 'Referred', 'LAMA', 'Deceased'];
const TRIAGE_ORDER = { Critical: 0, Emergent: 1, Urgent: 2, 'Semi-Urgent': 3, 'Non-Urgent': 4 };

const sendError = (err, res, next) => {
  const handled = mongooseErrorResponse(err);
  if (handled) return res.status(handled.status).json({ message: handled.message });
  return next(err);
};

const caseView = (c, full = false) => {
  const base = {
    id: c.id,
    caseNo: c.caseNo,
    patientId: c.patient?._id || c.patient || null,
    patientCode: c.patient?.patientId || '',
    patientName: c.patient?.name || c.patientName || 'Unknown',
    age: c.patient?.age ?? c.age ?? null,
    gender: c.patient?.gender || c.gender || '',
    phone: c.patient?.primaryPhone || c.phone || '',
    registered: !!c.patient,
    triage: c.triage,
    arrivalMode: c.arrivalMode,
    complaint: c.complaint,
    doctorId: c.doctor?._id || c.doctor || null,
    doctorName: c.doctor?.name || '',
    status: c.status,
    arrivedAt: c.arrivedAt,
    closedAt: c.closedAt || null,
    invoiceId: c.invoice?._id || c.invoice || null
  };
  if (!full) return base;
  return {
    ...base,
    broughtBy: c.broughtBy,
    vitals: c.vitals || {},
    diagnosis: c.diagnosis,
    treatment: c.treatment,
    disposition: c.disposition,
    notes: c.notes,
    charges: c.charges,
    prescriptions: c.prescriptions,
    treatmentStartedAt: c.treatmentStartedAt || null,
    invoiceNo: c.invoice?.invoiceNo || '',
    invoiceStatus: c.invoice?.status || '',
    createdByName: c.createdByName
  };
};

const populateCase = (q) => q.populate('patient', 'name patientId age gender primaryPhone').populate('doctor', 'name');

async function openCase(req, res) {
  if (!isValidId(req.params.id)) {
    res.status(404).json({ message: 'Emergency case not found' });
    return null;
  }
  const c = await EmergencyCase.findById(req.params.id);
  if (!c) {
    res.status(404).json({ message: 'Emergency case not found' });
    return null;
  }
  if (!OPEN_STATUSES.includes(c.status)) {
    res.status(400).json({ message: `This case is already closed (${c.status})` });
    return null;
  }
  return c;
}

// GET /api/emergency?status=open|<status>&triage=&search=&page=&limit=
router.get('/', async (req, res) => {
  const { status, triage, search } = req.query;
  const query = {};
  if (status === 'open') query.status = { $in: OPEN_STATUSES };
  else if (status === 'closed') query.status = { $nin: OPEN_STATUSES };
  else if (status) query.status = status;
  if (triage) query.triage = triage;
  if (search) {
    const regex = new RegExp(escapeRegex(search), 'i');
    const patients = await Patient.find({ $or: [{ name: regex }, { patientId: regex }, { primaryPhone: regex }] }).select('_id');
    query.$or = [{ patient: { $in: patients.map((p) => p._id) } }, { patientName: regex }, { caseNo: regex }, { phone: regex }];
  }

  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || DEFAULT_PAGE_SIZE));
  const total = await EmergencyCase.countDocuments(query);
  let list;
  if (status === 'open') {
    // The live board: sickest first, then longest waiting. Sorted in memory because the open set is small.
    const all = await populateCase(EmergencyCase.find(query));
    all.sort((a, b) => TRIAGE_ORDER[a.triage] - TRIAGE_ORDER[b.triage] || a.arrivedAt - b.arrivedAt);
    list = all.slice((page - 1) * limit, page * limit);
  } else {
    list = await populateCase(EmergencyCase.find(query).sort({ arrivedAt: -1 }).skip((page - 1) * limit).limit(limit));
  }
  res.json({ data: list.map((c) => caseView(c)), total, page, pages: Math.max(1, Math.ceil(total / limit)) });
});

router.get('/summary', async (req, res) => {
  const start = new Date(`${todayStr()}T00:00:00`);
  const [open, critical, today, admittedToday] = await Promise.all([
    EmergencyCase.countDocuments({ status: { $in: OPEN_STATUSES } }),
    EmergencyCase.countDocuments({ status: { $in: OPEN_STATUSES }, triage: 'Critical' }),
    EmergencyCase.countDocuments({ arrivedAt: { $gte: start } }),
    EmergencyCase.countDocuments({ status: 'Admitted', closedAt: { $gte: start } })
  ]);
  res.json({ open, critical, today, admittedToday });
});

router.get('/:id', async (req, res) => {
  if (!isValidId(req.params.id)) return res.status(404).json({ message: 'Emergency case not found' });
  const c = await populateCase(EmergencyCase.findById(req.params.id)).populate('invoice', 'invoiceNo status').populate('charges.invoice', 'invoiceNo status');
  if (!c) return res.status(404).json({ message: 'Emergency case not found' });
  res.json(caseView(c, true));
});

// POST /api/emergency - register an arrival. A registered patient may be linked now or later.
router.post('/', requireRole(...INTAKE), async (req, res, next) => {
  try {
    const { patientId, doctorId, triage, arrivalMode, broughtBy, complaint } = req.body;
    const data = { triage, arrivalMode, broughtBy, complaint, createdByName: userName(req.user), vitals: cleanVitals(req.body.vitals) };

    if (patientId) {
      if (!isValidId(patientId)) return res.status(400).json({ message: 'Invalid patient' });
      const patient = await Patient.findById(patientId);
      if (!patient) return res.status(404).json({ message: 'Patient not found' });
      data.patient = patient._id;
    } else {
      if (!String(req.body.patientName || '').trim()) return res.status(400).json({ message: 'Enter the patient name (or "Unknown") or select a registered patient' });
      Object.assign(data, { patientName: req.body.patientName, gender: req.body.gender || '', phone: req.body.phone || '' });
      if (req.body.age !== undefined && req.body.age !== '') data.age = Number(req.body.age);
    }
    if (doctorId) {
      if (!isValidId(doctorId) || !(await Doctor.findById(doctorId))) return res.status(404).json({ message: 'Doctor not found' });
      data.doctor = doctorId;
    }

    const created = await createNumbered(EmergencyCase, 'caseNo', 'EMR', data);
    res.status(201).json(caseView(await populateCase(EmergencyCase.findById(created._id))));
  } catch (err) {
    sendError(err, res, next);
  }
});

// PUT /api/emergency/:id - triage, vitals, assigned doctor, link a registered patient (nurse: triage/vitals only)
router.put('/:id', requireRole(...INTAKE), async (req, res, next) => {
  try {
    const c = await openCase(req, res);
    if (!c) return;
    const isNurse = req.user.role === 'nurse';

    if (req.body.triage !== undefined) c.triage = req.body.triage;
    if (req.body.vitals !== undefined) c.vitals = cleanVitals(req.body.vitals);
    if (!isNurse) {
      if (req.body.complaint !== undefined) c.complaint = req.body.complaint;
      if (req.body.doctorId !== undefined) {
        if (req.body.doctorId && (!isValidId(req.body.doctorId) || !(await Doctor.findById(req.body.doctorId)))) {
          return res.status(404).json({ message: 'Doctor not found' });
        }
        c.doctor = req.body.doctorId || null;
      }
      if (req.body.patientId) {
        if (!isValidId(req.body.patientId) || !(await Patient.findById(req.body.patientId))) return res.status(404).json({ message: 'Patient not found' });
        c.patient = req.body.patientId;
      }
    }
    if (['admin', 'doctor'].includes(req.user.role)) {
      ['diagnosis', 'treatment'].forEach((f) => {
        if (req.body[f] !== undefined) c[f] = req.body[f];
      });
    }
    await c.save();
    res.json({ message: 'Saved' });
  } catch (err) {
    sendError(err, res, next);
  }
});

router.post('/:id/start', requireRole(...CLINICAL), async (req, res, next) => {
  try {
    const c = await openCase(req, res);
    if (!c) return;
    if (c.status !== 'Waiting') return res.status(400).json({ message: 'Treatment has already started' });
    c.status = 'In Treatment';
    c.treatmentStartedAt = new Date();
    if (!c.doctor && req.body.doctorId && isValidId(req.body.doctorId)) c.doctor = req.body.doctorId;
    await c.save();
    res.json({ message: 'Treatment started' });
  } catch (err) {
    sendError(err, res, next);
  }
});

router.post('/:id/notes', requireRole('admin', 'doctor', 'nurse'), async (req, res, next) => {
  try {
    const c = await openCase(req, res);
    if (!c) return;
    const kind = req.user.role === 'nurse' ? 'Nurse' : req.user.role === 'doctor' ? 'Doctor' : req.body.kind;
    if (!['Doctor', 'Nurse'].includes(kind)) return res.status(400).json({ message: 'kind must be Doctor or Nurse' });
    if (!String(req.body.text || '').trim()) return res.status(400).json({ message: 'Please enter a note' });
    c.notes.push({ kind, text: req.body.text, byName: userName(req.user) });
    await c.save();
    res.status(201).json({ message: 'Note added' });
  } catch (err) {
    sendError(err, res, next);
  }
});

router.post('/:id/charges', requireRole(...BILLERS), async (req, res, next) => {
  try {
    const c = await openCase(req, res);
    if (!c) return;
    const amount = Number(req.body.amount);
    if (!String(req.body.description || '').trim()) return res.status(400).json({ message: 'Please enter a description' });
    if (!Number.isFinite(amount) || amount <= 0) return res.status(400).json({ message: 'Amount must be greater than zero' });
    c.charges.push({ description: req.body.description, amount, byName: userName(req.user) });
    await c.save();
    res.status(201).json({ message: 'Charge added' });
  } catch (err) {
    sendError(err, res, next);
  }
});

// POST /api/emergency/:id/lab-tests { labTestId } - orders a test from the master. With a registered patient it is
// invoiced straight away; an unregistered case has no one to invoice yet, so it goes on the case bill at closing.
router.post('/:id/lab-tests', requireRole(...BILLERS), async (req, res, next) => {
  try {
    const c = await openCase(req, res);
    if (!c) return;
    const { labTestId } = req.body;
    const test = isValidId(labTestId) ? await LabTest.findById(labTestId) : null;
    if (!test) return res.status(400).json({ message: 'Please select a lab test' });
    c.charges.push({ description: `Lab Test - ${test.name}`, amount: test.price, labTest: test._id, byName: userName(req.user) });
    await c.validate();
    const charge = c.charges[c.charges.length - 1];
    const invoice = c.patient ? await createInvoice({ patientId: c.patient, items: [charge] }) : null;
    if (invoice) charge.invoice = invoice._id;
    await c.save();
    res.status(201).json({ message: invoice ? 'Lab test added and billed' : 'Lab test added - it will be billed when the case is closed' });
  } catch (err) {
    sendError(err, res, next);
  }
});

// POST /api/emergency/:id/prescriptions { items: [{ medicineId, dose, frequency, days, quantity, dosage? }] } (or one medicine directly) - sends medicines to Pharmacy
router.post('/:id/prescriptions', requireRole(...CLINICAL), async (req, res, next) => {
  try {
    const c = await openCase(req, res);
    if (!c) return;
    const { items, error } = await buildPrescriptions(req.body, userName(req.user));
    if (error) return res.status(400).json({ message: error });
    const { sale, warning } = await saveAndBill(c, items, req.user, true, req.body.confirmAllergy);
    res.status(201).json({ message: `${items.length > 1 ? `${items.length} medicines` : 'Medicine'} saved and billed in Pharmacy (${sale.saleNo})`, saleNo: sale.saleNo, ...(warning ? { warning } : {}) });
  } catch (err) {
    if (err instanceof SaleError) return res.status(err.status).json({ message: err.message, code: err.code });
    sendError(err, res, next);
  }
});

router.delete('/:id/prescriptions/:prescriptionId', requireRole(...CLINICAL), async (req, res, next) => {
  try {
    const c = await openCase(req, res);
    if (!c) return;
    const item = c.prescriptions.id(req.params.prescriptionId);
    if (!item) return res.status(404).json({ message: 'Medicine not found on this case' });
    if (item.sale) return res.status(400).json({ message: 'This medicine has already been dispensed' });
    item.deleteOne();
    await c.save();
    res.json({ message: 'Medicine removed' });
  } catch (err) {
    sendError(err, res, next);
  }
});

router.delete('/:id/charges/:chargeId', requireRole(...BILLERS), async (req, res, next) => {
  try {
    const c = await openCase(req, res);
    if (!c) return;
    const charge = c.charges.id(req.params.chargeId);
    if (!charge) return res.status(404).json({ message: 'Charge not found' });
    if (isMedicineCharge(charge)) return res.status(400).json({ message: 'Medicine charges cannot be removed. Use Return on the medicine instead' });
    if (charge.result) return res.status(400).json({ message: 'This test has a result recorded, so it cannot be removed' });
    const invoice = charge.invoice ? await Invoice.findById(charge.invoice) : null;
    if (invoice?.status === 'Paid') return res.status(400).json({ message: `${invoice.invoiceNo} is already paid, so this charge cannot be removed` });
    const block = insuranceBlock(invoice);
    if (block) return res.status(400).json({ message: `${block}, so this charge cannot be removed` });
    charge.deleteOne();
    await c.save();
    // Cancelled rather than deleted: invoice numbers come from the invoice count.
    if (invoice) await Invoice.updateOne({ _id: invoice._id, ...UNTOUCHED }, { status: 'Cancelled' });
    res.json({ message: 'Charge removed' });
  } catch (err) {
    sendError(err, res, next);
  }
});

// POST /api/emergency/:id/close { outcome, disposition? } - Admitted | Discharged | Referred | LAMA | Deceased
// Raises an invoice from the case charges. Admitting a patient to a bed is done from the Beds/IPD flow first.
router.post('/:id/close', requireRole(...CLINICAL), async (req, res, next) => {
  try {
    const c = await openCase(req, res);
    if (!c) return;
    const { outcome } = req.body;
    if (!OUTCOMES.includes(outcome)) return res.status(400).json({ message: 'Please select an outcome' });
    const unbilled = c.charges.filter((ch) => !ch.invoice); // lab tests invoiced earlier are not billed twice
    const billable = unbilled.some((ch) => ch.amount > 0);
    if (billable && !c.patient) {
      return res.status(400).json({ message: 'Link a registered patient to this case before closing so the bill can be generated' });
    }

    if (req.body.disposition !== undefined) c.disposition = req.body.disposition;
    c.status = outcome;
    c.closedAt = new Date();
    const invoice = await createInvoice({
      patientId: c.patient,
      items: unbilled.map((ch) => ({ description: ch.description, amount: ch.amount }))
    });
    if (invoice) c.invoice = invoice._id;
    await c.save();
    res.json({ message: `Case closed - ${outcome}`, invoiceId: c.invoice || null });
  } catch (err) {
    sendError(err, res, next);
  }
});

module.exports = router;
