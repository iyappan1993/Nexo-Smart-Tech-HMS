import { formatDate } from '../utils/date';

export default function PersonalBankDetailsView({ gender, dob, aadhar, pan, bankDetails }) {
  const bank = bankDetails || {};
  const hasBank = bank.accountHolderName || bank.accountNumber || bank.ifsc || bank.bankName;

  return (
    <>
      <div><span className="detail-label">Gender</span><span>{gender || '-'}</span></div>
      <div><span className="detail-label">Date of Birth</span><span>{dob ? formatDate(dob) : '-'}</span></div>
      <div><span className="detail-label">Aadhar Number</span><span>{aadhar || '-'}</span></div>
      <div><span className="detail-label">PAN Number</span><span>{pan || '-'}</span></div>
      <div><span className="detail-label">Bank Account</span><span>{hasBank ? `${bank.accountHolderName || '-'} · ${bank.accountNumber || '-'}` : '-'}</span></div>
      {hasBank && (
        <div><span className="detail-label">IFSC / Bank</span><span>{bank.ifsc || '-'} · {bank.bankName || '-'}</span></div>
      )}
    </>
  );
}
