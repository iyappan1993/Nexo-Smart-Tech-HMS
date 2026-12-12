const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const crypto = require('crypto');
const { auth } = require('../middleware/auth');
const { sendMail } = require('../utils/mailer');
const { encryptPassword } = require('../utils/passwordVault');

const router = express.Router();

router.post('/login', async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) {
    return res.status(400).json({ message: 'Username or email and password are required' });
  }

  const user = await User.findOne({ $or: [{ username }, { email: username }] });
  if (!user) {
    return res.status(401).json({ message: 'Invalid credentials' });
  }

  const valid = bcrypt.compareSync(password, user.passwordHash);
  if (!valid) {
    return res.status(401).json({ message: 'Invalid credentials' });
  }

  const token = jwt.sign(
    { id: user.id, username: user.username, role: user.role, name: user.name },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || '8h' }
  );

  res.json({
    token,
    user: { id: user.id, username: user.username, email: user.email || '', role: user.role, name: user.name, avatar: user.avatar || '' }
  });
});

// ---- Forgot password: email OTP -> reset ----
const OTP_TTL_MS = 10 * 60 * 1000;
const MAX_OTP_ATTEMPTS = 5;
const resetOtps = new Map(); // userId -> { hash, expires, attempts }
const hashOtp = (otp) => crypto.createHash('sha256').update(String(otp)).digest('hex');
const maskEmail = (e) => e.replace(/^(.).*(@.*)$/, (_, a, d) => `${a}***${d}`);

router.post('/forgot-password', async (req, res) => {
  const { username } = req.body;
  if (!username) return res.status(400).json({ message: 'Username or email is required' });

  const user = await User.findOne({ $or: [{ username }, { email: username }] });
  if (!user) return res.status(404).json({ message: 'No account found with that username or email' });
  if (!user.email) {
    return res.status(400).json({ message: 'No email is registered for this account. Please contact your hospital administrator.' });
  }

  const otp = String(crypto.randomInt(100000, 1000000));
  resetOtps.set(String(user.id), { hash: hashOtp(otp), expires: Date.now() + OTP_TTL_MS, attempts: 0 });
  try {
    await sendMail({
      to: user.email,
      subject: 'Nexo Smart Tech - Password reset code',
      text: `Hello ${user.name},

Your password reset code is ${otp}. It is valid for 10 minutes.
If you did not request this, you can ignore this email.`
    });
  } catch (err) {
    console.error('Failed to send reset email:', err.message);
    return res.status(500).json({ message: 'Could not send the reset email. Please try again later.' });
  }
  res.json({ message: `A verification code has been sent to ${maskEmail(user.email)}` });
});

router.post('/reset-password', async (req, res) => {
  const { username, otp, newPassword } = req.body;
  if (!username || !otp || !newPassword) {
    return res.status(400).json({ message: 'Username, verification code and new password are required' });
  }
  if (String(newPassword).length < 6) {
    return res.status(400).json({ message: 'Password must be at least 6 characters' });
  }

  const user = await User.findOne({ $or: [{ username }, { email: username }] });
  const entry = user && resetOtps.get(String(user.id));
  if (!entry || entry.expires < Date.now()) {
    if (user) resetOtps.delete(String(user.id));
    return res.status(400).json({ message: 'Verification code expired. Please request a new one.' });
  }
  if (entry.hash !== hashOtp(String(otp).trim())) {
    entry.attempts += 1;
    if (entry.attempts >= MAX_OTP_ATTEMPTS) resetOtps.delete(String(user.id));
    return res.status(400).json({ message: 'Invalid verification code' });
  }

  user.passwordHash = bcrypt.hashSync(newPassword, 10);
  user.passwordEnc = encryptPassword(newPassword);
  await user.save();
  resetOtps.delete(String(user.id));
  res.json({ message: 'Password reset successfully. You can now log in.' });
});

router.get('/me', auth, (req, res) => {
  res.json({ user: req.user });
});

const profileView = (user) => ({
  id: user.id,
  username: user.username,
  email: user.email || '',
  role: user.role,
  name: user.name,
  qualification: user.qualification || '',
  avatar: user.avatar || '',
  gender: user.gender || '',
  dob: user.dob || null,
  aadhar: user.aadhar || '',
  pan: user.pan || '',
  bankDetails: user.bankDetails || {}
});

router.get('/profile', auth, async (req, res) => {
  const user = await User.findById(req.user.id);
  if (!user) return res.status(404).json({ message: 'User not found' });
  res.json(profileView(user));
});

router.put('/profile', auth, async (req, res) => {
  const user = await User.findById(req.user.id);
  if (!user) return res.status(404).json({ message: 'User not found' });

  const { name, qualification, avatar, gender, dob, aadhar, pan, bankDetails } = req.body;
  if (name !== undefined) user.name = name;
  if (qualification !== undefined) user.qualification = qualification;
  if (avatar !== undefined) user.avatar = avatar;
  if (gender !== undefined) user.gender = gender || undefined;
  if (dob !== undefined) user.dob = dob || undefined;
  if (aadhar !== undefined) user.aadhar = aadhar || undefined;
  if (pan !== undefined) user.pan = pan || undefined;
  if (bankDetails !== undefined) user.bankDetails = bankDetails;
  await user.save();

  res.json(profileView(user));
});

// Demo-only: allow registering additional staff users
router.post('/register', async (req, res) => {
  const { username, password, name, role } = req.body;
  if (!username || !password || !name) {
    return res.status(400).json({ message: 'username, password and name are required' });
  }
  const exists = await User.findOne({ username });
  if (exists) {
    return res.status(409).json({ message: 'Username already exists' });
  }
  const user = await User.create({
    username,
    passwordHash: bcrypt.hashSync(password, 10),
    name,
    role: role || 'receptionist'
  });
  res.status(201).json({ message: 'User created', user: { id: user.id, username, name, role: user.role } });
});

module.exports = router;
