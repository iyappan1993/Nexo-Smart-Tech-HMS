const express = require('express');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const Doctor = require('../models/Doctor');
const Nurse = require('../models/Nurse');
const { auth, requireRole } = require('../middleware/auth');
const { mongooseErrorResponse } = require('../utils/mongooseError');
const { REGISTERED_BY_POPULATE } = require('../utils/registeredBy');
const { encryptPassword, decryptPassword } = require('../utils/passwordVault');

const router = express.Router();
router.use(auth);
router.use(requireRole('admin'));

function missingUserFields({ username, email, name, role, qualification, gender, dob, aadhar, pan, bankDetails }) {
  const bank = bankDetails || {};
  if (!username || !email || !name || !role || !qualification || !gender || !dob || !aadhar || !pan) {
    return true;
  }
  if (!bank.accountHolderName || !bank.accountNumber || !bank.ifsc || !bank.bankName) {
    return true;
  }
  return false;
}

const publicUser = (u) => ({
  id: u.id,
  username: u.username,
  password: decryptPassword(u.passwordEnc),
  email: u.email || '',
  name: u.name,
  role: u.role,
  qualification: u.qualification || '',
  avatar: u.avatar || '',
  gender: u.gender || '',
  maritalStatus: u.maritalStatus || '',
  languagesSpoken: u.languagesSpoken || '',
  dob: u.dob || null,
  aadhar: u.aadhar || '',
  pan: u.pan || '',
  experienceYears: u.experienceYears ?? null,
  bankDetails: u.bankDetails || {},
  registeredBy: (u.registeredById && u.registeredById.name) || u.registeredBy || '',
  createdAt: u.createdAt
});

router.get('/', async (req, res) => {
  // Doctor/nurse logins are managed from their own Doctors/Nurses screens.
  const linked = [
    ...(await Doctor.find({ userId: { $ne: null } }).select('userId')),
    ...(await Nurse.find({ userId: { $ne: null } }).select('userId'))
  ].map((x) => x.userId);
  const users = await User.find({ _id: { $nin: linked } }).sort({ createdAt: -1 }).populate(REGISTERED_BY_POPULATE);
  res.json(users.map(publicUser));
});

router.get('/:id', async (req, res) => {
  const user = await User.findById(req.params.id).populate(REGISTERED_BY_POPULATE);
  if (!user) return res.status(404).json({ message: 'User not found' });
  res.json(publicUser(user));
});

router.post('/', async (req, res, next) => {
  const { username, email, password, name, role, qualification, avatar, gender, maritalStatus, languagesSpoken, dob, aadhar, pan, experienceYears, bankDetails } = req.body;
  if (!password || missingUserFields(req.body)) {
    return res.status(400).json({ message: 'All fields are required, including password, gender, date of birth, Aadhar, PAN and bank details' });
  }
  if (!['admin', 'receptionist', 'doctor', 'nurse'].includes(role)) {
    return res.status(400).json({ message: 'role must be admin, receptionist, doctor or nurse' });
  }

  try {
    const existing = await User.findOne({ username });
    if (existing) {
      return res.status(400).json({ message: 'Username already exists' });
    }
    const existingEmail = await User.findOne({ email });
    if (existingEmail) {
      return res.status(400).json({ message: 'Email address already exists' });
    }

    const user = await User.create({
      username,
      email,
      passwordHash: bcrypt.hashSync(password, 10),
      passwordEnc: encryptPassword(password),
      name,
      role,
      qualification,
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

    res.status(201).json(publicUser(user));
  } catch (err) {
    const handled = mongooseErrorResponse(err);
    if (handled) return res.status(handled.status).json({ message: handled.message });
    next(err);
  }
});

router.put('/:id', async (req, res, next) => {
  const user = await User.findById(req.params.id);
  if (!user) return res.status(404).json({ message: 'User not found' });

  const { username, email, name, role, qualification, avatar, gender, maritalStatus, languagesSpoken, password, dob, aadhar, pan, experienceYears, bankDetails } = req.body;
  if (missingUserFields(req.body)) {
    return res.status(400).json({ message: 'All fields are required, including gender, date of birth, Aadhar, PAN and bank details' });
  }

  try {
    if (username && username !== user.username) {
      const existing = await User.findOne({ username, _id: { $ne: user._id } });
      if (existing) {
        return res.status(400).json({ message: 'Username already exists' });
      }
      user.username = username;
    }
    if (email && email !== user.email) {
      const existingEmail = await User.findOne({ email, _id: { $ne: user._id } });
      if (existingEmail) {
        return res.status(400).json({ message: 'Email address already exists' });
      }
      user.email = email;
    }
    if (name !== undefined) user.name = name;
    if (qualification !== undefined) user.qualification = qualification;
    if (avatar !== undefined) user.avatar = avatar;
    if (gender !== undefined) user.gender = gender || undefined;
    if (maritalStatus !== undefined) user.maritalStatus = maritalStatus || '';
    if (languagesSpoken !== undefined) user.languagesSpoken = languagesSpoken || '';
    if (dob !== undefined) user.dob = dob || undefined;
    if (aadhar !== undefined) user.aadhar = aadhar || undefined;
    if (pan !== undefined) user.pan = pan || undefined;
    if (experienceYears !== undefined) {
      user.experienceYears = experienceYears === '' || experienceYears === null ? undefined : Number(experienceYears);
    }
    if (bankDetails !== undefined) user.bankDetails = bankDetails;
    if (role !== undefined) {
      if (!['admin', 'receptionist', 'doctor', 'nurse'].includes(role)) {
        return res.status(400).json({ message: 'role must be admin, receptionist, doctor or nurse' });
      }
      if (user._id.toString() === req.user.id && role !== 'admin') {
        return res.status(400).json({ message: 'You cannot remove your own admin role' });
      }
      user.role = role;
    }
    if (password) {
      user.passwordHash = bcrypt.hashSync(password, 10);
      user.passwordEnc = encryptPassword(password);
    }

    await user.save();
    await user.populate(REGISTERED_BY_POPULATE);
    res.json(publicUser(user));
  } catch (err) {
    const handled = mongooseErrorResponse(err);
    if (handled) return res.status(handled.status).json({ message: handled.message });
    next(err);
  }
});

router.delete('/:id', async (req, res) => {
  if (req.params.id === req.user.id) {
    return res.status(400).json({ message: 'You cannot delete your own account' });
  }
  const user = await User.findById(req.params.id);
  if (!user) return res.status(404).json({ message: 'User not found' });

  user.isDeleted = true;
  user.deletedAt = new Date();
  await user.save();

  res.json({ message: 'User deleted' });
});

module.exports = router;
