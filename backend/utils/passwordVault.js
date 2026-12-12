const crypto = require('crypto');

// Reversible (AES-256-GCM) copy of a login password so admins can view it.
// The bcrypt hash remains what authenticates logins.
const key = () => crypto.createHash('sha256').update(process.env.PASSWORD_SECRET || process.env.JWT_SECRET || 'hms-secret').digest();

function encryptPassword(plain) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const data = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map((b) => b.toString('base64')).join('.');
}

function decryptPassword(stored) {
  if (!stored) return '';
  try {
    const [iv, tag, data] = stored.split('.').map((s) => Buffer.from(s, 'base64'));
    const decipher = crypto.createDecipheriv('aes-256-gcm', key(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  } catch {
    return '';
  }
}

module.exports = { encryptPassword, decryptPassword };
