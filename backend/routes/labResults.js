const express = require('express');
const Visit = require('../models/Visit');
const EmergencyCase = require('../models/EmergencyCase');
const Patient = require('../models/Patient');
require('../models/LabTest'); // populated below
require('../models/Invoice'); // populated below
const { auth, requireRole } = require('../middleware/auth');
const { isValidId, escapeRegex } = require('../utils/clinical');
const { userName } = require('../utils/visits');
const { DEFAULT_PAGE_SIZE } = require('../config/pagination');

const router = express.Router();
router.use(auth);

const SOURCES = { visit: Visit, emergency: EmergencyCase };

const populate = (query) => query
  .populate('patient', 'name patientId')
  .populate('charges.labTest', 'sampleType category')
  .populate('charges.invoice', 'invoiceNo status');

// One row per ordered test on a visit or emergency case.
function rowsOf(source, record) {
  return record.charges
    .filter((c) => c.labTest !== undefined && c.labTest !== null)
    .map((c) => ({
      id: String(c._id),
      source,
      recordId: String(record._id),
      recordNo: source === 'visit' ? record.visitNo : record.caseNo,
      patientId: record.patient ? String(record.patient._id) : null,
      patientName: record.patient?.name || record.patientName || 'Unknown',
      patientCode: record.patient?.patientId || '',
      testName: c.description.replace(/^Lab Test - /, ''),
      sampleType: c.labTest?.sampleType || '',
      orderedAt: c.at,
      orderedBy: c.byName,
      paymentStatus: c.invoice?.status || '',
      result: c.result?.text || '',
      resultBy: c.result?.byName || '',
      resultAt: c.result?.at || null
    }));
}

// GET /api/lab-results?status=pending|done&patientId=&recordId=&search=&page=&limit=
router.get('/', async (req, res, next) => {
  try {
    const { status, patientId, recordId, search } = req.query;
    const query = { 'charges.labTest': { $exists: true } };
    if (patientId) {
      if (!isValidId(patientId)) return res.status(400).json({ message: 'Invalid patient' });
      query.patient = patientId;
    }
    if (recordId) {
      if (!isValidId(recordId)) return res.status(400).json({ message: 'Invalid record' });
      query._id = recordId;
    }

    const [visits, cases] = await Promise.all([
      populate(Visit.find({ ...query, status: { $ne: 'Cancelled' } })),
      populate(EmergencyCase.find(query))
    ]);
    let rows = [...visits.flatMap((v) => rowsOf('visit', v)), ...cases.flatMap((c) => rowsOf('emergency', c))];

    if (search) {
      const regex = new RegExp(escapeRegex(search), 'i');
      const matches = await Patient.find({ $or: [{ name: regex }, { patientId: regex }, { primaryPhone: regex }] }).select('_id');
      const ids = new Set(matches.map((p) => String(p._id)));
      rows = rows.filter((r) => ids.has(r.patientId) || [r.patientName, r.testName, r.recordNo].some((t) => regex.test(t || '')));
    }
    const counts = { pending: rows.filter((r) => !r.result).length, done: rows.filter((r) => r.result).length };
    if (status === 'pending') rows = rows.filter((r) => !r.result);
    if (status === 'done') rows = rows.filter((r) => r.result);
    rows.sort((a, b) => b.orderedAt - a.orderedAt);

    // Without page/limit the whole list is returned (patient, visit and case screens).
    const paged = req.query.page || req.query.limit;
    const page = paged ? Math.max(1, parseInt(req.query.page, 10) || 1) : 1;
    const limit = paged ? Math.max(1, parseInt(req.query.limit, 10) || DEFAULT_PAGE_SIZE) : Math.max(1, rows.length);
    res.json({
      data: rows.slice((page - 1) * limit, page * limit),
      counts,
      total: rows.length,
      page,
      pages: Math.max(1, Math.ceil(rows.length / limit))
    });
  } catch (err) {
    next(err);
  }
});

// PUT /api/lab-results/:source/:recordId/:chargeId { result } - enter or correct a result. Allowed after the
// visit or case has closed, because results often arrive later.
router.put('/:source/:recordId/:chargeId', requireRole('admin', 'doctor', 'nurse'), async (req, res, next) => {
  try {
    const { source, recordId, chargeId } = req.params;
    const Model = SOURCES[source];
    if (!Model || !isValidId(recordId) || !isValidId(chargeId)) return res.status(404).json({ message: 'Lab test not found' });
    const text = String(req.body.result || '').trim();
    if (!text) return res.status(400).json({ message: 'Please enter the result' });
    if (text.length > 2000) return res.status(400).json({ message: 'Result cannot exceed 2000 characters' });

    const record = await Model.findById(recordId).select('status charges');
    const charge = record?.charges.id(chargeId);
    if (!charge || !charge.labTest) return res.status(404).json({ message: 'Lab test not found' });
    if (record.status === 'Cancelled') return res.status(400).json({ message: 'This visit was cancelled' });

    // Only this test's result is written, so an older incomplete record can't block it.
    await Model.updateOne(
      { _id: recordId, 'charges._id': chargeId },
      { $set: { 'charges.$.result': { text, byName: userName(req.user), at: new Date() } } }
    );
    res.json({ message: 'Result saved' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
