import Select from '../components/Select.jsx';
import SearchIcon from '../components/SearchIcon.jsx';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api from '../api/axios';
import { useAuth } from '../context/AuthContext';
import Pagination from '../components/Pagination';
import FilterDropdown from '../components/FilterDropdown';
import AvatarUpload from '../components/AvatarUpload';
import PersonalBankFields from '../components/PersonalBankFields';
import LanguagesSelect from '../components/LanguagesSelect';
import LoginCredentialsFields from '../components/LoginCredentialsFields';
import { useToast } from '../context/ToastContext';
import { useConfirm } from '../context/ConfirmContext';
import { validateNurseForm, validateLoginCredentials } from '../utils/validators';
import { formatDate } from '../utils/date';
import { getPageSize } from '../utils/pagination';
import { ViewButton, EditButton, DeleteButton } from '../components/ActionIcons';
import Breadcrumb from '../components/Breadcrumb';

const emptyForm = {
  username: '', password: '',
  name: '', department: 'General Medicine', shift: 'Morning', wardAssigned: '', qualification: '', phone: '', email: '', avatar: '',
  gender: '', maritalStatus: '', languagesSpoken: '', dob: '', aadhar: '', pan: '', experienceYears: '',
  bankDetails: { accountHolderName: '', accountNumber: '', ifsc: '', bankName: '' }
};
const departments = ['General Medicine', 'Cardiology', 'Orthopedics', 'Pediatrics', 'Gynecology', 'ENT', 'Dermatology'];
const shifts = ['Morning', 'Evening', 'Night'];
const maritalStatuses = ['Single', 'Married', 'Divorced', 'Widowed'];

export default function Nurses() {
  const toast = useToast();
  const confirm = useConfirm();
  const navigate = useNavigate();
  const [nurses, setNurses] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [error, setError] = useState('');
  const { user } = useAuth();
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [filterShift, setFilterShift] = useState('');
  const formRef = useRef(null);
  const filterBtnRef = useRef(null);

  useEffect(() => {
    if (showForm) formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [showForm]);

  const load = (p = page, q = search, shift = filterShift) => {
    api.get('/nurses', {
      params: {
        ...(q ? { search: q } : {}),
        ...(shift ? { shift } : {}),
        page: p,
        limit: getPageSize()
      }
    }).then((res) => {
      setNurses(res.data.data);
      setPage(res.data.page);
      setPages(res.data.pages);
      setTotal(res.data.total);
    });
  };

  useEffect(() => {
    load(1);
  }, []);

  const handlePageChange = (p) => {
    load(p);
  };

  const handleSearch = (e) => {
    const q = e.target.value;
    setSearch(q);
    load(1, q);
  };

  const applyFilters = () => load(1);

  const clearFilters = () => {
    setFilterShift('');
    load(1, search, '');
  };

  const openAddForm = () => {
    setEditingId(null);
    setForm(emptyForm);
    setError('');
    setShowForm(true);
  };

  const openEditForm = (nurse) => {
    setEditingId(nurse.id);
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
    setShowForm(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const validationError = validateNurseForm(form) || validateLoginCredentials(form, { isCreate: !editingId });
    if (validationError) {
      setError(validationError);
      toast(validationError, 'error');
      return;
    }
    setError('');
    try {
      if (editingId) {
        await api.put(`/nurses/${editingId}`, form);
      } else {
        await api.post('/nurses', form);
      }
      const wasCreate = !editingId;
      setForm(emptyForm);
      setEditingId(null);
      setShowForm(false);
      load(wasCreate ? 1 : page);
      toast(wasCreate ? 'Nurse added successfully' : 'Nurse updated successfully');
    } catch (err) {
      const message = err.response?.data?.message || 'Failed to save nurse';
      setError(message);
      toast(message, 'error');
    }
  };

  const handleDelete = async (id) => {
    if (!(await confirm({ title: 'Remove Nurse', message: 'This nurse will be removed from the system. This action cannot be undone.', confirmText: 'Remove' }))) return;
    try {
      await api.delete(`/nurses/${id}`);
      load(page);
      toast('Nurse removed successfully');
    } catch (err) {
      toast(err.response?.data?.message || 'Failed to remove nurse', 'error');
    }
  };

  return (
    <div className="page">
      <Breadcrumb items={[{ label: 'Facility Users' }, { label: 'Nurses' }]} />
      <div className="page-header">
        <div>
          <h2 className="page-title">Nurses</h2>
          <p className="page-subtitle">Manage hospital nursing staff</p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          {user?.role !== 'doctor' && (
            <Link to="/nurses/attendance" className="btn btn-outline">Mark Attendance</Link>
          )}
          {user?.role === 'admin' && (
            <button className="btn btn-primary" onClick={() => (showForm ? setShowForm(false) : openAddForm())}>
              {showForm ? 'Close' : '+ New Nurse'}
            </button>
          )}
        </div>
      </div>

      {showForm && (
        <form ref={formRef} className="card-form" onSubmit={handleSubmit}>
          {error && <div className="alert-error">{error}</div>}
          <label>Profile Picture</label>
          <AvatarUpload value={form.avatar} onChange={(avatar) => setForm({ ...form, avatar })} name={form.name} />
          <div className="form-grid" style={{ marginTop: 14 }}>
            <div>
              <label>Full Name</label>
              <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Nurse ..." />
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
              <input required value={form.wardAssigned} onChange={(e) => setForm({ ...form, wardAssigned: e.target.value })} placeholder="e.g. Ward A1" />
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
          <LoginCredentialsFields form={form} setForm={setForm} isEdit={!!editingId} />
          <button className="btn btn-primary" type="submit">{editingId ? 'Update Nurse' : 'Save Nurse'}</button>
        </form>
      )}

      {!showForm && (
        <>
          <div className="mgmt-toolbar">
            <div className="search-wrap">
              <input
                className="search-input"
                placeholder="Search by name or phone number..."
                value={search}
                onChange={handleSearch}
              />
              <span className="search-icon"><SearchIcon /></span>
            </div>
            <div className="mgmt-filter-wrap">
              <button ref={filterBtnRef} type="button" className={'mgmt-filter-btn' + (showFilters ? ' active' : '')} onClick={() => setShowFilters((s) => !s)}>
                &#9660; Filter
              </button>
              <FilterDropdown open={showFilters} anchorRef={filterBtnRef} onClose={() => setShowFilters(false)} onReset={clearFilters} onApply={applyFilters}>
                <div className="mgmt-filter-field">
                  <label>Shift</label>
                  <Select value={filterShift} onChange={(e) => setFilterShift(e.target.value)}>
                    <option value="">All shifts</option>
                    {shifts.map((s) => <option key={s}>{s}</option>)}
                  </Select>
                </div>
              </FilterDropdown>
            </div>
          </div>

          <table className="table">
            <thead>
              <tr><th></th><th>Name</th><th>Shift</th><th>Ward</th><th>Phone</th><th>Registered By</th><th>Registered Date</th><th>Actions</th></tr>
            </thead>
            <tbody>
              {nurses.map((n) => (
                <tr key={n.id}>
                  <td>
                    <div className="avatar-sm">
                      {n.avatar ? <img src={n.avatar} alt="" /> : n.name.split(' ').map((w) => w[0]).filter(Boolean).slice(0, 2).join('').toUpperCase()}
                    </div>
                  </td>
                  <td>{n.name}</td>
                  <td><span className="badge badge-blue">{n.shift}</span></td>
                  <td>{n.wardAssigned || '-'}</td>
                  <td>{n.phone || '-'}</td>
                  <td>{n.registeredBy || '-'}</td>
                  <td>{formatDate(n.createdAt)}</td>
                  <td className="action-cell">
                    <ViewButton onClick={() => navigate(`/nurses/${n.id}`)} />
                    {user?.role === 'admin' && (
                      <>
                        <EditButton onClick={() => openEditForm(n)} />
                        <DeleteButton onClick={() => handleDelete(n.id)} />
                      </>
                    )}
                  </td>
                </tr>
              ))}
              {nurses.length === 0 && (
                <tr><td colSpan="8" className="empty-row">No nurses found</td></tr>
              )}
            </tbody>
          </table>

          <Pagination page={page} pages={pages} total={total} onPageChange={handlePageChange} />
        </>
      )}
    </div>
  );
}
