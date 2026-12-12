const express = require('express');
const MchRecord = require('../models/MchRecord');
const Patient = require('../models/Patient');
const { auth } = require('../middleware/auth');

const router = express.Router();
router.use(auth);

router.get('/', async (req, res) => {
  const { status } = req.query;
  const query = {};
  if (status) query.status = status;

  const records = await MchRecord.find(query)
    .populate('motherId', 'name patientId age')
    .sort({ createdAt: -1 });

  const enriched = records.map((r) => ({
    id: r.id,
    motherId: r.motherId?._id,
    motherName: r.motherId?.name || 'Unknown',
    lmpDate: r.lmpDate,
    expectedDeliveryDate: r.expectedDeliveryDate,
    ancVisits: r.ancVisits,
    status: r.status,
    deliveryDate: r.deliveryDate,
    deliveryOutcome: r.deliveryOutcome,
    babyGender: r.babyGender,
    babyWeight: r.babyWeight,
    createdAt: r.createdAt
  }));

  res.json(enriched);
});

router.post('/', async (req, res) => {
  const { motherId, lmpDate, expectedDeliveryDate } = req.body;
  if (!motherId || !lmpDate || !expectedDeliveryDate) {
    return res.status(400).json({ message: 'motherId, lmpDate and expectedDeliveryDate are required' });
  }

  const mother = await Patient.findById(motherId);
  if (!mother) return res.status(404).json({ message: 'Patient not found' });

  const record = await MchRecord.create({ motherId, lmpDate, expectedDeliveryDate });

  res.status(201).json(record);
});

router.post('/:id/visits', async (req, res) => {
  const record = await MchRecord.findById(req.params.id);
  if (!record) return res.status(404).json({ message: 'MCH record not found' });

  const { visitDate, weight, bp, notes } = req.body;
  if (!visitDate) return res.status(400).json({ message: 'visitDate is required' });

  record.ancVisits.push({ visitDate, weight, bp: bp || '', notes: notes || '' });
  await record.save();

  res.status(201).json(record);
});

router.put('/:id', async (req, res) => {
  const record = await MchRecord.findById(req.params.id);
  if (!record) return res.status(404).json({ message: 'MCH record not found' });

  const { id, ancVisits, ...updates } = req.body;
  Object.assign(record, updates);
  await record.save();

  res.json(record);
});

router.delete('/:id', async (req, res) => {
  const record = await MchRecord.findByIdAndDelete(req.params.id);
  if (!record) return res.status(404).json({ message: 'MCH record not found' });

  res.json({ message: 'MCH record removed' });
});

module.exports = router;
