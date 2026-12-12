import Select from './Select.jsx';
import DatePicker from './DatePicker.jsx';

export default function PersonalBankFields({ form, setForm, required = false }) {
  const bank = form.bankDetails || {};
  const setBank = (key, value) => setForm((f) => ({ ...f, bankDetails: { ...(f.bankDetails || {}), [key]: value } }));

  return (
    <div className="form-grid" style={{ marginTop: 14 }}>
      <div>
        <label>Gender</label>
        <Select required={required} value={form.gender || ''} onChange={(e) => setForm((f) => ({ ...f, gender: e.target.value }))}>
          <option value="">Select gender</option>
          <option value="Male">Male</option>
          <option value="Female">Female</option>
          <option value="Other">Other</option>
        </Select>
      </div>
      <div>
        <label>Date of Birth</label>
        <DatePicker
          required={required}
          max={new Date().toISOString().slice(0, 10)}
          value={form.dob || ''}
          onChange={(e) => setForm((f) => ({ ...f, dob: e.target.value }))}
        />
      </div>
      <div>
        <label>Aadhar Number</label>
        <input
          required={required}
          maxLength={12}
          value={form.aadhar || ''}
          onChange={(e) => setForm((f) => ({ ...f, aadhar: e.target.value.replace(/\D/g, '') }))}
          placeholder="12-digit Aadhar number"
        />
      </div>
      <div>
        <label>PAN Number</label>
        <input
          required={required}
          maxLength={10}
          style={{ textTransform: 'uppercase' }}
          value={form.pan || ''}
          onChange={(e) => setForm((f) => ({ ...f, pan: e.target.value.toUpperCase() }))}
          placeholder="ABCDE1234F"
        />
      </div>
      <div>
        <label>Bank Account Holder Name</label>
        <input required={required} value={bank.accountHolderName || ''} onChange={(e) => setBank('accountHolderName', e.target.value)} />
      </div>
      <div>
        <label>Bank Account Number</label>
        <input required={required} value={bank.accountNumber || ''} onChange={(e) => setBank('accountNumber', e.target.value)} />
      </div>
      <div>
        <label>IFSC Code</label>
        <input
          required={required}
          style={{ textTransform: 'uppercase' }}
          value={bank.ifsc || ''}
          onChange={(e) => setBank('ifsc', e.target.value.toUpperCase())}
        />
      </div>
      <div className="span-2">
        <label>Bank Name</label>
        <input required={required} value={bank.bankName || ''} onChange={(e) => setBank('bankName', e.target.value)} />
      </div>
    </div>
  );
}
