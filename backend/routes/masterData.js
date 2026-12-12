const express = require('express');
const Language = require('../models/Language');
const State = require('../models/State');
const Country = require('../models/Country');
const { auth } = require('../middleware/auth');

const router = express.Router();
router.use(auth);

router.get('/languages', async (req, res) => {
  const languages = await Language.find().sort({ name: 1 });
  res.json(languages.map((l) => l.name));
});

router.get('/states', async (req, res) => {
  const states = await State.find().sort({ name: 1 });
  res.json(states.map((s) => s.name));
});

router.get('/countries', async (req, res) => {
  const countries = await Country.find().sort({ name: 1 });
  res.json(countries.map((c) => c.name));
});

module.exports = router;
