const PDFDocument = require('pdfkit');

// A one-page receipt for advance money taken or refunded, streamed straight to the response.
function sendAdvanceReceipt(res, entry, patient) {
  const refund = entry.type === 'Refund';
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${entry.receiptNo}.pdf"`);
  const doc = new PDFDocument({ size: 'A5', margin: 40 });
  doc.pipe(res);
  doc.font('Times-Bold').fontSize(18).text('Nexo Smart Tech', { align: 'center' });
  doc.font('Helvetica').fontSize(8.5).text('Venkittampalayam (A. Pudur), Adamangalam, Tamil Nadu 606901 | Phone: 082707 61766', { align: 'center' });
  doc.moveDown(1).font('Helvetica-Bold').fontSize(12).text(refund ? 'ADVANCE REFUND VOUCHER' : 'ADVANCE RECEIPT', { align: 'center' });
  doc.moveDown(1);
  [
    ['Receipt No', entry.receiptNo],
    ['Date', new Date(entry.createdAt).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' })],
    ['Patient', `${patient?.name || 'N/A'}${patient?.patientId ? ` (${patient.patientId})` : ''}`],
    [refund ? 'Amount refunded' : 'Amount received', `Rs. ${entry.amount.toFixed(2)}`],
    ['Payment type', entry.mode],
    [refund ? 'Reason' : 'Note', entry.note || '-'],
    [refund ? 'Refunded by' : 'Received by', entry.byName || '-']
  ].forEach(([label, value]) => {
    const y = doc.y;
    doc.font('Helvetica').fontSize(10).text(label, 40, y, { width: 110 });
    doc.font('Helvetica-Bold').text(value, 155, y, { width: 225 });
    doc.moveDown(0.6);
  });
  doc.moveDown(3).font('Helvetica').fontSize(9).text(refund ? 'Signature of patient / relative' : 'Authorised signatory', 40, doc.y, { align: 'right', width: 340 });
  doc.end();
}

module.exports = { sendAdvanceReceipt };
