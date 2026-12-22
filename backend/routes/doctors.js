const express = require('express');
const { DEFAULT_PAGE_SIZE } = require('../config/pagination');
const Doctor = require('../models/Doctor');
const User = require('../models/User');
const { auth, requireRole } = require('../middleware/auth');
const { mongooseErrorResponse } = require('../utils/mongooseError');
const { ensureDrPrefix } = require('../utils/validators');
const { REGISTERED_BY_POPULATE } = require('../utils/registeredBy');
const { escapeRegex } = require('../utils/clinical');
const {
  validateCredentials, usernameTaken, createStaffUser, syncStaffUser, removeStaffUser, USER_POPULATE, loginSerializer
} = require('../utils/staffLogin');

const router = express.Router();
router.use(auth);

router.get('/', async (req, res) => {
  const { department, search } = req.query;
  const query = {};
  if (department) query.department = department;
  if (search) {
    const regex = new RegExp(escapeRegex(search), 'i');
    query.$or = [{ name: regex }, { phone: regex }, { email: regex }];
  }

  if (!req.query.page && !req.query.limit) {
    const doctors = await Doctor.find(query).sort({ createdAt: -1 }).populate([REGISTERED_BY_POPULATE, USER_POPULATE]);
    return res.json(doctors.map(loginSerializer(req)));
  }

  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.max(1, parseInt(req.query.limit, 10) || DEFAULT_PAGE_SIZE);

  const total = await Doctor.countDocuments(query);
  const doctors = await Doctor.find(query)
    .sort({ createdAt: -1 })
    .skip((page - 1) * limit)
    .limit(limit)
    .populate([REGISTERED_BY_POPULATE, USER_POPULATE]);

  res.json({ data: doctors.map(loginSerializer(req)), total, page, pages: Math.max(1, Math.ceil(total / limit)) });
});

router.get('/:id', async (req, res) => {
  const doctor = await Doctor.findById(req.params.id).populate([REGISTERED_BY_POPULATE, USER_POPULATE]);
  if (!doctor) return res.status(404).json({ message: 'Doctor not found' });
  res.json(loginSerializer(req)(doctor));
});

router.post('/', requireRole('admin'), async (req, res, next) => {
  const { username, password } = req.body;
  const {
    name, lastName, department, qualification, phone, email, fee, avatar, gender, maritalStatus, languagesSpoken,
    dob, aadhar, pan, experienceYears, registrationNumber, stateRegistrationNumber, dateOfQualification, address, bankDetails
  } = req.body;
  if (!name || !department || !phone) {
    return res.status(400).json({ message: 'name, department and phone number are required' });
  }
  const credentialError = validateCredentials({ username, password }, { passwordRequired: true });
  if (credentialError) return res.status(400).json({ message: credentialError });

  try {
    const existing = await Doctor.findOne({ phone });
    if (existing) {
      return res.status(400).json({ message: 'Phone number already exists' });
    }
    if (email) {
      const existingEmail = await Doctor.findOne({ email });
      if (existingEmail) {
        return res.status(400).json({ message: 'Email address already exists' });
      }
    }

    if (await usernameTaken(username)) {
      return res.status(400).json({ message: 'Username already exists' });
    }

    const doctor = await Doctor.create({
      name: ensureDrPrefix(name),
      lastName: lastName || '',
      department,
      qualification: qualification || '',
      phone,
      email: email || undefined,
      fee: fee || 0,
      avatar: avatar || '',
      gender: gender || undefined,
      maritalStatus: maritalStatus || '',
      languagesSpoken: languagesSpoken || '',
      dob: dob || undefined,
      aadhar: aadhar || undefined,
      pan: pan || undefined,
      experienceYears: experienceYears === '' || experienceYears === undefined ? undefined : Number(experienceYears),
      registrationNumber: registrationNumber || '',
      stateRegistrationNumber: stateRegistrationNumber || '',
      dateOfQualification: dateOfQualification || undefined,
      address: address || undefined,
      bankDetails: bankDetails || undefined,
      registeredBy: req.user.name || req.user.username || '',
      registeredById: req.user.id
    });

    try {
      const account = await createStaffUser('doctor', { username, password }, doctor, req.user);
      doctor.userId = account._id;
      await doctor.save();
    } catch (accountErr) {
      // Don't leave a doctor without a login behind if the account couldn't be created.
      await Doctor.deleteOne({ _id: doctor._id });
      throw accountErr;
    }

    await doctor.populate([REGISTERED_BY_POPULATE, USER_POPULATE]);
    res.status(201).json(loginSerializer(req)(doctor));
  } catch (err) {
    const handled = mongooseErrorResponse(err);
    if (handled) return res.status(handled.status).json({ message: handled.message });
    next(err);
  }
});

router.put('/:id', requireRole('admin'), async (req, res, next) => {
  const doctor = await Doctor.findById(req.params.id);
  if (!doctor) return res.status(404).json({ message: 'Doctor not found' });

  const { id, username, password, userId, ...updates } = req.body;
  if (!updates.phone) {
    return res.status(400).json({ message: 'Phone number is required' });
  }
  if ('email' in updates && !updates.email) updates.email = undefined;
  if ('gender' in updates && !updates.gender) updates.gender = undefined;
  if ('dob' in updates && !updates.dob) updates.dob = undefined;
  if ('aadhar' in updates && !updates.aadhar) updates.aadhar = undefined;
  if ('pan' in updates && !updates.pan) updates.pan = undefined;
  if ('experienceYears' in updates) {
    updates.experienceYears = updates.experienceYears === '' || updates.experienceYears === undefined || updates.experienceYears === null
      ? undefined
      : Number(updates.experienceYears);
  }
  if ('dateOfQualification' in updates && !updates.dateOfQualification) updates.dateOfQualification = undefined;

  try {
    const existing = await Doctor.findOne({ phone: updates.phone, _id: { $ne: doctor._id } });
    if (existing) {
      return res.status(400).json({ message: 'Phone number already exists' });
    }
    if (updates.email) {
      const existingEmail = await Doctor.findOne({ email: updates.email, _id: { $ne: doctor._id } });
      if (existingEmail) {
        return res.status(400).json({ message: 'Email address already exists' });
      }
    }

    // Login credentials: username is required once an account exists; password is optional
    // on edit (blank keeps the current one) but required when first creating an account.
    let account = doctor.userId ? await User.findById(doctor.userId) : null;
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

    Object.assign(doctor, updates);
    await doctor.save();
    if (account) {
      await syncStaffUser(account, { username, password }, doctor);
    } else {
      account = await createStaffUser('doctor', { username, password }, doctor, req.user);
      doctor.userId = account._id;
      await doctor.save();
    }
    await doctor.populate([REGISTERED_BY_POPULATE, USER_POPULATE]);
    res.json(loginSerializer(req)(doctor));
  } catch (err) {
    const handled = mongooseErrorResponse(err);
    if (handled) return res.status(handled.status).json({ message: handled.message });
    next(err);
  }
});

router.delete('/:id', requireRole('admin'), async (req, res) => {
  const doctor = await Doctor.findById(req.params.id);
  if (!doctor) return res.status(404).json({ message: 'Doctor not found' });

  doctor.isDeleted = true;
  doctor.deletedAt = new Date();
  await doctor.save();
  await removeStaffUser(doctor.userId);

  res.json({ message: 'Doctor deleted' });
});

module.exports = router;
