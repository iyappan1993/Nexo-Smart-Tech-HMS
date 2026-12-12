import Select from '../components/Select.jsx';
import SearchIcon from '../components/SearchIcon.jsx';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../api/axios';
import { useAuth } from '../context/AuthContext';
import AvatarUpload from '../components/AvatarUpload';
import PersonalBankFields from '../components/PersonalBankFields';
import LoginCredentialsFields from '../components/LoginCredentialsFields';
import LanguagesSelect from '../components/LanguagesSelect';
import { useToast } from '../context/ToastContext';
import { useConfirm } from '../context/ConfirmContext';
import { validateUserForm } from '../utils/validators';
import { formatDate } from '../utils/date';
import Pagination from '../components/Pagination';
import { paginate, usePageSize } from '../utils/pagination';
import { ViewButton, EditButton, DeleteButton } from '../components/ActionIcons';
import Breadcrumb from '../components/Breadcrumb';

const emptyForm = {
  username: '', email: '', password: '', name: '', role: 'admin', qualification: '', avatar: '',
  gender: '', maritalStatus: '', languagesSpoken: '', dob: '', aadhar: '', pan: '', experienceYears: '',
  bankDetails: { accountHolderName: '', accountNumber: '', ifsc: '', bankName: '' }
};
const maritalStatuses = ['Single', 'Married', 'Divorced', 'Widowed'];

export default function Users() {
  const toast = useToast();
  const confirm = useConfirm();
  const navigate = useNavigate();
  const { user: me, updateUser } = useAuth();
  const [users, setUsers] = useState([]);
  const [page, setPage] = useState(1);
  usePageSize(); // re-render when the shared page size changes
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const formRef = useRef(null);

  useEffect(() => {
    setPage(1);
  }, [search]);

  const filteredUsers = useMemo(() => {
    let list = users;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter((u) =>
        u.name?.toLowerCase().includes(q) ||
        u.username?.toLowerCase().includes(q) ||
        u.email?.toLowerCase().includes(q)
      );
    }
    return list;
  }, [users, search]);

  const load = () => api.get('/users').then((res) => setUsers(res.data));

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    if (showForm) formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [showForm]);

  const openAddForm = () => {
    setEditingId(null);
    setForm(emptyForm);
    setError('');
    setShowForm(true);
  };

  const openEditForm = (u) => {
    setEditingId(u.id);
    setForm({
      username: u.username,
      email: u.email || '',
      password: u.password || "",
      name: u.name,
      role: u.role,
      qualification: u.qualification || '',
      avatar: u.avatar || '',
      gender: u.gender || '',
      maritalStatus: u.maritalStatus || '',
      languagesSpoken: u.languagesSpoken || '',
      dob: u.dob ? u.dob.slice(0, 10) : '',
      aadhar: u.aadhar || '',
      pan: u.pan || '',
      experienceYears: u.experienceYears ?? '',
      bankDetails: { accountHolderName: '', accountNumber: '', ifsc: '', bankName: '', ...(u.bankDetails || {}) }
    });
    setError('');
    setShowForm(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const validationError = validateUserForm(form, { isCreate: !editingId });
    if (validationError) {
      setError(validationError);
      toast(validationError, 'error');
      return;
    }
    setError('');
    try {
      if (editingId) {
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
        const { data } = await api.put(`/users/${editingId}`, payload);
        if (editingId === me.id) updateUser({ name: data.name, avatar: data.avatar, role: data.role });
      } else {
        await api.post('/users', form);
      }
      const wasCreate = !editingId;
      setForm(emptyForm);
      setEditingId(null);
      setShowForm(false);
      load();
      toast(wasCreate ? 'User created successfully' : 'User updated successfully');
    } catch (err) {
      const message = err.response?.data?.message || 'Failed to save user';
      setError(message);
      toast(message, 'error');
    }
  };

  const handleDelete = async (u) => {
    if (u.id === me.id) return;
    if (!(await confirm({ title: 'Remove User', message: `Are you sure you want to remove the login account for ${u.name}? They will no longer be able to sign in.`, confirmText: 'Remove' }))) return;
    try {
      await api.delete(`/users/${u.id}`);
      load();
      toast('User deleted successfully');
    } catch (err) {
      toast(err.response?.data?.message || 'Failed to delete user', 'error');
    }
  };

  const paged = paginate(filteredUsers, page);
  return (
    <div className="page">
      <Breadcrumb items={[{ label: 'Facility Users' }, { label: 'Admins' }]} />
      <div className="page-header">
        <div>
          <h2 className="page-title">Admins</h2>
          <p className="page-subtitle">Manage admin users who can sign in</p>
        </div>
        <button className="btn btn-primary" onClick={() => (showForm ? setShowForm(false) : openAddForm())}>
          {showForm ? 'Close' : '+ New Admin'}
        </button>
      </div>

      {showForm && (
        <form ref={formRef} className="card-form" onSubmit={handleSubmit}>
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
          <LoginCredentialsFields form={form} setForm={setForm} isEdit={!!editingId} />
          <button className="btn btn-primary" type="submit">{editingId ? 'Update User' : 'Create User'}</button>
        </form>
      )}

      {!showForm && (
        <>
          <div className="mgmt-toolbar">
            <div className="search-wrap">
              <input
                className="search-input"
                placeholder="Search by name or username..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <span className="search-icon"><SearchIcon /></span>
            </div>
          </div>

          <table className="table">
            <thead>
              <tr><th></th><th>Name</th><th>Role</th><th>Registered By</th><th>Registered Date</th><th>Actions</th></tr>
            </thead>
            <tbody>
              {paged.items.map((u) => (
              <tr key={u.id}>
                <td>
                  <div className="avatar-sm">
                    {u.avatar ? <img src={u.avatar} alt="" /> : u.name.split(' ').map((w) => w[0]).filter(Boolean).slice(0, 2).join('').toUpperCase()}
                  </div>
                </td>
                <td>{u.name}{u.id === me.id ? ' (You)' : ''}</td>
                <td><span className={'badge ' + (u.role === 'admin' ? 'badge-blue' : 'badge-gray')}>{u.role}</span></td>
                <td>{u.registeredBy || '-'}</td>
                <td>{formatDate(u.createdAt)}</td>
                <td className="action-cell">
                  <ViewButton onClick={() => navigate(`/users/${u.id}`)} />
                  <EditButton onClick={() => openEditForm(u)} />
                  <DeleteButton disabled={u.id === me.id} onClick={() => handleDelete(u)} />
                </td>
              </tr>
              ))}
              {filteredUsers.length === 0 && (
                <tr><td colSpan="6" className="empty-row">No users found</td></tr>
              )}
            </tbody>
          </table>

          <Pagination page={paged.page} pages={paged.pages} total={paged.total} onPageChange={setPage} />
        </>
      )}
    </div>
  );
}
