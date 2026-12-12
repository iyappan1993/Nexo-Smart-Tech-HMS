const express = require('express');
const LabTest = require('../models/LabTest');
const { auth, requireRole } = require('../middleware/auth');
const { mongooseErrorResponse } = require('../utils/mongooseError');
const { DEFAULT_PAGE_SIZE } = require('../config/pagination');
const { isValidId, escapeRegex } = require('../utils/clinical');

const router = express.Router();
router.use(auth);

const MANAGE = ['admin', 'receptionist'];
const FIELDS = ['name', 'category', 'sampleType', 'price'];

const sendError = (err, res, next) => {
  if (err && err.code === 11000) {
    return res.status(400).json({ message: 'A lab test with this name already exists' });
  }
  const handled = mongooseErrorResponse(err);
  if (handled) return res.status(handled.status).json({ message: handled.message });
  return next(err);
};

const view = (t) => ({
  id: t.id,
  name: t.name,
  category: t.category,
  sampleType: t.sampleType,
  price: t.price
});

function pickFields(body) {
  const data = {};
  FIELDS.forEach((f) => {
    if (body[f] !== undefined) data[f] = body[f];
  });
  return data;
}

// GET /api/lab-tests?search=&page=&limit=
router.get('/', async (req, res) => {
  const query = {};
  if (req.query.search) {
    const regex = new RegExp(escapeRegex(req.query.search), 'i');
    query.$or = [{ name: regex }, { category: regex }, { sampleType: regex }];
  }
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || DEFAULT_PAGE_SIZE));
  const total = await LabTest.countDocuments(query);
  const list = await LabTest.find(query).sort({ name: 1 }).skip((page - 1) * limit).limit(limit);
  res.json({ data: list.map(view), total, page, pages: Math.max(1, Math.ceil(total / limit)) });
});

// GET /api/lab-tests/options - every test, for the visit dropdown
router.get('/options', async (req, res) => {
  const list = await LabTest.find({}).sort({ name: 1 });
  res.json(list.map(view));
});

router.post('/', requireRole(...MANAGE), async (req, res, next) => {
  try {
    const test = await LabTest.create(pickFields(req.body));
    res.status(201).json(view(test));
  } catch (err) {
    sendError(err, res, next);
  }
});

router.put('/:id', requireRole(...MANAGE), async (req, res, next) => {
  try {
    if (!isValidId(req.params.id)) return res.status(404).json({ message: 'Lab test not found' });
    const test = await LabTest.findById(req.params.id);
    if (!test) return res.status(404).json({ message: 'Lab test not found' });
    test.set(pickFields(req.body));
    await test.save();
    res.json(view(test));
  } catch (err) {
    sendError(err, res, next);
  }
});

router.delete('/:id', requireRole('admin'), async (req, res, next) => {
  try {
    if (!isValidId(req.params.id)) return res.status(404).json({ message: 'Lab test not found' });
    const test = await LabTest.findById(req.params.id);
    if (!test) return res.status(404).json({ message: 'Lab test not found' });
    test.isDeleted = true;
    test.deletedAt = new Date();
    await test.save();
    res.json({ message: 'Lab test removed' });
  } catch (err) {
    sendError(err, res, next);
  }
});

module.exports = router;
