import Select from '../components/Select.jsx';
import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import api from '../api/axios';
import { useToast } from '../context/ToastContext';
import { useAuth } from '../context/AuthContext';
import BackButton from '../components/BackButton';
import DetailPanel from '../components/DetailPanel';
import AvatarUpload from '../components/AvatarUpload';
import PersonalBankFields from '../components/PersonalBankFields';
import LanguagesSelect from '../components/LanguagesSelect';
import LoginCredentialsFields from '../components/LoginCredentialsFields';
import { validateNurseForm, validateLoginCredentials } from '../utils/validators';
import { formatDate } from '../utils/date';
import Breadcrumb from '../components/Breadcrumb';

const departments = ['General Medicine', 'Cardiology', 'Orthopedics', 'Pediatrics', 'Gynecology', 'ENT', 'Dermatology'];
const shifts = ['Morning', 'Evening', 'Night'];
const maritalStatuses = ['Single', 'Married', 'Divorced', 'Widowed'];
const emptyForm = {
  username: '', password: '',
  name: '', department: 'General Medicine', shift: 'Morning', wardAssigned: '', qualification: '', phone: '', email: '', avatar: '',
  gender: '', maritalStatus: '', languagesSpoken: '', dob: '', aadhar: '', pan: '', experienceYears: '',
  bankDetails: { accountHolderName: '', accountNumber: '', ifsc: '', bankName: '' }
};

export default function NurseDetail() {
  const { id } = useParams();
  const toast = useToast();
  const { user } = useAuth();
  const [nurse, setNurse] = useState(null);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const load = () => api.get(`/nurses/${id}`).then((res) => setNurse(res.data));

  useEffect(() => {
    load();
  }, [id]);

  const startEdit = () => {
    setForm({
      username: nurse.username || '',
      password: nurse.password || "",
      name: nurse.name,
      department: nurse.department,
      shift: nurse.shift,
      wardAssigned: nurse.wardAssigned || '',
      qualification: nurse.qualification || '',
      phone: nurse.phone || '',
      email: nurse.email || '',
      avatar: nurse.avatar || '',
      gender: nurse.gender || '',
      maritalStatus: nurse.maritalStatus || '',
      languagesSpoken: nurse.languagesSpoken || '',
      dob: nurse.dob ? nurse.dob.slice(0, 10) : '',
      aadhar: nurse.aadhar || '',
      pan: nurse.pan || '',
      experienceYears: nurse.experienceYears ?? '',
      bankDetails: { accountHolderName: '', accountNumber: '', ifsc: '', bankName: '', ...(nurse.bankDetails || {}) }
    });
    setError('');
    setEditing(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const validationError = validateNurseForm(form) || validateLoginCredentials(form, { isCreate: !nurse.username });
    if (validationError) {
      setError(validationError);
      toast(validationError, 'error');
      return;
    }
    setError('');
    setSaving(true);
    try {
      await api.put(`/nurses/${id}`, form);
      setEditing(false);
      load();
      toast('Nurse updated successfully');
    } catch (err) {
      const message = err.response?.data?.message || 'Failed to update nurse';
      setError(message);
      toast(message, 'error');
    } finally {
      setSaving(false);
    }
  };

  if (!nurse) return <div className="page">Loading...</div>;

  const bank = nurse.bankDetails || {};

  return (
    <div className="page">
      <Breadcrumb items={[{ label: 'Facility Users' }, { label: 'Nurses', to: '/nurses' }, { label: 'Member Summary' }]} />
      <BackButton />
      <h2 className="detail-page-title">Member Summary</h2>

      {!editing ? (
        <>
          <div className="detail-identity">
            <div className="doctor-avatar" style={{ width: 64, height: 64, fontSize: 22, overflow: 'hidden', margin: 0 }}>
              {nurse.avatar
                ? <img src={nurse.avatar} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                : nurse.name.split(' ').map((w) => w[0]).filter(Boolean).slice(0, 2).join('').toUpperCase()}
            </div>
            <div>
              <div className="detail-identity-name">{nurse.name}</div>
              <div className="doctor-dept">{nurse.department}</div>
            </div>
          </div>

          <DetailPanel
            title="Personal Info"
            onEdit={user?.role === 'admin' ? startEdit : undefined}
            fields={[
              { label: 'Department', value: nurse.department },
              { label: 'Shift', value: nurse.shift },
              { label: 'Ward Assigned', value: nurse.wardAssigned },
              { label: 'Qualification', value: nurse.qualification },
              { label: 'Phone', value: nurse.phone },
              { label: 'Email', value: nurse.email },
              { label: 'Username', value: nurse.username },
              { label: 'Years of Experience', value: nurse.experienceYears != null ? `${nurse.experienceYears} yrs` : '' },
              { label: 'Gender', value: nurse.gender },
              { label: 'Marital Status', value: nurse.maritalStatus },
              { label: 'Languages Spoken', value: nurse.languagesSpoken },
              { label: 'Date of Birth', value: nurse.dob ? formatDate(nurse.dob) : '' },
              ...(user?.role === 'admin' ? [
                { label: 'Aadhar Number', value: nurse.aadhar },
                { label: 'PAN Number', value: nurse.pan },
                { label: 'Bank Account Holder', value: bank.accountHolderName },
                { label: 'Bank Account Number', value: bank.accountNumber },
                { label: 'IFSC Code', value: bank.ifsc },
                { label: 'Bank Name', value: bank.bankName }
              ] : []),
              { label: 'Joined', value: formatDate(nurse.createdAt) }
            ]}
          />
        </>
      ) : (
        <form className="card-form" style={{ marginTop: 24, maxWidth: 760 }} onSubmit={handleSubmit}>
          {error && <div className="alert-error">{error}</div>}
          <label>Profile Picture</label>
          <AvatarUpload value={form.avatar} onChange={(avatar) => setForm({ ...form, avatar })} name={form.name} />
          <div className="form-grid" style={{ marginTop: 14 }}>
            <div>
              <label>Full Name</label>
              <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </div>
            <div>
              <label>Department</label>
              <Select required value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })}>
                {departments.map((d) => <option key={d}>{d}</option>)}
              </Select>
            </div>
            <div>
              <label>Shift</label>
              <Select required value={form.shift} onChange={(e) => setForm({ ...form, shift: e.target.value })}>
                {shifts.map((s) => <option key={s}>{s}</option>)}
              </Select>
            </div>
            <div>
              <label>Ward Assigned</label>
              <input required value={form.wardAssigned} onChange={(e) => setForm({ ...form, wardAssigned: e.target.value })} />
            </div>
            <div>
              <label>Qualification</label>
              <input required value={form.qualification} onChange={(e) => setForm({ ...form, qualification: e.target.value })} />
            </div>
            <div>
              <label>Phone</label>
              <input
                required
                inputMode="numeric"
                maxLength={10}
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value.replace(/\D/g, '').slice(0, 10) })}
              />
            </div>
            <div>
              <label>Email</label>
              <input required type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </div>
            <div>
              <label>Years of Experience</label>
              <input type="number" min="0" max="60" value={form.experienceYears} onChange={(e) => setForm({ ...form, experienceYears: e.target.value })} />
            </div>
            <div>
              <label>Marital Status</label>
              <Select value={form.maritalStatus} onChange={(e) => setForm({ ...form, maritalStatus: e.target.value })}>
                <option value="">Select marital status</option>
                {maritalStatuses.map((m) => <option key={m}>{m}</option>)}
              </Select>
            </div>
            <div className="span-2">
              <label>Languages Spoken</label>
              <LanguagesSelect value={form.languagesSpoken} onChange={(v) => setForm({ ...form, languagesSpoken: v })} />
            </div>
          </div>
          <PersonalBankFields form={form} setForm={setForm} required />
          <LoginCredentialsFields form={form} setForm={setForm} isEdit={!!nurse.username} />
          <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
            <button className="btn btn-primary" type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save Changes'}</button>
            <button className="btn btn-outline" type="button" onClick={() => setEditing(false)}>Cancel</button>
          </div>
        </form>
      )}
    </div>
  );
}
