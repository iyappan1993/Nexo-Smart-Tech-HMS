const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { awaitingInsurer, patientDue } = require('./billMoney');
const PDFDocument = require('pdfkit');

const INVOICE_DIR = path.join(__dirname, '..', 'public', 'invoices');
if (!fs.existsSync(INVOICE_DIR)) fs.mkdirSync(INVOICE_DIR, { recursive: true });

const PAGE_BG = '#123a6b';
const HEADER_INK = '#ffffff';
const HEADER_MUTED = '#c7d6ec';
const HEADER_FAINT = '#9fb0cf';
const HEADER_ACCENT = '#ffffff';

const INK = '#15302b';
const MUTED = '#61706b';
const FAINT = '#8b9793';
const ACCENT = '#123a6b';
const WASH = '#e4efea';
const RULE = '#d5d8d2';
const RULE_FIRM = '#a9b2ae';

const PAGE_MARGIN = 40;
const PAGE_WIDTH = 595.28; // A4 pt
const CONTENT_LEFT = PAGE_MARGIN;
const CONTENT_RIGHT = PAGE_WIDTH - PAGE_MARGIN;
const CONTENT_WIDTH = CONTENT_RIGHT - CONTENT_LEFT;

const money = (n) => `Rs. ${parseFloat(n || 0).toFixed(2)}`;

// Indian numbering (thousand / lakh / crore) — used only for the "amount in
// words" line, derived from invoice.total; no new data is required.
const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
  'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function threeDigitsToWords(n) {
  let out = '';
  if (n >= 100) {
    out += `${ONES[Math.floor(n / 100)]} Hundred`;
    n %= 100;
    if (n) out += ' ';
  }
  if (n >= 20) {
    out += TENS[Math.floor(n / 10)];
    if (n % 10) out += `-${ONES[n % 10]}`;
  } else if (n > 0) {
    out += ONES[n];
  }
  return out;
}

function numberToIndianWords(value) {
  let n = Math.round(Math.abs(value));
  if (n === 0) return 'Zero';
  const parts = [];
  const crore = Math.floor(n / 10000000); n %= 10000000;
  const lakh = Math.floor(n / 100000); n %= 100000;
  const thousand = Math.floor(n / 1000); n %= 1000;
  const rest = n;
  if (crore) parts.push(`${threeDigitsToWords(crore)} Crore`);
  if (lakh) parts.push(`${threeDigitsToWords(lakh)} Lakh`);
  if (thousand) parts.push(`${threeDigitsToWords(thousand)} Thousand`);
  if (rest) parts.push(threeDigitsToWords(rest));
  return parts.join(' ');
}

const amountInWords = (value) => `Rupees ${numberToIndianWords(value)} Only`;

// The file is served without a login (WhatsApp has to fetch it), so its name must not be guessable.
const fileToken = (invoice) => crypto.createHmac('sha256', process.env.JWT_SECRET).update(String(invoice._id)).digest('hex').slice(0, 24);

async function generateInvoicePdf(invoice, patient) {
  const fileName = `${invoice.invoiceNo}-${fileToken(invoice)}.pdf`;
  const paid = invoice.status === 'Paid';
  const cancelled = invoice.status === 'Cancelled';
  const filePath = path.join(INVOICE_DIR, fileName);

  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({ margin: PAGE_MARGIN, size: 'A4' });
      const stream = fs.createWriteStream(filePath);
      doc.pipe(stream);

      // ---------------------------------------------------------- masthead
      // Every position below is an explicit x/y so the hospital block on the
      // left and the INVOICE block on the right never fight over the cursor.
      const headTop = PAGE_MARGIN;
      const ruleY = headTop + 88;

      // Blue band covers only the masthead, down to the first rule below it.
      doc.rect(0, 0, PAGE_WIDTH, ruleY).fill(PAGE_BG);

      doc.fillColor(HEADER_INK).font('Times-Bold').fontSize(22)
        .text('Nexo Smart Tech', CONTENT_LEFT, headTop, { width: 320 });

      doc.fillColor(HEADER_ACCENT).font('Helvetica-Bold').fontSize(7.5)
        .text('M U L T I S P E C I A L T Y   C A R E',
          CONTENT_LEFT, headTop + 26, { width: 320 });

      doc.fillColor(HEADER_MUTED).font('Helvetica').fontSize(9)
        .text('Ganesh Nagar, Old Seenivasa Theatre', CONTENT_LEFT, headTop + 42, { width: 320 })
        .text('Venkittampalayam (A. Pudur), Adamangalam', CONTENT_LEFT, headTop + 54, { width: 320 })
        .text('Tamil Nadu — 606901  |  Phone: 082707 61766', CONTENT_LEFT, headTop + 66, { width: 320 });

      doc.moveTo(CONTENT_LEFT, ruleY).lineTo(CONTENT_RIGHT, ruleY).lineWidth(1.5).stroke(INK);

      // ---------------------------------------------------------- patient / invoice details
      const patientTop = ruleY + 16;
      const detailsColGap = 24;
      const detailsColWidth = (CONTENT_WIDTH - detailsColGap) / 2;
      const detailsCol1 = CONTENT_LEFT;
      const detailsCol2 = detailsCol1 + detailsColWidth + detailsColGap;
      const labelWidth = 90;

      const detailsCols = [
        {
          x: detailsCol1,
          heading: 'PATIENT DETAILS',
          rows: [
            ['Patient Name', patient?.name || 'N/A'],
            ['Patient ID', patient?.patientId || 'N/A'],
            ['Age', patient?.age != null ? `${patient.age} Years` : 'N/A'],
            ['Gender', patient?.gender || 'N/A'],
            ['Contact No', patient?.primaryPhone || 'N/A'],
          ],
        },
        {
          x: detailsCol2,
          heading: 'INVOICE DETAILS',
          rows: [
            ['Invoice No', invoice.invoiceNo],
            ['Invoice Date', new Date(invoice.createdAt).toLocaleDateString('en-GB')],
            ...(paid || cancelled ? [] : [['Due Date', new Date(new Date(invoice.createdAt).getTime() + 7 * 24 * 60 * 60 * 1000).toLocaleDateString('en-GB')]]),
            ...(paid && invoice.paidAt ? [['Paid On', new Date(invoice.paidAt).toLocaleDateString('en-GB')]] : []),
            ['Status', invoice.status.toUpperCase()],
            ...(invoice.paymentMode ? [['Payment Type', invoice.paymentMode]] : []),
          ],
        },
      ];

      let detailsBottom = patientTop;
      detailsCols.forEach(({ x, heading, rows }) => {
        doc.fillColor(ACCENT).font('Helvetica-Bold').fontSize(7.5)
          .text(heading, x, patientTop, { characterSpacing: 0.4 });

        let rowY = patientTop + 22;
        rows.forEach(([label, value]) => {
          doc.fillColor(MUTED).font('Helvetica').fontSize(9)
            .text(`${label} :`, x, rowY, { width: labelWidth });
          doc.fillColor(INK).font('Helvetica-Bold').fontSize(9)
            .text(value, x + labelWidth, rowY, { width: detailsColWidth - labelWidth });
          rowY += 15;
        });
        detailsBottom = Math.max(detailsBottom, rowY);
      });

      const patientBottom = detailsBottom + 6;

      // ---------------------------------------------------------- items table
      // AMOUNT_LEFT is the single right-hand column every amount in this
      // document — line items AND the summary below — aligns to.
      const SNO_LEFT = CONTENT_LEFT;
      const SNO_WIDTH = 30;
      const AMOUNT_COL_WIDTH = 110;
      const RATE_COL_WIDTH = 90;
      const QTY_COL_WIDTH = 50;
      const AMOUNT_LEFT = CONTENT_RIGHT - AMOUNT_COL_WIDTH;
      const RATE_LEFT = AMOUNT_LEFT - RATE_COL_WIDTH;
      const QTY_LEFT = RATE_LEFT - QTY_COL_WIDTH;
      const DESC_LEFT = SNO_LEFT + SNO_WIDTH;
      const DESC_WIDTH = QTY_LEFT - DESC_LEFT - 10;

      let y = patientBottom + 18;
      const rowHeight = 22;

      doc.rect(CONTENT_LEFT, y, CONTENT_WIDTH, rowHeight).fill(WASH);
      doc.fillColor(INK).font('Helvetica-Bold').fontSize(8)
        .text('S.NO', SNO_LEFT + 8, y + 7, { width: SNO_WIDTH, characterSpacing: 0.4 })
        .text('DESCRIPTION', DESC_LEFT + 8, y + 7, { width: DESC_WIDTH, characterSpacing: 0.4 })
        .text('QTY', QTY_LEFT, y + 7, { width: QTY_COL_WIDTH - 8, align: 'right', characterSpacing: 0.4 })
        .text('RATE', RATE_LEFT, y + 7, { width: RATE_COL_WIDTH - 8, align: 'right', characterSpacing: 0.4 })
        .text('AMOUNT', AMOUNT_LEFT, y + 7, { width: AMOUNT_COL_WIDTH - 8, align: 'right', characterSpacing: 0.4 });
      doc.moveTo(CONTENT_LEFT, y).lineTo(CONTENT_RIGHT, y).lineWidth(1).stroke(RULE_FIRM);
      y += rowHeight;
      doc.moveTo(CONTENT_LEFT, y).lineTo(CONTENT_RIGHT, y).lineWidth(1).stroke(RULE_FIRM);

      const items = invoice.items && invoice.items.length ? invoice.items : [{ description: 'Service', amount: 0 }];
      items.forEach((item, index) => {
        const desc = (item.description || 'Service').replace(/Dr\. Dr\.\s*/g, 'Dr. ');
        const qty = item.quantity || 1;
        const rate = item.amount / qty;
        const textHeight = doc.font('Helvetica').fontSize(9.5).heightOfString(desc, { width: DESC_WIDTH });
        const thisRowHeight = Math.max(rowHeight, textHeight + 10);

        doc.fillColor(INK).font('Helvetica').fontSize(9.5)
          .text(String(index + 1), SNO_LEFT + 8, y + 6, { width: SNO_WIDTH })
          .text(desc, DESC_LEFT + 8, y + 6, { width: DESC_WIDTH })
          .text(String(qty), QTY_LEFT, y + 6, { width: QTY_COL_WIDTH - 8, align: 'right' })
          .text(money(rate), RATE_LEFT, y + 6, { width: RATE_COL_WIDTH - 8, align: 'right' })
          .text(money(item.amount), AMOUNT_LEFT, y + 6, { width: AMOUNT_COL_WIDTH - 8, align: 'right' });

        y += thisRowHeight;
        doc.moveTo(CONTENT_LEFT, y).lineTo(CONTENT_RIGHT, y).lineWidth(0.5).stroke(RULE);
      });

      // ---------------------------------------------------------- summary
      // Each summary row's value shares AMOUNT_LEFT/AMOUNT_COL_WIDTH with the
      // item rows above, so every figure in the document lines up in one column.
      y += 8;
      const summaryRows = [['Subtotal', invoice.subtotal]];
      if (invoice.tax > 0) summaryRows.push(['Tax', invoice.tax]);
      if (invoice.discount > 0) summaryRows.push(['Discount', -invoice.discount]);
      // An unpaid bill shows what has been received or approved and asks the patient only for the rest.
      const insured = cancelled ? 0 : invoice.insurancePaid || 0;
      let amountShown = invoice.total;
      if (paid && insured > 0) summaryRows.push(['Includes paid by insurance', insured]);
      if (paid && invoice.advanceUsed > 0) summaryRows.push(['Includes paid from advance', invoice.advanceUsed]);
      if (!paid && !cancelled) {
        const less = [['Paid by patient', invoice.partPaid], ['Paid from advance', invoice.advanceUsed], ['Paid by insurance', insured], ['Awaiting insurer', awaitingInsurer(invoice)]]
          .filter(([, value]) => value > 0);
        if (less.length) {
          summaryRows.push(['Bill total', invoice.total], ...less.map(([label, value]) => [label, -value]));
          amountShown = patientDue(invoice);
        }
      }

      summaryRows.forEach(([label, value]) => {
        doc.fillColor(MUTED).font('Helvetica').fontSize(9.5)
          .text(label, DESC_LEFT, y, { width: DESC_WIDTH, align: 'right' });
        doc.fillColor(INK).font('Helvetica').fontSize(9.5)
          .text(money(value), AMOUNT_LEFT, y, { width: AMOUNT_COL_WIDTH - 8, align: 'right' });
        y += 16;
      });

      y += 4;
      const totalBoxHeight = 30;
      doc.rect(CONTENT_LEFT, y, CONTENT_WIDTH, totalBoxHeight).fill(ACCENT);
      doc.fillColor('white').font('Helvetica-Bold').fontSize(11)
        .text(paid ? 'AMOUNT PAID' : cancelled ? 'CANCELLED - NOTHING DUE' : 'TOTAL AMOUNT DUE', DESC_LEFT + 8, y + 9, { width: DESC_WIDTH - 8, align: 'right' })
        .text(money(amountShown), AMOUNT_LEFT, y + 9, { width: AMOUNT_COL_WIDTH - 8, align: 'right' });
      y += totalBoxHeight;

      // amount in words — a small strip like a bank cheque, derived from the
      // same invoice.total already shown above, no extra data needed.
      y += 10;
      const wordsHeight = 30;
      doc.rect(CONTENT_LEFT, y, CONTENT_WIDTH, wordsHeight).fill(WASH);
      doc.fillColor(FAINT).font('Helvetica-Bold').fontSize(7)
        .text('AMOUNT IN WORDS', CONTENT_LEFT + 10, y + 6, { characterSpacing: 0.4 });
      doc.fillColor(INK).font('Times-Bold').fontSize(10.5)
        .text(amountInWords(amountShown), CONTENT_LEFT + 10, y + 17, { width: CONTENT_WIDTH - 20 });
      y += wordsHeight;

      // ---------------------------------------------------------- footer
      y += 26;
      doc.moveTo(CONTENT_LEFT, y).lineTo(CONTENT_RIGHT, y).lineWidth(0.75).stroke(RULE);
      y += 12;
      doc.fillColor(FAINT).font('Helvetica-Oblique').fontSize(8)
        .text('Computer-generated invoice — valid without signature.', CONTENT_LEFT, y, { width: 320 })
        .text('For queries: 082707 61766  |  billing@nexosmarttech.com', CONTENT_LEFT, y + 12, { width: 320 });

      doc.fillColor(MUTED).font('Helvetica').fontSize(8.5)
        .text('For Nexo Smart Tech — Authorised Signatory', CONTENT_LEFT, y + 34, { width: CONTENT_WIDTH, align: 'right' });
      doc.moveTo(CONTENT_RIGHT - 175, y + 30).lineTo(CONTENT_RIGHT, y + 30).lineWidth(0.75).stroke(RULE_FIRM);
      y += 56;

      // ---------------------------------------------------------- info strip
      // Three equal columns: hospital address, contact info, and a notice —
      // each with a short accent underline beneath its heading.
      y += 12;
      doc.moveTo(CONTENT_LEFT, y).lineTo(CONTENT_RIGHT, y).lineWidth(0.75).stroke(RULE);
      y += 18;

      const colGap = 24;
      const colWidth = (CONTENT_WIDTH - colGap * 2) / 3;
      const col1 = CONTENT_LEFT;
      const col2 = col1 + colWidth + colGap;
      const col3 = col2 + colWidth + colGap;

      const infoCols = [
        {
          x: col1,
          heading: 'HOSPITAL ADDRESS',
          lines: ['Ganesh Nagar, Old Seenivasa Theatre', 'Venkittampalayam, A.Pudur', 'Adamangalam, Tamil Nadu 606901'],
        },
        {
          x: col2,
          heading: 'CONTACT INFORMATION',
          lines: [
            { label: 'Phone: ', value: '082707 61766' },
            { label: 'Email: ', value: 'billing@nexosmarttech.com' },
            { label: 'Working Hours: ', value: '24/7 Emergency' },
          ],
        },
        {
          x: col3,
          heading: 'IMPORTANT NOTICE',
          lines: [paid
            ? 'This invoice is issued by Nexo Smart Tech and is valid as proof of payment for the items listed.'
            : cancelled ? 'This invoice has been cancelled and is not payable.' : 'Payment is pending. This invoice is not a receipt.'],
        },
      ];

      infoCols.forEach(({ x, heading, lines: colLines }) => {
        doc.fillColor(ACCENT).font('Helvetica-Bold').fontSize(8.5)
          .text(heading, x, y, { width: colWidth, characterSpacing: 0.3 });
        const headingWidth = doc.font('Helvetica-Bold').fontSize(8.5).widthOfString(heading);
        doc.moveTo(x, y + 13).lineTo(x + headingWidth, y + 13).lineWidth(1.5).stroke(ACCENT);

        let lineY = y + 20;
        colLines.forEach((line) => {
          if (typeof line === 'string') {
            const h = doc.font('Helvetica').fontSize(8.5).heightOfString(line, { width: colWidth });
            doc.fillColor(MUTED).font('Helvetica').fontSize(8.5)
              .text(line, x, lineY, { width: colWidth, lineGap: 3 });
            lineY += h + 3;
          } else {
            doc.fillColor(INK).font('Helvetica-Bold').fontSize(8.5)
              .text(line.label, x, lineY, { width: colWidth, continued: true })
              .fillColor(MUTED).font('Helvetica')
              .text(line.value);
            lineY += 13;
          }
        });
      });

      doc.end();

      stream.on('finish', () => {
        resolve({ fileName, filePath, relativePath: `/invoices/${fileName}` });
      });

      stream.on('error', reject);
      doc.on('error', reject);

    } catch (error) {
      reject(error);
    }
  });
}

module.exports = { generateInvoicePdf };
