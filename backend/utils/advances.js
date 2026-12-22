const mongoose = require('mongoose');
const PatientAdvance = require('../models/PatientAdvance');
const Invoice = require('../models/Invoice');
const { money } = require('./billMoney');

// Advance money still held, per patient: { [patientId]: { deposited, refunded, used, balance } }.
// With no ids it covers every patient who has ever paid an advance.
async function advanceAccounts(patientIds) {
  const only = patientIds?.map((id) => new mongoose.Types.ObjectId(String(id)));
  const [entries, used] = await Promise.all([
    PatientAdvance.aggregate([
      ...(only ? [{ $match: { patient: { $in: only } } }] : []),
      { $group: { _id: { patient: '$patient', type: '$type' }, amount: { $sum: '$amount' } } }
    ]),
    Invoice.aggregate([
      { $match: { advanceUsed: { $gt: 0 }, ...(only ? { patientId: { $in: only } } : {}) } },
      { $group: { _id: '$patientId', amount: { $sum: '$advanceUsed' } } }
    ])
  ]);
  const accounts = {};
  const of = (id) => (accounts[String(id)] ||= { deposited: 0, refunded: 0, used: 0, balance: 0 });
  entries.forEach(({ _id, amount }) => { of(_id.patient)[_id.type === 'Deposit' ? 'deposited' : 'refunded'] = money(amount); });
  used.forEach(({ _id, amount }) => { of(_id).used = money(amount); });
  Object.values(accounts).forEach((a) => { a.balance = money(a.deposited - a.refunded - a.used); });
  return accounts;
}

const advanceBalance = async (patientId) => (await advanceAccounts([patientId]))[String(patientId)]?.balance || 0;

module.exports = { advanceAccounts, advanceBalance };
