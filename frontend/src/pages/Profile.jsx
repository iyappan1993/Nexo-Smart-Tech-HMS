import { useEffect, useState } from 'react';
import api from '../api/axios';
import { useAuth } from '../context/AuthContext';
import AvatarUpload from '../components/AvatarUpload';
import PersonalBankFields from '../components/PersonalBankFields';
import BackButton from '../components/BackButton';
import { useToast } from '../context/ToastContext';

const emptyForm = {
  name: '', qualification: '', avatar: '', gender: '', dob: '', aadhar: '', pan: '',
  bankDetails: { accountHolderName: '', accountNumber: '', ifsc: '', bankName: '' }
};

export default function Profile() {
  const toast = useToast();
  const { user, updateUser } = useAuth();
  const [form, setForm] = useState(emptyForm);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const [editing, setEditing] = useState(false);

  const loadProfile = () => {
    return api.get('/auth/profile').then((res) => {
      const p = res.data;
      setForm({
        name: p.name,
        qualification: p.qualification || '',
        avatar: p.avatar || '',
        gender: p.gender || '',
        dob: p.dob ? p.dob.slice(0, 10) : '',
        aadhar: p.aadhar || '',
        pan: p.pan || '',
        bankDetails: { accountHolderName: '', accountNumber: '', ifsc: '', bankName: '', ...(p.bankDetails || {}) }
      });
    });
  };

  useEffect(() => { loadProfile(); }, []);

  const cancelEdit = () => {
    setError('');
    setEditing(false);
    loadProfile();
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      const { data } = await api.put('/auth/profile', form);
      updateUser({ name: data.name, avatar: data.avatar });
      toast('Profile updated successfully');
      setEditing(false);
    } catch (err) {
      const message = err.response?.data?.message || 'Failed to update profile';
      setError(message);
      toast(message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const roleLabel = (user?.role || '').replace(/_/g, ' ');
  const bank = form.bankDetails || {};
  const details = [
    ['Full Name', form.name],
    ['Username', user?.username],
    ['Email ID', user?.email],
    ['Qualification', form.qualification],
    ['Gender', form.gender],
    ['Date of Birth', form.dob],
    ['Aadhar Number', form.aadhar],
    ['PAN Number', form.pan],
    ['Account Holder', bank.accountHolderName],
    ['Account Number', bank.accountNumber],
    ['IFSC Code', bank.ifsc],
    ['Bank Name', bank.bankName]
  ];

  return (
    <div className="page profile-page">
      <div className="page-header">
        <h2 className="page-title">My Profile</h2>
        <BackButton />
      </div>

      <div className="profile-wrap">
        <aside className="profile-side">
          <div className="profile-avatar">
            {form.avatar ? <img src={form.avatar} alt="Profile" /> : (form.name || '?').split(' ').map((w) => w[0]).filter(Boolean).slice(0, 2).join('').toUpperCase()}
          </div>
          <div className="profile-side-name">{form.name}</div>
          <div className="profile-side-role">{roleLabel}</div>
        </aside>

        <section className="profile-details">
          <div className="profile-details-head">
            <span>Personal Details</span>
          </div>

          {!editing ? (
            <div className="profile-grid">
              {details.map(([label, value]) => (
                <div key={label}>
                  <div className="profile-label">{label}</div>
                  <div className="profile-value">{value || '-'}</div>
                </div>
              ))}
            </div>
          ) : (
            <form className="profile-edit" onSubmit={handleSubmit}>
              {error && <div className="alert-error">{error}</div>}
              <AvatarUpload value={form.avatar} onChange={(avatar) => setForm((f) => ({ ...f, avatar }))} name={form.name} size={64} />
              <div className="form-grid" style={{ marginTop: 14 }}>
                <div>
                  <label>Full Name</label>
                  <input required value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
                </div>
                <div>
                  <label>Email ID</label>
                  <input value={user?.email || ''} disabled />
                </div>
                <div>
                  <label>Qualification</label>
                  <input value={form.qualification} onChange={(e) => setForm((f) => ({ ...f, qualification: e.target.value }))} placeholder="e.g. MBA Healthcare Management" />
                </div>
              </div>
              <PersonalBankFields form={form} setForm={setForm} />
              <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                <button className="btn btn-primary" type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save Changes'}</button>
                <button className="btn btn-outline" type="button" onClick={cancelEdit}>Cancel</button>
              </div>
            </form>
          )}
        </section>
      </div>
    </div>
  );
}
