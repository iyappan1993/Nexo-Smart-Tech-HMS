import Select from '../components/Select.jsx';
import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import api from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import BackButton from '../components/BackButton';
import DetailPanel from '../components/DetailPanel';
import AvatarUpload from '../components/AvatarUpload';
import PersonalBankFields from '../components/PersonalBankFields';
import LoginCredentialsFields from '../components/LoginCredentialsFields';
import LanguagesSelect from '../components/LanguagesSelect';
import { validateUserForm } from '../utils/validators';
import { formatDate } from '../utils/date';
import Breadcrumb from '../components/Breadcrumb';

const emptyForm = {
  username: '', email: '', password: '', name: '', role: 'admin', qualification: '', avatar: '',
  gender: '', maritalStatus: '', languagesSpoken: '', dob: '', aadhar: '', pan: '', experienceYears: '',
  bankDetails: { accountHolderName: '', accountNumber: '', ifsc: '', bankName: '' }
};
const maritalStatuses = ['Single', 'Married', 'Divorced', 'Widowed'];

export default function UserDetail() {
  const { id } = useParams();
  const toast = useToast();
  const { user: me, updateUser } = useAuth();
  const [detailUser, setDetailUser] = useState(null);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const load = () => api.get(`/users/${id}`).then((res) => setDetailUser(res.data));

  useEffect(() => {
    load();
  }, [id]);

  const startEdit = () => {
    setForm({
      username: detailUser.username,
      email: detailUser.email || '',
      password: detailUser.password || "",
      name: detailUser.name,
      role: detailUser.role,
      qualification: detailUser.qualification || '',
      avatar: detailUser.avatar || '',
      gender: detailUser.gender || '',
      maritalStatus: detailUser.maritalStatus || '',
      languagesSpoken: detailUser.languagesSpoken || '',
      dob: detailUser.dob ? detailUser.dob.slice(0, 10) : '',
      aadhar: detailUser.aadhar || '',
      pan: detailUser.pan || '',
      experienceYears: detailUser.experienceYears ?? '',
      bankDetails: { accountHolderName: '', accountNumber: '', ifsc: '', bankName: '', ...(detailUser.bankDetails || {}) }
    });
    setError('');
    setEditing(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const validationError = validateUserForm(form);
    if (validationError) {
      setError(validationError);
      toast(validationError, 'error');
      return;
    }
    setError('');
    setSaving(true);
    try {
      const payload = {
        username: form.username,
        email: form.email,
        name: form.name,
        role: form.role,
        qualification: form.qualification,
        avatar: form.avatar,
        gender: form.gender,
        maritalStatus: form.maritalStatus,
        languagesSpoken: form.languagesSpoken,
        dob: form.dob,
        aadhar: form.aadhar,
        pan: form.pan,
        experienceYears: form.experienceYears,
        bankDetails: form.bankDetails
      };
      if (form.password) payload.password = form.password;
      const { data } = await api.put(`/users/${id}`, payload);
      if (id === me.id) updateUser({ name: data.name, avatar: data.avatar, role: data.role });
      setEditing(false);
      load();
      toast('User updated successfully');
    } catch (err) {
      const message = err.response?.data?.message || 'Failed to update user';
      setError(message);
      toast(message, 'error');
    } finally {
      setSaving(false);
    }
  };

  if (!detailUser) return <div className="page">Loading...</div>;

  const bank = detailUser.bankDetails || {};

  return (
    <div className="page">
      <Breadcrumb items={[{ label: 'Facility Users' }, { label: 'Admins', to: '/users' }, { label: 'Member Summary' }]} />
      <BackButton />
      <h2 className="detail-page-title">Member Summary</h2>

      {!editing ? (
        <>
          <div className="detail-identity">
            <div className="doctor-avatar" style={{ width: 64, height: 64, fontSize: 22, overflow: 'hidden', margin: 0 }}>
              {detailUser.avatar
                ? <img src={detailUser.avatar} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                : detailUser.name.split(' ').map((w) => w[0]).filter(Boolean).slice(0, 2).join('').toUpperCase()}
            </div>
            <div>
              <div className="detail-identity-name">{detailUser.name}</div>
              <div className="doctor-dept" style={{ textTransform: 'capitalize' }}>{detailUser.role}</div>
            </div>
          </div>

          <DetailPanel
            title="Personal Info"
            onEdit={startEdit}
            fields={[
              { label: 'Username', value: detailUser.username },
              { label: 'Email ID', value: detailUser.email },
              { label: 'Role', value: detailUser.role },
              { label: 'Qualification', value: detailUser.qualification },
              { label: 'Years of Experience', value: detailUser.experienceYears != null ? `${detailUser.experienceYears} yrs` : '' },
              { label: 'Gender', value: detailUser.gender },
              { label: 'Marital Status', value: detailUser.maritalStatus },
              { label: 'Languages Spoken', value: detailUser.languagesSpoken },
              { label: 'Date of Birth', value: detailUser.dob ? formatDate(detailUser.dob) : '' },
              { label: 'Aadhar Number', value: detailUser.aadhar },
              { label: 'PAN Number', value: detailUser.pan },
              { label: 'Bank Account Holder', value: bank.accountHolderName },
              { label: 'Bank Account Number', value: bank.accountNumber },
              { label: 'IFSC Code', value: bank.ifsc },
              { label: 'Bank Name', value: bank.bankName }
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
              <label>Email</label>
              <input required type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </div>
            <div>
              <label>Qualification</label>
              <input required value={form.qualification} onChange={(e) => setForm({ ...form, qualification: e.target.value })} placeholder="e.g. MBA Healthcare Management" />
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
          <LoginCredentialsFields form={form} setForm={setForm} isEdit />
          <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
            <button className="btn btn-primary" type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save Changes'}</button>
            <button className="btn btn-outline" type="button" onClick={() => setEditing(false)}>Cancel</button>
          </div>
        </form>
      )}
    </div>
  );
}
