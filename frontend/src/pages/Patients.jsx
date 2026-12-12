import Select from '../components/Select.jsx';
import DatePicker from '../components/DatePicker.jsx';
import SearchIcon from '../components/SearchIcon.jsx';
import DateTextInput from '../components/DateTextInput';
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import api from '../api/axios';
import Pagination from '../components/Pagination';
import FilterDropdown from '../components/FilterDropdown';
import { useToast } from '../context/ToastContext';
import { useConfirm } from '../context/ConfirmContext';
import { formatDate } from '../utils/date';
import {
  BLOOD_GROUPS,
  validateName,
  validateAge,
  validateDob,
  validateMobile,
  validateSecondaryMobile,
  validateEmail,
  validateHeartRate,
  validateBloodPressure,
  validateHeight,
  validateWeight,
  validateRespRate,
  validateSpo2,
  validateTemperature,
  validateBloodGroup,
  validateRequiredText,
  firstError
} from '../utils/validators';
import { getPageSize } from '../utils/pagination';
import { ViewButton, EditButton, DeleteButton } from '../components/ActionIcons';
import Breadcrumb from '../components/Breadcrumb';

const emptyForm = { name: '', age: '', dob: '', gender: 'Male', maritalStatus: '', occupation: '', primaryPhone: '', secondaryPhone: '', email: '', heartRate: '', bloodPressure: '', height: '', weight: '', respRate: '', spo2: '', temperature: '', address: '', bloodGroup: '' };
const maritalStatuses = ['Single', 'Married', 'Divorced', 'Widowed'];

function validatePatientForm(form) {
  return firstError(
    validateName(form.name, 'Full name'),
    validateAge(form.age),
    validateDob(form.dob),
    validateMobile(form.primaryPhone, 'Primary phone number'),
    validateSecondaryMobile(form.secondaryPhone, form.primaryPhone),
    validateEmail(form.email),
    validateHeartRate(form.heartRate, true),
    validateBloodPressure(form.bloodPressure, true),
    validateHeight(form.height),
    validateWeight(form.weight),
    validateRespRate(form.respRate),
    validateSpo2(form.spo2),
    validateTemperature(form.temperature),
    validateBloodGroup(form.bloodGroup),
    validateRequiredText(form.address, 'Address')
  );
}

export default function Patients() {
  const toast = useToast();
  const confirm = useConfirm();
  const navigate = useNavigate();
  const location = useLocation();
  const [patients, setPatients] = useState([]);
  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [showFilters, setShowFilters] = useState(false);
  const [filterGender, setFilterGender] = useState('');
  const [filterAge, setFilterAge] = useState('');
  const [filterRegisteredDate, setFilterRegisteredDate] = useState('');
  const formRef = useRef(null);
  const filterBtnRef = useRef(null);

  useEffect(() => {
    if (showForm) formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [showForm]);

  const load = (q = search, p = page, gender = filterGender, age = filterAge, registeredDate = filterRegisteredDate) => {
    api.get('/patients', {
      params: {
        ...(q ? { search: q } : {}),
        ...(gender ? { gender } : {}),
        ...(age ? { age } : {}),
        ...(registeredDate ? { registeredDate } : {}),
        page: p,
        limit: getPageSize()
      }
    }).then((res) => {
      setPatients(res.data.data);
      setPage(res.data.page);
      setPages(res.data.pages);
      setTotal(res.data.total);
    });
  };

  useEffect(() => {
    load(search, 1);
  }, []);

  const handleSearch = (e) => {
    const q = e.target.value;
    setSearch(q);
    load(q, 1);
  };

  const handlePageChange = (p) => {
    load(search, p);
  };

  const applyFilters = () => load(search, 1);

  const clearFilters = () => {
    setFilterGender('');
    setFilterAge('');
    setFilterRegisteredDate('');
    load(search, 1, '', '', '');
  };

  const openAddForm = () => {
    setEditingId(null);
    setForm(emptyForm);
    setError('');
    setShowForm(true);
  };

  // Arriving from a Dashboard quick link opens the new-patient form straight away.
  useEffect(() => {
    if (location.state?.openForm) {
      openAddForm();
      navigate(location.pathname, { replace: true, state: null });
    }
  }, []);

  const openEditForm = (p) => {
    setEditingId(p.id);
    setForm({
      name: p.name,
      age: p.age,
      dob: p.dob ? p.dob.slice(0, 10) : '',
      gender: p.gender,
      maritalStatus: p.maritalStatus || '',
      occupation: p.occupation || '',
      primaryPhone: p.primaryPhone,
      secondaryPhone: p.secondaryPhone || '',
      email: p.email || '',
      heartRate: p.heartRate ?? '',
      bloodPressure: p.bloodPressure || '',
      height: p.height ?? '',
      weight: p.weight ?? '',
      respRate: p.respRate ?? '',
      spo2: p.spo2 ?? '',
      temperature: p.temperature ?? '',
      address: p.address || '',
      bloodGroup: p.bloodGroup || ''
    });
    setError('');
    setShowForm(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const validationError = validatePatientForm(form);
    if (validationError) {
      setError(validationError);
      toast(validationError, 'error');
      return;
    }
    setError('');
    try {
      const payload = {
        ...form,
        age: Number(form.age),
        dob: form.dob || undefined,
        heartRate: form.heartRate ? Number(form.heartRate) : undefined,
        height: form.height ? Number(form.height) : undefined,
        weight: form.weight ? Number(form.weight) : undefined,
        respRate: form.respRate ? Number(form.respRate) : undefined,
        spo2: form.spo2 ? Number(form.spo2) : undefined,
        temperature: form.temperature ? Number(form.temperature) : undefined
      };
      if (editingId) {
        await api.put(`/patients/${editingId}`, payload);
      } else {
        await api.post('/patients', payload);
      }
      const wasCreate = !editingId;
      setForm(emptyForm);
      setEditingId(null);
      setShowForm(false);
      load(search, wasCreate ? 1 : page);
      toast(wasCreate ? 'Patient created successfully' : 'Patient updated successfully');
    } catch (err) {
      const message = err.response?.data?.message || 'Failed to save patient';
      setError(message);
      toast(message, 'error');
    }
  };

  const handleDelete = async (id) => {
    if (!(await confirm({ title: 'Delete Patient', message: 'This patient record will be permanently deleted. This action cannot be undone.', confirmText: 'Delete' }))) return;
    try {
      await api.delete(`/patients/${id}`);
      load(search, page);
      toast('Patient deleted successfully');
    } catch (err) {
      toast(err.response?.data?.message || 'Failed to delete patient', 'error');
    }
  };

  return (
    <div className="page">
      <Breadcrumb items={[{ label: 'Facility Users' }, { label: 'Patients' }]} />
      <div className="page-header">
        <div>
          <h2 className="page-title">Patients</h2>
          <p className="page-subtitle">Register and manage patient records</p>
        </div>
        <button className="btn btn-primary" onClick={() => (showForm ? setShowForm(false) : openAddForm())}>
          {showForm ? 'Close' : '+ New Patient'}
        </button>
      </div>

      {showForm && (
        <form ref={formRef} className="card-form" onSubmit={handleSubmit}>
          {error && <div className="alert-error">{error}</div>}
          <div className="form-grid">
            <div>
              <label>Full Name</label>
              <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </div>
            <div>
              <label>Age</label>
              <input required type="number" min="0" max="120" value={form.age} onChange={(e) => setForm({ ...form, age: e.target.value })} />
            </div>
            <div>
              <label>Date of Birth</label>
              <DatePicker max={new Date().toISOString().slice(0, 10)} value={form.dob} onChange={(e) => setForm({ ...form, dob: e.target.value })} />
            </div>
            <div>
              <label>Gender</label>
              <Select required value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })}>
                <option>Male</option>
                <option>Female</option>
                <option>Other</option>
              </Select>
            </div>
            <div>
              <label>Marital Status</label>
              <Select value={form.maritalStatus} onChange={(e) => setForm({ ...form, maritalStatus: e.target.value })}>
                <option value="">Select marital status</option>
                {maritalStatuses.map((m) => <option key={m}>{m}</option>)}
              </Select>
            </div>
            <div>
              <label>Occupation</label>
              <input
                value={form.occupation}
                onChange={(e) => setForm({ ...form, occupation: e.target.value })}
                placeholder=""
              />
            </div>
            <div>
              <label>Primary Phone</label>
              <input
                required
                inputMode="numeric"
                maxLength={10}
                value={form.primaryPhone}
                onChange={(e) => setForm({ ...form, primaryPhone: e.target.value.replace(/\D/g, '').slice(0, 10) })}
              />
            </div>
            <div>
              <label>Secondary Phone</label>
              <input
                inputMode="numeric"
                maxLength={10}
                value={form.secondaryPhone}
                onChange={(e) => setForm({ ...form, secondaryPhone: e.target.value.replace(/\D/g, '').slice(0, 10) })}
              />
            </div>
            <div>
              <label>Email</label>
              <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </div>
            <div>
              <label>Pulse (bpm)</label>
              <input required type="number" min="20" max="300" value={form.heartRate} onChange={(e) => setForm({ ...form, heartRate: e.target.value })} />
            </div>
            <div>
              <label>Blood Pressure</label>
              <input required placeholder="e.g. 120/80" value={form.bloodPressure} onChange={(e) => setForm({ ...form, bloodPressure: e.target.value })} />
            </div>
            <div>
              <label>Height (cm)</label>
              <input type="number" min="30" max="300" value={form.height} onChange={(e) => setForm({ ...form, height: e.target.value })} />
            </div>
            <div>
              <label>Weight (kg)</label>
              <input type="number" min="1" max="500" value={form.weight} onChange={(e) => setForm({ ...form, weight: e.target.value })} />
            </div>
            <div>
              <label>Resp. Rate (/min)</label>
              <input type="number" min="4" max="100" value={form.respRate} onChange={(e) => setForm({ ...form, respRate: e.target.value })} />
            </div>
            <div>
              <label>SpO2 (%)</label>
              <input type="number" min="50" max="100" value={form.spo2} onChange={(e) => setForm({ ...form, spo2: e.target.value })} />
            </div>
            <div>
              <label>Temp (°F)</label>
              <input type="number" step="0.1" min="90" max="110" value={form.temperature} onChange={(e) => setForm({ ...form, temperature: e.target.value })} />
            </div>
            <div>
              <label>Blood Group</label>
              <Select value={form.bloodGroup} onChange={(e) => setForm({ ...form, bloodGroup: e.target.value })}>
                <option value="">Select blood group</option>
                {BLOOD_GROUPS.map((bg) => (
                  <option key={bg} value={bg}>{bg}</option>
                ))}
              </Select>
            </div>
            <div className="span-2">
              <label>Address</label>
              <input required value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
            </div>
          </div>
          <button className="btn btn-primary" type="submit">{editingId ? 'Update Patient' : 'Save Patient'}</button>
        </form>
      )}

      {!showForm && (
        <>
          <div className="mgmt-toolbar">
            <div className="search-wrap">
              <input
                className="search-input"
                placeholder="Search by name, phone number or patient ID..."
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
                  <label>Gender</label>
                  <Select value={filterGender} onChange={(e) => setFilterGender(e.target.value)}>
                    <option value="">All genders</option>
                    <option>Male</option>
                    <option>Female</option>
                    <option>Other</option>
                  </Select>
                </div>
                <div className="mgmt-filter-field">
                  <label>Age</label>
                  <input type="number" min="0" max="120" placeholder="e.g. 32" value={filterAge} onChange={(e) => setFilterAge(e.target.value)} />
                </div>
                <div className="mgmt-filter-field">
                  <label>Registered Date</label>
                  <DateTextInput max={new Date().toISOString().slice(0, 10)} value={filterRegisteredDate} onChange={setFilterRegisteredDate} />
                </div>
              </FilterDropdown>
            </div>
          </div>

          <table className="table">
            <thead>
              <tr>
                <th>Patient ID</th><th>Name</th><th>Age</th><th>Gender</th><th>Primary Phone</th><th>Pulse</th><th>Blood Pressure</th><th>Registered By</th><th>Registered Date</th><th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {patients.map((p) => (
                <tr key={p.id}>
                  <td style={{ whiteSpace: 'nowrap' }}>{p.patientId}</td>
                  <td>{p.name}</td>
                  <td>{p.age}</td>
                  <td>{p.gender}</td>
                  <td>{p.primaryPhone}</td>
                  <td>{p.heartRate || '-'}</td>
                  <td>{p.bloodPressure || '-'}</td>
                  <td>{p.registeredBy || '-'}</td>
                  <td>{formatDate(p.createdAt)}</td>
                  <td className="action-cell">
                    <ViewButton onClick={() => navigate(`/patients/${p.id}`)} />
                    <EditButton onClick={() => openEditForm(p)} />
                    <DeleteButton onClick={() => handleDelete(p.id)} />
                  </td>
                </tr>
              ))}
              {patients.length === 0 && (
                <tr><td colSpan="10" className="empty-row">No patients found</td></tr>
              )}
            </tbody>
          </table>

          <Pagination page={page} pages={pages} total={total} onPageChange={handlePageChange} />
        </>
      )}
    </div>
  );
}
