import Select from '../components/Select.jsx';
import DatePicker from '../components/DatePicker.jsx';
import SearchIcon from '../components/SearchIcon.jsx';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../api/axios';
import { useAuth } from '../context/AuthContext';
import Pagination from '../components/Pagination';
import FilterDropdown from '../components/FilterDropdown';
import AvatarUpload from '../components/AvatarUpload';
import LanguagesSelect from '../components/LanguagesSelect';
import LoginCredentialsFields from '../components/LoginCredentialsFields';
import useMasterData from '../hooks/useMasterData';
import { useToast } from '../context/ToastContext';
import { useConfirm } from '../context/ConfirmContext';
import { validateStaffForm, validateLoginCredentials } from '../utils/validators';
import { formatDate } from '../utils/date';
import { getPageSize } from '../utils/pagination';
import { ViewButton, EditButton, DeleteButton } from '../components/ActionIcons';
import Breadcrumb from '../components/Breadcrumb';

const emptyForm = {
  username: '', password: '',
  name: '', lastName: '', department: 'General Medicine', qualification: '', phone: '', email: '', fee: '', avatar: '',
  gender: '', maritalStatus: '', languagesSpoken: '', dob: '', aadhar: '', pan: '', experienceYears: '',
  registrationNumber: '', stateRegistrationNumber: '', dateOfQualification: '',
  address: { doorNo: '', street: '', city: '', state: '', country: '', zipcode: '' },
  bankDetails: { accountHolderName: '', accountNumber: '', ifsc: '', bankName: '', branch: '' }
};
const departments = ['General Medicine', 'Cardiology', 'Orthopedics', 'Pediatrics', 'Gynecology', 'ENT', 'Dermatology'];
const maritalStatuses = ['Single', 'Married', 'Divorced', 'Widowed'];

export default function Doctors() {
  const toast = useToast();
  const confirm = useConfirm();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [doctors, setDoctors] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [filterDepartment, setFilterDepartment] = useState('');
  const formRef = useRef(null);
  const filterBtnRef = useRef(null);
  const states = useMasterData('states');
  const countries = useMasterData('countries');

  useEffect(() => {
    if (showForm) formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [showForm]);

  const load = (p = page, q = search, department = filterDepartment) => {
    api.get('/doctors', {
      params: {
        ...(q ? { search: q } : {}),
        ...(department ? { department } : {}),
        page: p,
        limit: getPageSize()
      }
    }).then((res) => {
      setDoctors(res.data.data);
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
    setFilterDepartment('');
    load(1, search, '');
  };

  const openAddForm = () => {
    setEditingId(null);
    setForm(emptyForm);
    setError('');
    setShowForm(true);
  };

  const openEditForm = (d) => {
    setEditingId(d.id);
    setForm({
      username: d.username || '',
      password: d.password || "",
      name: d.name,
      lastName: d.lastName || '',
      department: d.department,
      qualification: d.qualification || '',
      phone: d.phone || '',
      email: d.email || '',
      fee: d.fee || '',
      avatar: d.avatar || '',
      gender: d.gender || '',
      maritalStatus: d.maritalStatus || '',
      languagesSpoken: d.languagesSpoken || '',
      dob: d.dob ? d.dob.slice(0, 10) : '',
      aadhar: d.aadhar || '',
      pan: d.pan || '',
      experienceYears: d.experienceYears ?? '',
      registrationNumber: d.registrationNumber || '',
      stateRegistrationNumber: d.stateRegistrationNumber || '',
      dateOfQualification: d.dateOfQualification ? d.dateOfQualification.slice(0, 10) : '',
      address: { doorNo: '', street: '', city: '', state: '', country: '', zipcode: '', ...(d.address || {}) },
      bankDetails: { accountHolderName: '', accountNumber: '', ifsc: '', bankName: '', branch: '', ...(d.bankDetails || {}) }
    });
    setError('');
    setShowForm(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const validationError = validateStaffForm(form) || validateLoginCredentials(form, { isCreate: !editingId });
    if (validationError) {
      setError(validationError);
      toast(validationError, 'error');
      return;
    }
    setError('');
    try {
      const payload = { ...form, fee: Number(form.fee || 0) };
      if (editingId) {
        await api.put(`/doctors/${editingId}`, payload);
      } else {
        await api.post('/doctors', payload);
      }
      const wasCreate = !editingId;
      setForm(emptyForm);
      setEditingId(null);
      setShowForm(false);
      load(wasCreate ? 1 : page);
      toast(wasCreate ? 'Doctor added successfully' : 'Doctor updated successfully');
    } catch (err) {
      const message = err.response?.data?.message || 'Failed to save doctor';
      setError(message);
      toast(message, 'error');
    }
  };

  const handleDelete = async (id) => {
    if (!(await confirm({ title: 'Remove Doctor', message: 'This doctor will be removed from the system. This action cannot be undone.', confirmText: 'Remove' }))) return;
    try {
      await api.delete(`/doctors/${id}`);
      load(page);
      toast('Doctor removed successfully');
    } catch (err) {
      toast(err.response?.data?.message || 'Failed to remove doctor', 'error');
    }
  };

  return (
    <div className="page">
      <Breadcrumb items={[{ label: 'Facility Users' }, { label: 'Doctors' }]} />
      <div className="page-header">
        <div>
          <h2 className="page-title">Doctors</h2>
          <p className="page-subtitle">Manage hospital medical staff</p>
        </div>
        {user?.role === 'admin' && (
          <button className="btn btn-primary" onClick={() => (showForm ? setShowForm(false) : openAddForm())}>
            {showForm ? 'Close' : '+ New Doctor'}
          </button>
        )}
      </div>

      {showForm && (
        <form ref={formRef} className="card-form" onSubmit={handleSubmit}>
          {error && <div className="alert-error">{error}</div>}
          <label>Profile Picture</label>
          <AvatarUpload value={form.avatar} onChange={(avatar) => setForm({ ...form, avatar })} name={form.name} />

          <div className="form-section-title">Personal Details</div>
          <div className="form-grid">
            <div>
              <label>First Name</label>
              <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Dr. ..." />
            </div>
            <div>
              <label>Last Name</label>
              <input value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} />
            </div>
            <div>
              <label>Email</label>
              <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </div>
            <div>
              <label>Mobile Number</label>
              <input
                required
                inputMode="numeric"
                maxLength={10}
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value.replace(/\D/g, '').slice(0, 10) })}
              />
            </div>
            <div>
              <label>Gender</label>
              <Select value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })}>
                <option value="">Select gender</option>
                <option value="Male">Male</option>
                <option value="Female">Female</option>
                <option value="Other">Other</option>
              </Select>
            </div>
            <div>
              <label>Date of Birth</label>
              <DatePicker max={new Date().toISOString().slice(0, 10)} value={form.dob} onChange={(e) => setForm({ ...form, dob: e.target.value })} />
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

          <div className="form-section-title">Professional Details</div>
          <div className="form-grid">
            <div>
              <label>Registration Number</label>
              <input value={form.registrationNumber} onChange={(e) => setForm({ ...form, registrationNumber: e.target.value })} />
            </div>
            <div>
              <label>State Registration Number</label>
              <input value={form.stateRegistrationNumber} onChange={(e) => setForm({ ...form, stateRegistrationNumber: e.target.value })} />
            </div>
            <div>
              <label>Qualification</label>
              <input value={form.qualification} onChange={(e) => setForm({ ...form, qualification: e.target.value })} />
            </div>
            <div>
              <label>Date of Qualification</label>
              <DatePicker max={new Date().toISOString().slice(0, 10)} value={form.dateOfQualification} onChange={(e) => setForm({ ...form, dateOfQualification: e.target.value })} />
            </div>
            <div>
              <label>Number of Years of Practice</label>
              <input type="number" min="0" max="60" value={form.experienceYears} onChange={(e) => setForm({ ...form, experienceYears: e.target.value })} />
            </div>
            <div>
              <label>Field of Specialisation</label>
              <Select required value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })}>
                {departments.map((d) => <option key={d}>{d}</option>)}
              </Select>
            </div>
            <div>
              <label>Consultation Fee (₹)</label>
              <input type="number" min="0" value={form.fee} onChange={(e) => setForm({ ...form, fee: e.target.value })} />
            </div>
          </div>

          <div className="form-section-title">Address Details</div>
          <div className="form-grid">
            <div>
              <label>Door No</label>
              <input value={form.address.doorNo} onChange={(e) => setForm({ ...form, address: { ...form.address, doorNo: e.target.value } })} />
            </div>
            <div>
              <label>Street</label>
              <input value={form.address.street} onChange={(e) => setForm({ ...form, address: { ...form.address, street: e.target.value } })} />
            </div>
            <div>
              <label>City</label>
              <input value={form.address.city} onChange={(e) => setForm({ ...form, address: { ...form.address, city: e.target.value } })} />
            </div>
            <div>
              <label>State</label>
              <Select value={form.address.state} onChange={(e) => setForm({ ...form, address: { ...form.address, state: e.target.value } })}>
                <option value="">Select state</option>
                {states.map((s) => <option key={s}>{s}</option>)}
              </Select>
            </div>
            <div>
              <label>Country</label>
              <Select value={form.address.country} onChange={(e) => setForm({ ...form, address: { ...form.address, country: e.target.value } })}>
                <option value="">Select country</option>
                {countries.map((c) => <option key={c}>{c}</option>)}
              </Select>
            </div>
            <div>
              <label>Zipcode</label>
              <input value={form.address.zipcode} onChange={(e) => setForm({ ...form, address: { ...form.address, zipcode: e.target.value } })} />
            </div>
          </div>

          <div className="form-section-title">KYC Details</div>
          <div className="form-grid">
            <div>
              <label>Aadhar Number</label>
              <input maxLength={12} value={form.aadhar} onChange={(e) => setForm({ ...form, aadhar: e.target.value.replace(/\D/g, '') })} placeholder="12-digit Aadhar number" />
            </div>
            <div>
              <label>PAN Number</label>
              <input maxLength={10} style={{ textTransform: 'uppercase' }} value={form.pan} onChange={(e) => setForm({ ...form, pan: e.target.value.toUpperCase() })} placeholder="ABCDE1234F" />
            </div>
            <div>
              <label>Bank Account Number</label>
              <input value={form.bankDetails.accountNumber} onChange={(e) => setForm({ ...form, bankDetails: { ...form.bankDetails, accountNumber: e.target.value } })} />
            </div>
            <div>
              <label>Name of the Bank</label>
              <input value={form.bankDetails.bankName} onChange={(e) => setForm({ ...form, bankDetails: { ...form.bankDetails, bankName: e.target.value } })} />
            </div>
            <div>
              <label>IFSC Code</label>
              <input style={{ textTransform: 'uppercase' }} value={form.bankDetails.ifsc} onChange={(e) => setForm({ ...form, bankDetails: { ...form.bankDetails, ifsc: e.target.value.toUpperCase() } })} />
            </div>
            <div>
              <label>Bank Branch</label>
              <input value={form.bankDetails.branch} onChange={(e) => setForm({ ...form, bankDetails: { ...form.bankDetails, branch: e.target.value } })} />
            </div>
          </div>

          <LoginCredentialsFields form={form} setForm={setForm} isEdit={!!editingId} />

          <button className="btn btn-primary" type="submit">{editingId ? 'Update Doctor' : 'Save Doctor'}</button>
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
                  <label>Department</label>
                  <Select value={filterDepartment} onChange={(e) => setFilterDepartment(e.target.value)}>
                    <option value="">All departments</option>
                    {departments.map((d) => <option key={d}>{d}</option>)}
                  </Select>
                </div>
              </FilterDropdown>
            </div>
          </div>

          <table className="table">
            <thead>
              <tr><th></th><th>Name</th><th>Department</th><th>Phone</th><th>Registered By</th><th>Registered Date</th><th>Actions</th></tr>
            </thead>
            <tbody>
              {doctors.map((d) => (
                <tr key={d.id}>
                  <td>
                    <div className="avatar-sm">
                      {d.avatar ? <img src={d.avatar} alt="" /> : d.name.split(' ').map((w) => w[0]).filter(Boolean).slice(0, 2).join('').toUpperCase()}
                    </div>
                  </td>
                  <td>{d.name}</td>
                  <td>{d.department}</td>
                  <td>{d.phone || '-'}</td>
                  <td>{d.registeredBy || '-'}</td>
                  <td>{formatDate(d.createdAt)}</td>
                  <td className="action-cell">
                    <ViewButton onClick={() => navigate(`/doctors/${d.id}`)} />
                    {user?.role === 'admin' && (
                      <>
                        <EditButton onClick={() => openEditForm(d)} />
                        <DeleteButton onClick={() => handleDelete(d.id)} />
                      </>
                    )}
                  </td>
                </tr>
              ))}
              {doctors.length === 0 && (
                <tr><td colSpan="7" className="empty-row">No doctors found</td></tr>
              )}
            </tbody>
          </table>

          <Pagination page={page} pages={pages} total={total} onPageChange={handlePageChange} />
        </>
      )}
    </div>
  );
}
