const bcrypt = require('bcryptjs');
const User = require('../models/User');
const { encryptPassword, decryptPassword } = require('./passwordVault');

const MIN_PASSWORD_LENGTH = 6;
const USERNAME_REGEX = /^[A-Za-z0-9._-]{3,30}$/;

// Returns an error message, or '' when the credentials are acceptable.
function validateCredentials({ username, password }, { passwordRequired }) {
  if (!username || !USERNAME_REGEX.test(username)) {
    return 'Username must be 3-30 characters (letters, numbers, dot, underscore or hyphen)';
  }
  if (passwordRequired && !password) return 'Password is required';
  if (password && password.length < MIN_PASSWORD_LENGTH) {
    return `Password must be at least ${MIN_PASSWORD_LENGTH} characters`;
  }
  return '';
}

async function usernameTaken(username, excludeUserId) {
  const query = { username };
  if (excludeUserId) query._id = { $ne: excludeUserId };
  return !!(await User.findOne(query));
}

// Fields copied from the doctor/nurse profile onto their login account.
function profileFields(profile) {
  return {
    name: profile.name,
    email: profile.email || undefined,
    qualification: profile.qualification || '',
    avatar: profile.avatar || '',
    gender: profile.gender || undefined,
    maritalStatus: profile.maritalStatus || '',
    languagesSpoken: profile.languagesSpoken || '',
    dob: profile.dob || undefined,
    aadhar: profile.aadhar || undefined,
    pan: profile.pan || undefined,
    experienceYears: profile.experienceYears,
    bankDetails: profile.bankDetails || undefined
  };
}

async function createStaffUser(role, { username, password }, profile, registeredBy) {
  return User.create({
    username,
    passwordHash: bcrypt.hashSync(password, 10),
    passwordEnc: encryptPassword(password),
    role,
    ...profileFields(profile),
    registeredBy: registeredBy.name || registeredBy.username || '',
    registeredById: registeredBy.id
  });
}

// Keeps the login account's profile data (name, email, avatar...) in step with
// the doctor/nurse record, and applies a username/password change if supplied.
async function syncStaffUser(user, { username, password }, profile) {
  Object.assign(user, profileFields(profile));
  if (username) user.username = username;
  if (password) {
    user.passwordHash = bcrypt.hashSync(password, 10);
    user.passwordEnc = encryptPassword(password);
  }
  await user.save();
}

async function removeStaffUser(userId) {
  if (!userId) return;
  const user = await User.findById(userId);
  if (!user) return;
  user.isDeleted = true;
  user.deletedAt = new Date();
  await user.save();
}

module.exports = { validateCredentials, usernameTaken, createStaffUser, syncStaffUser, removeStaffUser };

const { withLiveRegisteredBy } = require('./registeredBy');
const USER_POPULATE = { path: 'userId', select: 'username passwordEnc' };

// Doctor/nurse JSON with the login username and password flattened in (never the hash).
function withLogin(doc, includePassword = false) {
  const obj = withLiveRegisteredBy(doc);
  obj.username = (obj.userId && obj.userId.username) || '';
  if (includePassword) obj.password = (obj.userId && decryptPassword(obj.userId.passwordEnc)) || '';
  delete obj.userId;
  return obj;
}

// ID and bank details of staff that only an admin may see.
const ADMIN_ONLY_FIELDS = ['aadhar', 'pan', 'bankDetails'];

// Serializer for a request: the login password and the ID and bank details are only included for admins.
const loginSerializer = (req) => (doc) => {
  const isAdmin = !!req.user && req.user.role === 'admin';
  const obj = withLogin(doc, isAdmin);
  if (!isAdmin) ADMIN_ONLY_FIELDS.forEach((field) => delete obj[field]);
  return obj;
};

module.exports.USER_POPULATE = USER_POPULATE;
module.exports.withLogin = withLogin;
module.exports.loginSerializer = loginSerializer;
