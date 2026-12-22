// How money sits on an invoice. The invoice stays the only record of revenue: `insurancePaid`, `partPaid` and
// `advanceUsed` are the parts of `total` already received, so nothing is counted a second time.
const money = (n) => Math.round(Number(n) * 100) / 100;

// Money already received on a bill: from the insurer, from the patient, or out of the patient's advance.
const received = (invoice) => money((invoice.insurancePaid || 0) + (invoice.partPaid || 0) + (invoice.advanceUsed || 0));

// What is still to come in on a bill that is not paid or cancelled.
const balanceDue = (invoice) => money(invoice.total - received(invoice));

// What the insurer has approved on the claim in progress and not yet sent.
const awaitingInsurer = (invoice) => (invoice.openClaimNo ? invoice.claimApproved || 0 : 0);

// The patient's own part of the balance: everything the insurer has not approved.
const patientDue = (invoice) => Math.max(0, money(balanceDue(invoice) - awaitingInsurer(invoice)));

// What the patient can pay on a bill right now. While a claim waits for a decision their share is not known yet.
function payableNow(invoice) {
  if (invoice.status === 'Paid' || invoice.status === 'Cancelled') return 0;
  if (!invoice.openClaimNo) return balanceDue(invoice);
  return invoice.claimApproved ? patientDue(invoice) : 0;
}

// Query parts for updates that must not touch a bill with a claim or with money already on it.
const NO_OPEN_CLAIM = { openClaimNo: { $in: [null, ''] } };
const NONE = { $in: [null, 0] };
const UNTOUCHED = { ...NO_OPEN_CLAIM, insurancePaid: NONE, partPaid: NONE, advanceUsed: NONE };

// Query part that matches a bill only while it holds the same money as the copy that was read.
const sameReceived = (invoice) => ({
  insurancePaid: invoice.insurancePaid || NONE,
  partPaid: invoice.partPaid || NONE,
  advanceUsed: invoice.advanceUsed || NONE
});

// Why a bill must not be changed or cancelled, or '' when it can be.
function insuranceBlock(invoice) {
  if (invoice?.openClaimNo) return `${invoice.invoiceNo} has insurance claim ${invoice.openClaimNo} in progress`;
  if (invoice && received(invoice) > 0) return `${invoice.invoiceNo} has already received a payment`;
  return '';
}

module.exports = { money, received, balanceDue, awaitingInsurer, patientDue, payableNow, insuranceBlock, NO_OPEN_CLAIM, UNTOUCHED, sameReceived };
