const express = require('express');
const { DEFAULT_PAGE_SIZE } = require('../config/pagination');
const Patient = require('../models/Patient');
const PatientNote = require('../models/PatientNote');
const PatientDocument = require('../models/PatientDocument');
const Visit = require('../models/Visit');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { auth } = require('../middleware/auth');
const { mongooseErrorResponse } = require('../utils/mongooseError');
const { notifyPatientRegistration } = require('../utils/notify');
const { REGISTERED_BY_POPULATE, withLiveRegisteredBy } = require('../utils/registeredBy');

const { cleanAllergies } = require('../utils/allergies');
const { escapeRegex } = require('../utils/clinical');

const router = express.Router();

// age 0 (a baby under one year) is a real value
const isBlank = (value) => value === undefined || value === null || value === '';
router.use(auth);

// Mobile numbers are shared by families, so they are not unique. Only the exact
// same person (same name + mobile, and same DOB when both are given) is blocked.
async function isDuplicatePerson({ primaryPhone, name, dob }, excludeId) {
  const escaped = String(name).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const query = { primaryPhone, name: new RegExp(`^${escaped}$`, 'i') };
  if (excludeId) query._id = { $ne: excludeId };
  const matches = await Patient.find(query).select('dob');
  return matches.some((m) => !dob || !m.dob || new Date(m.dob).getTime() === new Date(dob).getTime());
}

// Next sequential SRH-P-NNNN, counting soft-deleted patients so IDs are never reused.
async function nextPatientId() {
  const last = await Patient.findOne({ patientId: /^SRH-P-\d+$/ })
    .setOptions({ includeDeleted: true })
    .sort({ patientId: -1 })
    .select('patientId');
  const n = last ? parseInt(last.patientId.slice(6), 10) : 0;
  return `SRH-P-${String(n + 1).padStart(4, '0')}`;
}

// GET /api/patients?search=&page=&limit=
router.get('/', async (req, res) => {
  const { search, gender, age, registeredDate } = req.query;
  let query = {};

  if (search) {
    const regex = new RegExp(escapeRegex(search), 'i');
    query.$or = [{ name: regex }, { primaryPhone: regex }, { secondaryPhone: regex }, { patientId: regex }];
  }
  if (gender) query.gender = gender;
  if (age) query.age = Number(age);
  if (registeredDate) {
    const start = new Date(`${registeredDate}T00:00:00.000Z`);
    const end = new Date(`${registeredDate}T23:59:59.999Z`);
    query.createdAt = { $gte: start, $lte: end };
  }

  if (!req.query.page && !req.query.limit) {
    const patients = await Patient.find(query).sort({ createdAt: -1 }).populate(REGISTERED_BY_POPULATE);
    return res.json(patients.map(withLiveRegisteredBy));
  }

  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.max(1, parseInt(req.query.limit, 10) || DEFAULT_PAGE_SIZE);

  const total = await Patient.countDocuments(query);
  const patients = await Patient.find(query)
    .sort({ createdAt: -1 })
    .skip((page - 1) * limit)
    .limit(limit)
    .populate(REGISTERED_BY_POPULATE);

  res.json({ data: patients.map(withLiveRegisteredBy), total, page, pages: Math.max(1, Math.ceil(total / limit)) });
});

router.get('/:id', async (req, res) => {
  const patient = await Patient.findById(req.params.id).populate(REGISTERED_BY_POPULATE);
  if (!patient) return res.status(404).json({ message: 'Patient not found' });
  res.json(withLiveRegisteredBy(patient));
});

// Vitals history: registration reading + visit (OPD) vitals + IPD progress-note vitals, oldest first
router.get('/:id/vitals', async (req, res, next) => {
  try {
    const patient = await Patient.findById(req.params.id);
    if (!patient) return res.status(404).json({ message: 'Patient not found' });
    const points = [];
    const add = (at, source, v) => {
      if (!v) return;
      const [sys, dia] = String(v.bp || '').split('/').map(Number);
      const point = {
        at, source,
        systolic: sys > 0 ? sys : null,
        diastolic: dia > 0 ? dia : null,
        pulse: v.pulse ?? null,
        spo2: v.spo2 ?? null,
        temperature: v.temperature ?? null,
        respRate: v.respRate ?? null
      };
      if (['systolic', 'pulse', 'spo2', 'temperature', 'respRate'].some((k) => point[k] != null)) points.push(point);
    };
    add(patient.createdAt, 'Registration', { bp: patient.bloodPressure, pulse: patient.heartRate, spo2: patient.spo2, temperature: patient.temperature, respRate: patient.respRate });
    const visits = await Visit.find({ patient: patient._id });
    visits.forEach((v) => {
      add(v.startedAt || v.createdAt, `${v.type} visit`, v.vitals);
      (v.progress || []).forEach((n) => add(n.at, `${v.type} ${n.kind} note`, n.vitals));
    });
    points.sort((a, b) => new Date(a.at) - new Date(b.at));
    res.json({ points, height: patient.height ?? null, weight: patient.weight ?? null });
  } catch (err) {
    next(err);
  }
});

// Patient notes (long-form clinical notes such as diabetes history)
router.get('/:id/notes', async (req, res) => {
  const notes = await PatientNote.find({ patient: req.params.id }).sort({ createdAt: -1 });
  res.json(notes);
});

router.post('/:id/notes', async (req, res, next) => {
  try {
    const patient = await Patient.findById(req.params.id);
    if (!patient) return res.status(404).json({ message: 'Patient not found' });
    const note = await PatientNote.create({
      patient: patient._id,
      title: req.body.title,
      content: req.body.content,
      createdBy: req.user.id,
      createdByName: req.user.name || req.user.username
    });
    res.status(201).json(note);
  } catch (err) {
    const handled = mongooseErrorResponse(err);
    if (handled) return res.status(handled.status).json({ message: handled.message });
    next(err);
  }
});

router.put('/:id/notes/:noteId', async (req, res, next) => {
  try {
    const note = await PatientNote.findOne({ _id: req.params.noteId, patient: req.params.id });
    if (!note) return res.status(404).json({ message: 'Note not found' });
    if (req.body.title !== undefined) note.title = req.body.title;
    note.content = req.body.content;
    await note.save();
    res.json(note);
  } catch (err) {
    const handled = mongooseErrorResponse(err);
    if (handled) return res.status(handled.status).json({ message: handled.message });
    next(err);
  }
});

router.delete('/:id/notes/:noteId', async (req, res) => {
  const note = await PatientNote.findOne({ _id: req.params.noteId, patient: req.params.id });
  if (!note) return res.status(404).json({ message: 'Note not found' });
  note.isDeleted = true;
  note.deletedAt = new Date();
  await note.save();
  res.json({ message: 'Note deleted' });
});

// Health Vault: patient documents (prescriptions, reports, scans) stored on disk and
// served only through this authenticated API.
const VAULT_DIR = path.join(__dirname, '..', 'uploads', 'health-vault');
const VAULT_TYPES = { 'application/pdf': '.pdf', 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };
const VAULT_MAX_BYTES = 10 * 1024 * 1024;

router.get('/:id/documents', async (req, res) => {
  const docs = await PatientDocument.find({ patient: req.params.id }).sort({ createdAt: -1 });
  res.json(docs);
});

router.post('/:id/documents', async (req, res, next) => {
  try {
    const patient = await Patient.findById(req.params.id);
    if (!patient) return res.status(404).json({ message: 'Patient not found' });

    const { title, category, fileName, mimeType, data } = req.body;
    if (!title || !String(title).trim()) return res.status(400).json({ message: 'Document title is required' });
    if (!fileName || !data) return res.status(400).json({ message: 'Please choose a file to upload' });
    const ext = VAULT_TYPES[mimeType];
    if (!ext) return res.status(400).json({ message: 'Only PDF, JPG, PNG or WEBP files are allowed' });

    const buffer = Buffer.from(String(data), 'base64');
    if (!buffer.length) return res.status(400).json({ message: 'The selected file is empty' });
    if (buffer.length > VAULT_MAX_BYTES) return res.status(400).json({ message: 'File size must be 10 MB or less' });

    const storedName = `${crypto.randomBytes(16).toString('hex')}${ext}`;
    await fs.promises.mkdir(VAULT_DIR, { recursive: true });
    await fs.promises.writeFile(path.join(VAULT_DIR, storedName), buffer);

    try {
      const doc = await PatientDocument.create({
        patient: patient._id,
        title,
        category,
        fileName: path.basename(String(fileName)).slice(0, 200),
        mimeType,
        size: buffer.length,
        storedName,
        uploadedBy: req.user.id,
        uploadedByName: req.user.name || req.user.username
      });
      res.status(201).json(doc);
    } catch (err) {
      await fs.promises.unlink(path.join(VAULT_DIR, storedName)).catch(() => {});
      throw err;
    }
  } catch (err) {
    const handled = mongooseErrorResponse(err);
    if (handled) return res.status(handled.status).json({ message: handled.message });
    next(err);
  }
});

router.get('/:id/documents/:docId/file', async (req, res) => {
  const doc = await PatientDocument.findOne({ _id: req.params.docId, patient: req.params.id });
  if (!doc) return res.status(404).json({ message: 'Document not found' });
  const filePath = path.join(VAULT_DIR, doc.storedName);
  if (!fs.existsSync(filePath)) return res.status(404).json({ message: 'File is no longer available' });
  res.setHeader('Content-Type', doc.mimeType);
  res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(doc.fileName)}`);
  res.sendFile(filePath);
});

router.delete('/:id/documents/:docId', async (req, res) => {
  const doc = await PatientDocument.findOne({ _id: req.params.docId, patient: req.params.id });
  if (!doc) return res.status(404).json({ message: 'Document not found' });
  doc.isDeleted = true;
  doc.deletedAt = new Date();
  await doc.save();
  res.json({ message: 'Document deleted' });
});

router.post('/', async (req, res, next) => {
  const { name, age, dob, gender, maritalStatus, occupation, primaryPhone, secondaryPhone, email, heartRate, bloodPressure, height, weight, respRate, spo2, temperature, address, bloodGroup } = req.body;
  if (!name || isBlank(age) || !gender || !primaryPhone || !heartRate || !bloodPressure || !address) {
    return res.status(400).json({ message: 'name, age, gender, primary phone number, heart rate, blood pressure and address are required' });
  }
  if (secondaryPhone && secondaryPhone === primaryPhone) {
    return res.status(400).json({ message: 'Secondary phone number must be different from primary phone number' });
  }

  try {
    if (await isDuplicatePerson({ primaryPhone, name, dob })) {
      return res.status(400).json({ message: 'A patient with this name and mobile number is already registered' });
    }
    if (email) {
      const existingEmail = await Patient.findOne({ email });
      if (existingEmail) {
        return res.status(400).json({ message: 'Email address already exists' });
      }
    }

    let patient;
    for (let attempt = 0; ; attempt++) {
      try {
        patient = await Patient.create({
          patientId: await nextPatientId(),
          name,
          age,
          dob: dob || undefined,
          gender,
          maritalStatus: maritalStatus || '',
          occupation: occupation || '',
          primaryPhone,
          secondaryPhone: secondaryPhone || '',
          email: email || undefined,
          heartRate,
          bloodPressure,
          height: height || undefined,
          weight: weight || undefined,
          respRate: respRate || undefined,
          spo2: spo2 || undefined,
          temperature: temperature || undefined,
          address,
          bloodGroup: bloodGroup || '',
          registeredBy: req.user.name || req.user.username || '',
          registeredById: req.user.id
        });
        break;
      } catch (err) {
        // Two simultaneous registrations can pick the same ID; retry with the next one.
        const clash = err && err.code === 11000 && err.keyPattern && err.keyPattern.patientId;
        if (!clash || attempt >= 4) throw err;
      }
    }

    res.status(201).json(withLiveRegisteredBy(patient));
    notifyPatientRegistration(patient).catch((err) => console.error('[Notify] registration failed:', err.message));
  } catch (err) {
    const handled = mongooseErrorResponse(err);
    if (handled) return res.status(handled.status).json({ message: handled.message });
    next(err);
  }
});

router.put('/:id', async (req, res, next) => {
  const patient = await Patient.findById(req.params.id);
  if (!patient) return res.status(404).json({ message: 'Patient not found' });

  const { patientId, id, ...updates } = req.body;
  if (!updates.name || isBlank(updates.age) || !updates.gender || !updates.primaryPhone || !updates.heartRate || !updates.bloodPressure || !updates.address) {
    return res.status(400).json({ message: 'name, age, gender, primary phone number, heart rate, blood pressure and address are required' });
  }
  if (updates.secondaryPhone && updates.secondaryPhone === updates.primaryPhone) {
    return res.status(400).json({ message: 'Secondary phone number must be different from primary phone number' });
  }
  if ('email' in updates && !updates.email) updates.email = undefined;
  if ('dob' in updates && !updates.dob) updates.dob = undefined;
  if ('height' in updates && !updates.height) updates.height = undefined;
  if ('weight' in updates && !updates.weight) updates.weight = undefined;
  ['respRate', 'spo2', 'temperature'].forEach((f) => { if (f in updates && !updates[f]) updates[f] = undefined; });

  try {
    if (await isDuplicatePerson({ primaryPhone: updates.primaryPhone, name: updates.name, dob: updates.dob }, patient._id)) {
      return res.status(400).json({ message: 'A patient with this name and mobile number is already registered' });
    }
    if (updates.email) {
      const existingEmail = await Patient.findOne({ email: updates.email, _id: { $ne: patient._id } });
      if (existingEmail) {
        return res.status(400).json({ message: 'Email address already exists' });
      }
    }

    Object.assign(patient, updates);
    await patient.save();
    await patient.populate(REGISTERED_BY_POPULATE);
    res.json(withLiveRegisteredBy(patient));
  } catch (err) {
    const handled = mongooseErrorResponse(err);
    if (handled) return res.status(handled.status).json({ message: handled.message });
    next(err);
  }
});

// Saved on its own so it can be recorded even when other patient details are still incomplete.
router.put('/:id/allergies', async (req, res, next) => {
  try {
    const { allergies, error } = cleanAllergies(req.body.allergies);
    if (error) return res.status(400).json({ message: error });
    const patient = await Patient.findById(req.params.id);
    if (!patient) return res.status(404).json({ message: 'Patient not found' });
    await Patient.updateOne({ _id: patient._id }, { $set: { allergies } });
    res.json({ allergies });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res) => {
  const patient = await Patient.findById(req.params.id);
  if (!patient) return res.status(404).json({ message: 'Patient not found' });

  patient.isDeleted = true;
  patient.deletedAt = new Date();
  await patient.save();

  res.json({ message: 'Patient deleted' });
});

module.exports = router;
