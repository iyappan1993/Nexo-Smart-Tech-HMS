const express = require('express');
const { DEFAULT_PAGE_SIZE } = require('../config/pagination');
const Notification = require('../models/Notification');
const { auth } = require('../middleware/auth');
const { logAndSend } = require('../utils/notify');

const router = express.Router();

const STATUS_MAP = {
  queued: 'Queued',
  accepted: 'Queued',
  sending: 'Queued',
  sent: 'Sent',
  delivered: 'Delivered',
  read: 'Read',
  undelivered: 'Undelivered',
  failed: 'Failed'
};

// Twilio webhook: no auth (Twilio can't send our JWT), so this must be registered
// before router.use(auth) below. Twilio POSTs form-urlencoded, not JSON.
// Only works if BASE_URL is a public address Twilio can actually reach.
router.post('/status-callback', express.urlencoded({ extended: false }), async (req, res) => {
  const { MessageSid, MessageStatus, ErrorMessage, ErrorCode } = req.body;
  if (!MessageSid || !MessageStatus) return res.sendStatus(200);

  const status = STATUS_MAP[MessageStatus.toLowerCase()];
  if (!status) return res.sendStatus(200);

  const update = { status };
  if (status === 'Delivered') update.deliveredAt = new Date();
  if (status === 'Read') update.readAt = new Date();
  if (status === 'Failed' || status === 'Undelivered') {
    update.failureReason = ErrorMessage || (ErrorCode ? `Twilio error ${ErrorCode}` : 'Delivery failed');
  }

  await Notification.updateOne({ messageId: MessageSid }, update);
  res.sendStatus(200);
});

router.use(auth);

router.get('/stats', async (req, res) => {
  const [totalSent, delivered, read, failed] = await Promise.all([
    Notification.countDocuments({}),
    Notification.countDocuments({ status: { $in: ['Delivered', 'Read'] } }),
    Notification.countDocuments({ status: 'Read' }),
    Notification.countDocuments({ status: { $in: ['Failed', 'Undelivered'] } })
  ]);

  res.json({ totalSent, delivered, read, failed });
});

router.get('/', async (req, res) => {
  const { type } = req.query;
  const query = {};
  if (type) query.type = type;

  if (!req.query.page && !req.query.limit) {
    const notifications = await Notification.find(query).sort({ createdAt: -1 });
    return res.json(notifications);
  }

  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.max(1, parseInt(req.query.limit, 10) || DEFAULT_PAGE_SIZE);

  const total = await Notification.countDocuments(query);
  const notifications = await Notification.find(query)
    .sort({ createdAt: -1 })
    .skip((page - 1) * limit)
    .limit(limit);

  res.json({ data: notifications, total, page, pages: Math.max(1, Math.ceil(total / limit)) });
});

// Sends a WhatsApp message via WaAPI and logs the attempt regardless of outcome.
router.post('/', async (req, res) => {
  const { recipientName, recipientPhone, type, message } = req.body;
  if (!recipientName || !recipientPhone || !message) {
    return res.status(400).json({ message: 'recipientName, recipientPhone and message are required' });
  }

  const notification = await logAndSend({ recipientName, recipientPhone, type: type || 'General', message });
  res.status(201).json(notification);
});

router.delete('/:id', async (req, res) => {
  const notification = await Notification.findByIdAndDelete(req.params.id);
  if (!notification) return res.status(404).json({ message: 'Notification not found' });

  res.json({ message: 'Notification removed' });
});

module.exports = router;
