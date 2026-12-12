const express = require('express');
const fs = require('fs');
const path = require('path');
const Invoice = require('../models/Invoice');
const Patient = require('../models/Patient');
const { auth } = require('../middleware/auth');
const { notifyBilling, notifyInvoicePdf, notifyDischarge } = require('../utils/notify');
const { generateInvoicePdf } = require('../utils/invoicePdf');
const { PAGE_SIZE } = require('../config/pagination');

const router = express.Router();
router.use(auth);

router.get('/', async (req, res) => {
  const { search, status, page = 1, limit = PAGE_SIZE } = req.query;
  const skip = (parseInt(page) - 1) * parseInt(limit);

  const query = {};

  if (search) {
    const searchRegex = { $regex: search, $options: 'i' };
    query.$or = [
      { invoiceNo: searchRegex },
      { 'patientId.name': searchRegex }
    ];
  }

  if (status && status !== 'All' && status !== 'All Status') {
    query.status = status;
  }

  const [invoices, total] = await Promise.all([
    Invoice.find(query)
      .populate('patientId', 'name age gender primaryPhone')
      .populate({ path: 'visitId', select: 'visitNo doctor', populate: { path: 'doctor', select: 'name' } })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit)),
    Invoice.countDocuments(query)
  ]);

  const enriched = invoices.map((inv) => ({
    id: inv.id,
    invoiceNo: inv.invoiceNo,
    patientId: inv.patientId?._id,
    patientName: inv.patientId?.name || 'Unknown',
    visitNo: inv.visitId?.visitNo || '',
    doctorName: inv.visitId?.doctor?.name || '',
    items: inv.items,
    subtotal: inv.subtotal,
    discount: inv.discount,
    tax: inv.tax || 0,
    total: inv.total,
    status: inv.status,
    createdAt: inv.createdAt,
    paidAt: inv.paidAt,
    paymentMode: inv.paymentMode || ''
  }));

  const pages = Math.ceil(total / parseInt(limit));
  res.json({
    data: enriched,
    page: parseInt(page),
    pages,
    total,
    limit: parseInt(limit)
  });
});

router.post('/', async (req, res) => {
  const { patientId, items, discount, tax, subtotal, total } = req.body;
  if (!patientId || !Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ message: 'patientId and at least one item are required' });
  }

  const patient = await Patient.findById(patientId);
  if (!patient) return res.status(404).json({ message: 'Patient not found' });

  const calculatedSubtotal = subtotal || items.reduce((sum, item) => sum + Number(item.amount || 0), 0);
  const discountAmt = Number(discount || 0);
  const taxAmt = Number(tax || 0);
  const calculatedTotal = total || Math.max(calculatedSubtotal + taxAmt - discountAmt, 0);

  const count = await Invoice.countDocuments();
  const invoice = await Invoice.create({
    invoiceNo: `SRH-INV-${String(count + 1).padStart(4, '0')}`,
    patientId,
    items,
    subtotal: calculatedSubtotal,
    discount: discountAmt,
    tax: taxAmt,
    total: calculatedTotal,
    status: 'Unpaid'
  });

  res.status(201).json(invoice);

  notifyBilling({
    patientId: patient._id,
    patientName: patient.name,
    patientPhone: patient.primaryPhone,
    invoiceNo: invoice.invoiceNo,
    total: invoice.total,
    paid: false
  }).catch((err) => console.error('[Notify] billing (generated) failed:', err.message));
});

// GET /api/billing/:id/pdf - Download invoice PDF
router.get('/:id/pdf', async (req, res) => {
  const invoice = await Invoice.findById(req.params.id).populate('patientId', 'name age gender primaryPhone patientId');
  if (!invoice) return res.status(404).json({ message: 'Invoice not found' });

  const patient = invoice.patientId;
  const pdfPath = path.join(__dirname, '..', 'public', 'invoices', `${invoice.invoiceNo}.pdf`);

  // Always rebuilt: invoice numbers can repeat (database reset or changed), so a file saved earlier under this
  // number may belong to another patient. It also keeps the status and patient details current.
  try {
    await generateInvoicePdf(invoice, patient);
  } catch (err) {
    console.error('PDF generation error:', err);
    return res.status(500).json({ message: 'Failed to generate PDF' });
  }

  res.download(pdfPath, `${invoice.invoiceNo}.pdf`);
});

const PAYMENT_MODES = ['Cash', 'Card', 'UPI'];

// PUT /api/billing/:id/pay  body: { paymentMode: 'Cash' | 'Card' | 'UPI', notifyDischarge?: boolean }
router.put('/:id/pay', async (req, res) => {
  const invoice = await Invoice.findById(req.params.id).populate('patientId', 'name patientId primaryPhone age gender');
  if (!invoice) return res.status(404).json({ message: 'Invoice not found' });

  if (invoice.status === 'Cancelled') return res.status(400).json({ message: 'This invoice is cancelled' });

  if (invoice.status === 'Paid') return res.status(400).json({ message: 'This invoice is already paid' });
  if (!PAYMENT_MODES.includes(req.body.paymentMode)) return res.status(400).json({ message: 'Select the payment type: Cash, Card or UPI' });

  invoice.status = 'Paid';
  invoice.paymentMode = req.body.paymentMode;
  invoice.paidAt = new Date();
  await invoice.save();

  res.json(invoice);

  const patient = invoice.patientId;
  if (!patient) return;

  notifyBilling({
    patientId: patient._id,
    patientName: patient.name,
    patientPhone: patient.primaryPhone,
    invoiceNo: invoice.invoiceNo,
    total: invoice.total,
    paid: true
  }).catch((err) => console.error('[Notify] billing (paid) failed:', err.message));

  generateInvoicePdf(invoice, patient)
    .then(({ relativePath }) => {
      const mediaUrl = `${process.env.BASE_URL || 'http://localhost:5000'}${relativePath}`;
      return notifyInvoicePdf({
        patientId: patient._id,
        patientName: patient.name,
        patientPhone: patient.primaryPhone,
        invoiceNo: invoice.invoiceNo,
        mediaUrl
      });
    })
    .catch((err) => console.error('[Notify] invoice PDF failed:', err.message));

  if (req.body.notifyDischarge) {
    notifyDischarge({
      patientId: patient._id,
      patientName: patient.name,
      patientPhone: patient.primaryPhone,
      invoiceNo: invoice.invoiceNo
    }).catch((err) => console.error('[Notify] discharge failed:', err.message));
  }
});

module.exports = router;
