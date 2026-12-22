const express = require('express');
const { DEFAULT_PAGE_SIZE } = require('../config/pagination');
const Nurse = require('../models/Nurse');
const User = require('../models/User');
const { auth, requireRole } = require('../middleware/auth');
const { mongooseErrorResponse } = require('../utils/mongooseError');
const { REGISTERED_BY_POPULATE } = require('../utils/registeredBy');
const { escapeRegex } = require('../utils/clinical');
const {
  validateCredentials, usernameTaken, createStaffUser, syncStaffUser, removeStaffUser, USER_POPULATE, loginSerializer
} = require('../utils/staffLogin');

const router = express.Router();
router.use(auth);

function missingNurseFields({ name, department, wardAssigned, qualification, phone, email, gender, dob, aadhar, pan, bankDetails }) {
  const bank = bankDetails || {};
  if (!name || !department || !wardAssigned || !qualification || !phone || !email || !gender || !dob || !aadhar || !pan) {
    return true;
  }
  if (!bank.accountHolderName || !bank.accountNumber || !bank.ifsc || !bank.bankName) {
    return true;
  }
  return false;
}

router.get('/', async (req, res) => {
  const { department, shift, search } = req.query;
  const query = {};
  if (department) query.department = department;
  if (shift) query.shift = shift;
  if (search) {
    const regex = new RegExp(escapeRegex(search), 'i');
    query.$or = [{ name: regex }, { phone: regex }, { email: regex }];
  }

  if (!req.query.page && !req.query.limit) {
    const nurses = await Nurse.find(query).sort({ createdAt: -1 }).populate([REGISTERED_BY_POPULATE, USER_POPULATE]);
    return res.json(nurses.map(loginSerializer(req)));
  }

  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.max(1, parseInt(req.query.limit, 10) || DEFAULT_PAGE_SIZE);

  const total = await Nurse.countDocuments(query);
  const nurses = await Nurse.find(query)
    .sort({ createdAt: -1 })
    .skip((page - 1) * limit)
    .limit(limit)
    .populate([REGISTERED_BY_POPULATE, USER_POPULATE]);

  res.json({ data: nurses.map(loginSerializer(req)), total, page, pages: Math.max(1, Math.ceil(total / limit)) });
});

router.get('/:id', async (req, res) => {
  const nurse = await Nurse.findById(req.params.id).populate([REGISTERED_BY_POPULATE, USER_POPULATE]);
  if (!nurse) return res.status(404).json({ message: 'Nurse not found' });
  res.json(loginSerializer(req)(nurse));
});

router.post('/', requireRole('admin'), async (req, res, next) => {
  const { username, password } = req.body;
  const { name, department, shift, wardAssigned, qualification, phone, email, avatar, gender, maritalStatus, languagesSpoken, dob, aadhar, pan, experienceYears, bankDetails } = req.body;
  if (missingNurseFields(req.body)) {
    return res.status(400).json({ message: 'All fields are required, including gender, date of birth, Aadhar, PAN and bank details' });
  }
  const credentialError = validateCredentials({ username, password }, { passwordRequired: true });
  if (credentialError) return res.status(400).json({ message: credentialError });

  try {
    if (await usernameTaken(username)) {
      return res.status(400).json({ message: 'Username already exists' });
    }
    const existing = await Nurse.findOne({ phone });
    if (existing) {
      return res.status(400).json({ message: 'Phone number already exists' });
    }
    if (email) {
      const existingEmail = await Nurse.findOne({ email });
      if (existingEmail) {
        return res.status(400).json({ message: 'Email address already exists' });
      }
    }

    const nurse = await Nurse.create({
      name,
      department,
      shift: shift || 'Morning',
      wardAssigned,
      qualification,
      phone,
      email,
      avatar: avatar || '',
      gender,
      maritalStatus: maritalStatus || '',
      languagesSpoken: languagesSpoken || '',
      dob,
      aadhar,
      pan,
      experienceYears: experienceYears === '' || experienceYears === undefined ? undefined : Number(experienceYears),
      bankDetails,
      registeredBy: req.user.name || req.user.username || '',
      registeredById: req.user.id
    });

    try {
      const account = await createStaffUser('nurse', { username, password }, nurse, req.user);
      nurse.userId = account._id;
      await nurse.save();
    } catch (accountErr) {
      // Don't leave a nurse without a login behind if the account couldn't be created.
      await Nurse.deleteOne({ _id: nurse._id });
      throw accountErr;
    }

    await nurse.populate([REGISTERED_BY_POPULATE, USER_POPULATE]);
    res.status(201).json(loginSerializer(req)(nurse));
  } catch (err) {
    const handled = mongooseErrorResponse(err);
    if (handled) return res.status(handled.status).json({ message: handled.message });
    next(err);
  }
});

router.put('/:id', requireRole('admin'), async (req, res, next) => {
  const nurse = await Nurse.findById(req.params.id);
  if (!nurse) return res.status(404).json({ message: 'Nurse not found' });

  const { id, username, password, userId, ...updates } = req.body;
  if (missingNurseFields(updates)) {
    return res.status(400).json({ message: 'All fields are required, including gender, date of birth, Aadhar, PAN and bank details' });
  }
  if ('experienceYears' in updates) {
    updates.experienceYears = updates.experienceYears === '' || updates.experienceYears === undefined || updates.experienceYears === null
      ? undefined
      : Number(updates.experienceYears);
  }

  try {
    const existing = await Nurse.findOne({ phone: updates.phone, _id: { $ne: nurse._id } });
    if (existing) {
      return res.status(400).json({ message: 'Phone number already exists' });
    }
    if (updates.email) {
      const existingEmail = await Nurse.findOne({ email: updates.email, _id: { $ne: nurse._id } });
      if (existingEmail) {
        return res.status(400).json({ message: 'Email address already exists' });
      }
    }

    // Login credentials: username is required once an account exists; password is optional
    // on edit (blank keeps the current one) but required when first creating an account.
    let account = nurse.userId ? await User.findById(nurse.userId) : null;
    const wantsLogin = !!(username || password);
    if (wantsLogin || !account) {
      const credentialError = validateCredentials(
        { username: username || (account && account.username), password },
        { passwordRequired: !account }
      );
      if (credentialError) return res.status(400).json({ message: credentialError });
      if (await usernameTaken(username, account && account._id)) {
        return res.status(400).json({ message: 'Username already exists' });
      }
    }

    Object.assign(nurse, updates);
    await nurse.save();
    if (account) {
      await syncStaffUser(account, { username, password }, nurse);
    } else {
      account = await createStaffUser('nurse', { username, password }, nurse, req.user);
      nurse.userId = account._id;
      await nurse.save();
    }
    await nurse.populate([REGISTERED_BY_POPULATE, USER_POPULATE]);
    res.json(loginSerializer(req)(nurse));
  } catch (err) {
    const handled = mongooseErrorResponse(err);
    if (handled) return res.status(handled.status).json({ message: handled.message });
    next(err);
  }
});

router.delete('/:id', requireRole('admin'), async (req, res) => {
  const nurse = await Nurse.findById(req.params.id);
  if (!nurse) return res.status(404).json({ message: 'Nurse not found' });

  nurse.isDeleted = true;
  nurse.deletedAt = new Date();
  await nurse.save();
  await removeStaffUser(nurse.userId);

  res.json({ message: 'Nurse deleted' });
});

module.exports = router;
