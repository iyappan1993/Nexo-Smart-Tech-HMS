// Creates the first admin account on a fresh database without touching any other data.
// Run on the server:  npm run create-admin
require('dotenv').config();
const readline = require('readline');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const connectDB = require('../config/db');
const User = require('../models/User');
const { encryptPassword } = require('./passwordVault');

const FIELDS = [
  ['username', 'Username'],
  ['email', 'Email'],
  ['password', 'Password (min 8 characters, hidden)'],
  ['name', 'Full name'],
  ['qualification', 'Qualification'],
  ['gender', 'Gender (Male / Female / Other)'],
  ['dob', 'Date of birth (YYYY-MM-DD)'],
  ['aadhar', 'Aadhar (12 digits)'],
  ['pan', 'PAN (e.g. ABCDE1234F)']
];

async function ask() {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: process.stdin.isTTY });
  let hidden = false;
  const write = rl._writeToOutput;
  rl._writeToOutput = (text) => {
    if (!hidden) write.call(rl, text);
  };

  const lines = rl[Symbol.asyncIterator]();
  const answers = {};
  for (const [key, label] of FIELDS) {
    process.stdout.write(`${label}: `);
    hidden = key === 'password';
    const { value = '' } = await lines.next();
    if (hidden) process.stdout.write('\n');
    hidden = false;
    answers[key] = key === 'password' ? value : value.trim();
  }
  rl.close();
  return answers;
}

async function createAdmin() {
  await connectDB();
  if (await User.exists({ role: 'admin', isDeleted: { $ne: true } })) {
    throw new Error('An admin account already exists. Add further users from the Users page.');
  }

  const { password, ...details } = await ask();
  if (password.length < 8) throw new Error('Password must be at least 8 characters');

  await User.create({
    ...details,
    role: 'admin',
    passwordHash: bcrypt.hashSync(password, 10),
    passwordEnc: encryptPassword(password)
  });
  console.log(`Admin "${details.username}" created.`);
}

createAdmin()
  .catch((err) => {
    console.error(`Could not create admin: ${err.message}`);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
