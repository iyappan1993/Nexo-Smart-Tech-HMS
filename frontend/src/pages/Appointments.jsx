import Select from '../components/Select.jsx';
import DatePicker from '../components/DatePicker.jsx';
import SearchIcon from '../components/SearchIcon.jsx';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import api from '../api/axios';
import { useToast } from '../context/ToastContext';
import { useConfirm } from '../context/ConfirmContext';
import FilterDropdown from '../components/FilterDropdown';
import { formatDate, formatDateTime } from '../utils/date';
import Pagination from '../components/Pagination';
import { usePageSize } from '../utils/pagination';
import { ViewButton, EditButton } from '../components/ActionIcons';
import Breadcrumb from '../components/Breadcrumb';

const emptyForm = { patientId: '', doctorId: '', date: '', reason: '', visitType: 'New' };
const emptyTimeParts = { hour: '09', minute: '00', period: 'AM' };

const HOURS_12 = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'));
const MINUTES_5 = Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, '0'));

const TABS = ['Upcoming', 'New', 'Followup', 'History'];

function to24Hour(hour12, minute, period) {
  let h = parseInt(hour12, 10) % 12;
  if (period === 'PM') h += 12;
  return `${String(h).padStart(2, '0')}:${minute}`;
}

function formatTime12(time) {
  if (!time) return '';
  const [hStr, m] = time.split(':');
  let h = parseInt(hStr, 10);
  const period = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return `${String(h).padStart(2, '0')}:${m} ${period}`;
}

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

// An appointment moves to History 5 minutes after its scheduled time.
const GRACE_MS = 5 * 60 * 1000;

function isUpcoming(a, now = Date.now()) {
  const scheduledAt = new Date(`${a.date}T${a.time}:00`);
  return a.status === 'Scheduled' && !Number.isNaN(scheduledAt.getTime()) && scheduledAt.getTime() + GRACE_MS > now;
}

export default function Appointments() {
  const location = useLocation();
  const navigate = useNavigate();
  const toast = useToast();
  const confirm = useConfirm();
  const [appointments, setAppointments] = useState([]);
  const [patients, setPatients] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [timeParts, setTimeParts] = useState(emptyTimeParts);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState('Upcoming');
  const [now, setNow] = useState(Date.now());

  // Re-evaluate every 30s so past appointments move to History without a reload.
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);
  const [search, setSearch] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [filterDoctorId, setFilterDoctorId] = useState('');
  const [filterDate, setFilterDate] = useState('');
  const filterBtnRef = useRef(null);
  const [page, setPage] = useState(1);
  const PAGE_SIZE = usePageSize();
  const [viewAppointment, setViewAppointment] = useState(null);
  const [patientSearch, setPatientSearch] = useState('');

  const load = () => api.get('/appointments').then((res) => setAppointments(res.data));

  useEffect(() => {
    load();
    api.get('/patients').then((res) => setPatients(res.data));
    api.get('/doctors').then((res) => setDoctors(res.data));
  }, []);

  const updateTimePart = (key, value) => setTimeParts((t) => ({ ...t, [key]: value }));

  const openAddForm = () => {
    setEditingId(null);
    setForm(emptyForm);
    setPatientSearch('');
    setTimeParts(emptyTimeParts);
    setError('');
    setShowForm(true);
  };

  // Arriving from a Dashboard quick link opens the booking form straight away.
  useEffect(() => {
    if (location.state?.openForm) {
      openAddForm();
      navigate(location.pathname, { replace: true, state: null });
    }
  }, []);

  const openEditForm = (a) => {
    setEditingId(a.id);
    setPatientSearch('');
    setForm({ patientId: a.patientId, doctorId: a.doctorId, date: a.date, reason: a.reason || '', visitType: a.visitType });
    const [hStr, m] = a.time.split(':');
    let h = parseInt(hStr, 10);
    const period = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
    setTimeParts({ hour: String(h).padStart(2, '0'), minute: m, period });
    setError('');
    setShowForm(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    const time = to24Hour(timeParts.hour, timeParts.minute, timeParts.period);

    if (!editingId) {
      const scheduledAt = new Date(`${form.date}T${time}:00`);
      if (!form.date || Number.isNaN(scheduledAt.getTime()) || scheduledAt.getTime() <= Date.now()) {
        const message = 'Please select a future date and time';
        setError(message);
        toast(message, 'error');
        return;
      }
    }

    try {
      if (editingId) {
        await api.put(`/appointments/${editingId}`, { ...form, time });
      } else {
        await api.post('/appointments', { ...form, time });
      }
      setForm(emptyForm);
      setTimeParts(emptyTimeParts);
      setEditingId(null);
      setShowForm(false);
      load();
      toast(editingId ? 'Appointment updated successfully' : 'Appointment booked successfully');
    } catch (err) {
      const message = err.response?.data?.message || `Failed to ${editingId ? 'update' : 'book'} appointment`;
      setError(message);
      toast(message, 'error');
    }
  };

  const updateStatus = async (id, status) => {
    try {
      await api.put(`/appointments/${id}`, { status });
      load();
      toast(`Appointment marked as ${status}`);
    } catch (err) {
      toast(err.response?.data?.message || 'Failed to update appointment', 'error');
    }
  };

  const cancel = async (id) => {
    if (!(await confirm({ title: 'Cancel Appointment', message: 'Are you sure you want to cancel this appointment? The patient may be notified.', confirmText: 'Yes, Cancel' }))) return;
    try {
      await api.delete(`/appointments/${id}`);
      load();
      toast('Appointment cancelled successfully');
    } catch (err) {
      toast(err.response?.data?.message || 'Failed to cancel appointment', 'error');
    }
  };

  // A scheduled appointment whose date/time was changed is shown as Rescheduled.
  const statusLabel = (a) => (a.status === 'Scheduled' && a.rescheduled ? 'Rescheduled' : a.status);

  const statusClass = (status) => {
    if (status === 'Rescheduled') return 'badge badge-yellow';
    if (status === 'Completed') return 'badge badge-green';
    if (status === 'Cancelled') return 'badge badge-red';
    return 'badge badge-blue';
  };

  const statusColor = (status) => {
    if (status === 'Rescheduled') return '#854d0e';
    if (status === 'Completed') return '#166534';
    if (status === 'Cancelled') return '#991b1b';
    return '#1e40af';
  };

  // History is view-only: no creating, editing, completing or cancelling.
  const readOnly = activeTab === 'History';

  const tabFiltered = useMemo(() => {
    switch (activeTab) {
      case 'Upcoming':
        return appointments.filter((a) => isUpcoming(a, now));
      case 'New':
        return appointments.filter((a) => a.visitType === 'New' && isUpcoming(a, now));
      case 'Followup':
        return appointments.filter((a) => a.visitType === 'Follow-up' && isUpcoming(a, now));
      case 'History':
        return appointments.filter((a) => !isUpcoming(a, now));
      default:
        return appointments;
    }
  }, [appointments, activeTab, now]);

  // Patient dropdown narrowed by the search box; the selected patient always stays listed.
  const patientOptions = useMemo(() => {
    const q = patientSearch.trim().toLowerCase();
    if (!q) return patients;
    return patients.filter((p) =>
      p.id === form.patientId ||
      p.name?.toLowerCase().includes(q) ||
      p.patientId?.toLowerCase().includes(q) ||
      p.primaryPhone?.includes(q) ||
      p.secondaryPhone?.includes(q)
    );
  }, [patients, patientSearch, form.patientId]);

  const filteredAppointments = useMemo(() => {
    let list = tabFiltered;
    if (filterDoctorId) list = list.filter((a) => a.doctorId === filterDoctorId);
    if (filterDate) list = list.filter((a) => a.date === filterDate);
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter((a) =>
        a.patientName?.toLowerCase().includes(q) ||
        a.patientMobile?.includes(q) ||
        a.patientCode?.toLowerCase().includes(q) ||
        a.doctorName?.toLowerCase().includes(q)
      );
    }
    return list;
  }, [tabFiltered, filterDoctorId, filterDate, search]);

  useEffect(() => {
    setPage(1);
  }, [activeTab, search, filterDoctorId, filterDate]);

  const total = filteredAppointments.length;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const pagedAppointments = filteredAppointments.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <div className="page">
      <Breadcrumb items={[{ label: 'Appointments' }]} />
      <div className="page-header">
        <div>
          <h2 className="page-title">Appointment Management</h2>
          <p className="page-subtitle">Book and track patient appointments</p>
        </div>
        {!readOnly && (
          <button className="btn btn-primary" onClick={() => (showForm ? setShowForm(false) : openAddForm())}>
            {showForm ? 'Close' : '+ New Appointment'}
          </button>
        )}
      </div>

      {showForm && !readOnly && (
        <form className="card-form" onSubmit={handleSubmit}>
          {error && <div className="alert-error">{error}</div>}
          <div className="form-grid">
            <div>
              <label>Patient</label>
              <div style={{ position: 'relative', marginBottom: 6 }}>
                <input
                  value={patientSearch}
                  onChange={(e) => setPatientSearch(e.target.value)}
                  placeholder="Search by name, mobile or patient ID..."
                  style={{ width: '100%', paddingRight: 34 }}
                />
                <span style={{ position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)', color: '#9ca3af', fontSize: 14, pointerEvents: 'none' }}><SearchIcon /></span>
              </div>
              <Select required value={form.patientId} onChange={(e) => setForm({ ...form, patientId: e.target.value })}>
                <option value="">
                  {patientSearch.trim() ? `Select patient (${patientOptions.length} found)` : 'Select patient'}
                </option>
                {patientOptions.map((p) => (
                  <option key={p.id} value={p.id}>{p.name} - {p.patientId} - {p.primaryPhone}</option>
                ))}
              </Select>
            </div>
            <div>
              <label>Doctor</label>
              <Select required value={form.doctorId} onChange={(e) => setForm({ ...form, doctorId: e.target.value })}>
                <option value="">Select doctor</option>
                {doctors.map((d) => <option key={d.id} value={d.id}>{d.name} - {d.department}</option>)}
              </Select>
            </div>
            <div>
              <label>Visit Type</label>
              <Select required value={form.visitType} onChange={(e) => setForm({ ...form, visitType: e.target.value })}>
                <option value="New">New Visit</option>
                <option value="Follow-up">Follow-up</option>
              </Select>
            </div>
            <div>
              <label>Date</label>
              <DatePicker required min={todayStr()} value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
            </div>
            <div>
              <label>Time</label>
              <div style={{ display: 'flex', gap: 6 }}>
                <Select required value={timeParts.hour} onChange={(e) => updateTimePart('hour', e.target.value)}>
                  {HOURS_12.map((h) => <option key={h} value={h}>{h}</option>)}
                </Select>
                <Select value={timeParts.minute} onChange={(e) => updateTimePart('minute', e.target.value)}>
                  {MINUTES_5.map((m) => <option key={m} value={m}>{m}</option>)}
                </Select>
                <Select value={timeParts.period} onChange={(e) => updateTimePart('period', e.target.value)}>
                  <option value="AM">AM</option>
                  <option value="PM">PM</option>
                </Select>
              </div>
            </div>
            <div className="span-2">
              <label>Reason</label>
              <input value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} placeholder="Reason for visit" />
            </div>
          </div>
          <button className="btn btn-primary" type="submit">{editingId ? 'Update Appointment' : 'Book Appointment'}</button>
        </form>
      )}

      {!showForm && (
        <div className="mgmt-card">
          <div className="mgmt-toolbar">
          <div className="search-wrap">
            <input
              className="search-input"
              placeholder="Search By Name, Mobile, Patient ID..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <span className="search-icon"><SearchIcon /></span>
          </div>
          <div className="mgmt-filter-wrap">
            <button ref={filterBtnRef} type="button" className={'mgmt-filter-btn' + (showFilters ? ' active' : '')} onClick={() => setShowFilters((s) => !s)}>
              &#9660; Filter
            </button>
            <FilterDropdown
              open={showFilters}
              anchorRef={filterBtnRef}
              onClose={() => setShowFilters(false)}
              onReset={() => { setFilterDoctorId(''); setFilterDate(''); }}
              onApply={() => {}}
            >
              <div className="mgmt-filter-field">
                <label>Doctor</label>
                <Select value={filterDoctorId} onChange={(e) => setFilterDoctorId(e.target.value)}>
                  <option value="">All doctors</option>
                  {doctors.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </Select>
              </div>
              <div className="mgmt-filter-field">
                <label>Date</label>
                <DatePicker value={filterDate} onChange={(e) => setFilterDate(e.target.value)} />
              </div>
            </FilterDropdown>
          </div>
        </div>

        <div className="mgmt-tabs">
          {TABS.map((tab) => (
            <button
              key={tab}
              type="button"
              className={activeTab === tab ? 'mgmt-tab active' : 'mgmt-tab'}
              onClick={() => setActiveTab(tab)}
            >
              {tab}
            </button>
          ))}
        </div>

        <table className="table mgmt-table">
          <thead>
            <tr>
              <th>Patient Name</th><th>Mobile</th><th>Patient ID</th><th>Gender</th><th>Date</th><th>Time</th>
              <th>Doctor</th><th>Status</th><th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {pagedAppointments.map((a) => (
              <tr key={a.id}>
                <td>{a.patientName}</td>
                <td>{a.patientMobile || '-'}</td>
                <td>{a.patientCode || '-'}</td>
                <td>{a.patientGender || '-'}</td>
                <td>{formatDate(a.date)}</td>
                <td>{formatTime12(a.time)}</td>
                <td>{a.doctorName}</td>
                <td><span className={statusClass(statusLabel(a))}>{statusLabel(a)}</span></td>
                <td className="action-cell">
                  <ViewButton onClick={() => setViewAppointment(a)} />
                  {!readOnly && a.status === 'Scheduled' && (
                    <>
                      <EditButton onClick={() => openEditForm(a)} />
                      <button className="btn btn-sm btn-outline" onClick={() => updateStatus(a.id, 'Completed')}>Complete</button>
                      <button className="btn btn-sm btn-danger-outline" onClick={() => cancel(a.id)}>Cancel</button>
                    </>
                  )}
                </td>
              </tr>
            ))}
            {pagedAppointments.length === 0 && (
              <tr><td colSpan="9" className="empty-row">No Data</td></tr>
            )}
          </tbody>
        </table>

        <Pagination page={page} pages={pages} total={total} onPageChange={setPage} />
      </div>
      )}

      {viewAppointment && (() => {
        const viewPatient = patients.find((p) => p.id === viewAppointment.patientId);
        const timelineLabel = `Appointment ${viewAppointment.status === 'Scheduled' ? (viewAppointment.rescheduled ? 'Rescheduled' : 'Booked') : viewAppointment.status}`;
        return (
          <div className="modal-overlay appt-drawer-overlay" onClick={() => setViewAppointment(null)}>
            <div className="modal-card appt-detail-card" onClick={(e) => e.stopPropagation()}>
              <div className="appt-detail-header">
                <h3>Appointment Details</h3>
                <span className={statusClass(statusLabel(viewAppointment))}>{statusLabel(viewAppointment)}</span>
                <button type="button" className="appt-detail-close" onClick={() => setViewAppointment(null)} aria-label="Close">&times;</button>
              </div>

              <div className="appt-detail-body">
                <div className="appt-detail-sidebar">
                  <div className="appt-detail-name">{viewAppointment.patientName}</div>
                  <div className="appt-detail-field">
                    <label>Gender</label>
                    <span>{viewAppointment.patientGender || '-'}</span>
                  </div>
                  <div className="appt-detail-field">
                    <label>Age</label>
                    <span>{viewPatient?.age ?? '-'}</span>
                  </div>
                  <div className="appt-detail-field">
                    <label>Phone Number</label>
                    <span>{viewAppointment.patientMobile || '-'}</span>
                  </div>
                </div>

                <div className="appt-detail-main">
                  <div className="appt-detail-section">
                    <div className="appt-detail-section-header">Consultation Details</div>
                    <div className="appt-detail-section-body">
                      <div className="appt-detail-field">
                        <label>Doctor Name</label>
                        <span>{viewAppointment.doctorName}</span>
                      </div>
                      <div className="appt-detail-field">
                        <label>Consultation Date &amp; Time</label>
                        <span>{formatDate(viewAppointment.date)}, {formatTime12(viewAppointment.time)}</span>
                      </div>
                      <div className="appt-detail-field">
                        <label>Visit Type</label>
                        <span>{viewAppointment.visitType === 'Follow-up' ? 'Follow-up' : 'New Visit'}</span>
                      </div>
                      <div className="appt-detail-field">
                        <label>Reason</label>
                        <span>{viewAppointment.reason || '-'}</span>
                      </div>
                      <div className="appt-detail-field">
                        <label>Booked On</label>
                        <span>{formatDateTime(viewAppointment.createdAt)}</span>
                      </div>
                    </div>
                  </div>

                  <div className="appt-detail-section">
                    <div className="appt-detail-section-header">Timeline</div>
                    <div className="appt-detail-timeline-row">
                      <span style={{ color: statusColor(statusLabel(viewAppointment)) }}>{timelineLabel}</span>
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: 8 }}>
                    {!readOnly && viewAppointment.status === 'Scheduled' && (
                      <>
                        <button className="btn btn-sm btn-outline" onClick={() => { openEditForm(viewAppointment); setViewAppointment(null); }}>Edit</button>
                        <button className="btn btn-sm btn-primary" onClick={() => { updateStatus(viewAppointment.id, 'Completed'); setViewAppointment(null); }}>Complete</button>
                        <button className="btn btn-sm btn-danger-outline" onClick={() => { cancel(viewAppointment.id); setViewAppointment(null); }}>Cancel</button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
