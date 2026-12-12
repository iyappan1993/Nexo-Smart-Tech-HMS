const twilio = require('twilio');

const ACCOUNT_SID = process.env.TWILIO_ACCOUNT_SID;
const AUTH_TOKEN = process.env.TWILIO_AUTH_TOKEN;
const FROM = process.env.TWILIO_WHATSAPP_FROM;

let client = null;
function getClient() {
  if (!client) client = twilio(ACCOUNT_SID, AUTH_TOKEN);
  return client;
}

// Indian 10-digit numbers (the format used across this app's Patient/Doctor/Nurse
// records) get "91" prepended; numbers that already include a country code pass through.
function toWhatsAppAddress(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return null;
  const withCountryCode = digits.length === 10 ? `91${digits}` : digits;
  return `whatsapp:+${withCountryCode}`;
}

function assertConfigured() {
  if (!ACCOUNT_SID || !AUTH_TOKEN || !FROM) {
    throw new Error('Twilio is not configured: set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_WHATSAPP_FROM in backend/.env');
  }
}

// Twilio POSTs delivery status updates (queued -> sent -> delivered -> read/failed)
// to this URL as the message progresses. Only reachable if BASE_URL is a public
// address Twilio can reach. Twilio rejects localhost/non-http(s) URLs with error 53111,
// so in that case we return undefined and the statusCallback option is omitted.
function statusCallbackUrl() {
  const base = (process.env.BASE_URL || '').replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(base)) return undefined;
  if (/^https?:\/\/(localhost|127\.|0\.0\.0\.0|\[::1\])/i.test(base)) return undefined;
  return `${base}/api/notifications/status-callback`;
}

async function sendText(phone, message) {
  assertConfigured();
  const to = toWhatsAppAddress(phone);
  if (!to) throw new Error(`Invalid phone number: ${phone}`);

  return getClient().messages.create({ from: FROM, to, body: message, statusCallback: statusCallbackUrl() });
}

async function sendTemplate(phone, { contentSid, contentVariables }) {
  assertConfigured();
  const to = toWhatsAppAddress(phone);
  if (!to) throw new Error(`Invalid phone number: ${phone}`);
  if (!contentSid) throw new Error('sendTemplate requires contentSid');

  return getClient().messages.create({
    from: FROM,
    to,
    contentSid,
    contentVariables: JSON.stringify(contentVariables || {}),
    statusCallback: statusCallbackUrl()
  });
}

async function sendDocument(phone, { mediaUrl, caption, fileName }) {
  assertConfigured();
  const to = toWhatsAppAddress(phone);
  if (!to) throw new Error(`Invalid phone number: ${phone}`);
  if (!mediaUrl) throw new Error('sendDocument requires mediaUrl');

  return getClient().messages.create({
    from: FROM,
    to,
    body: caption || fileName || '',
    mediaUrl: [mediaUrl],
    statusCallback: statusCallbackUrl()
  });
}

module.exports = { sendText, sendDocument, sendTemplate, toWhatsAppAddress };
