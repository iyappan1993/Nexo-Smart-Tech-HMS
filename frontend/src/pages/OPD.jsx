import Select from '../components/Select.jsx';
import SearchIcon from '../components/SearchIcon.jsx';
import DatePicker from '../components/DatePicker.jsx';
import FilterDropdown from '../components/FilterDropdown';
import HmsModal from '../components/HmsModal.jsx';
import { useEffect, useMemo, useRef, useState } from 'react';
import api from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import Pagination from '../components/Pagination';
import VisitDetail, { statusBadge, statusLabel } from '../components/VisitDetail';
import AdmitModal from '../components/AdmitModal';
import { getPageSize } from '../utils/pagination';
import { formatDate, formatDateTime } from '../utils/date';
import Breadcrumb from '../components/Breadcrumb';

const todayStr = () => new Date().toLocaleDateString('en-CA');
const TABS = [
  { label: 'All', status: '' },
  { label: 'Waiting', status: 'Registered' },
  { label: 'In Consultation', status: 'In Consultation' },
  { label: 'Completed', status: 'Completed' },
  { label: 'Cancelled', status: 'Cancelled' }
];

function CheckInModal({ onClose, onDone }) {
  const toast = useToast();
  const [patients, setPatients] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [appointments, setAppointments] = useState([]);
  const [checkedIn, setCheckedIn] = useState(new Set());
  const [search, setSearch] = useState('');
  const [form, setForm] = useState({ appointmentId: '', patientId: '', doctorId: '', complaint: '' });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const today = todayStr();
    Promise.all([
      api.get('/patients'),
      api.get('/doctors'),
      api.get('/appointments', { params: { status: 'Scheduled', date: today } }),
      api.get('/visits', { params: { type: 'OPD', date: today, limit: 100 } })
    ]).then(([p, d, a, v]) => {
      setPatients(p.data);
      setDoctors(d.data);
      setAppointments(a.data);
      setCheckedIn(new Set(v.data.data.map((x) => x.appointmentId).filter(Boolean)));
    });
  }, []);

  const patientOptions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return patients.filter((p) => !q || p.name?.toLowerCase().includes(q) || p.patientId?.toLowerCase().includes(q) || p.primaryPhone?.includes(q));
  }, [patients, search]);
  const fromAppointment = !!form.appointmentId;

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const body = fromAppointment
        ? { appointmentId: form.appointmentId, complaint: form.complaint }
        : { patientId: form.patientId, doctorId: form.doctorId, complaint: form.complaint };
      const res = await api.post('/visits/opd', body);
      toast(`Checked in - token #${res.data.tokenNo}`);
      onDone(res.data);
    } catch (err) {
      const message = err.response?.data?.message || 'Something went wrong';
      setError(message);
      toast(message, 'error');
      setSaving(false);
    }
  };

  return (
    <HmsModal
      title="OPD Check-in"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-outline" type="button" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" type="submit" form="checkin-form" disabled={saving}>{saving ? 'Checking in...' : 'Check in'}</button>
        </>
      }
    >
      <form id="checkin-form" onSubmit={submit} className="hms-form">
        {error && <div className="alert-error">{error}</div>}
        <div className="hms-grid">
          <div className="span-2">
            <label>Today's Appointment</label>
            <Select value={form.appointmentId} onChange={(e) => setForm({ ...form, appointmentId: e.target.value })}>
              <option value="">Walk-in (no appointment)</option>
              {appointments.map((a) => (
                <option key={a.id} value={a.id} disabled={checkedIn.has(a.id)}>
                  {a.time} - {a.patientName} with {a.doctorName}{checkedIn.has(a.id) ? ' (checked in)' : ''}
                </option>
              ))}
            </Select>
          </div>

          {!fromAppointment && (
            <>
              <div className="span-2">
                <label>Patient</label>
                <div style={{ position: 'relative', marginBottom: 6 }}>
                  <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by name, mobile or patient ID..." style={{ paddingRight: 34 }} />
                  <span style={{ position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)', color: '#9ca3af', fontSize: 14, pointerEvents: 'none' }}><SearchIcon /></span>
                </div>
                <Select required value={form.patientId} onChange={(e) => setForm({ ...form, patientId: e.target.value })}>
                  <option value="">{search.trim() ? `Select patient (${patientOptions.length} found)` : 'Select patient'}</option>
                  {patientOptions.map((p) => <option key={p.id} value={p.id}>{p.name} - {p.patientId} - {p.primaryPhone}</option>)}
                </Select>
              </div>
              <div className="span-2">
                <label>Doctor</label>
                <Select required value={form.doctorId} onChange={(e) => setForm({ ...form, doctorId: e.target.value })}>
                  <option value="">Select doctor</option>
                  {doctors.map((d) => <option key={d.id} value={d.id}>{d.name} - {d.department}</option>)}
                </Select>
              </div>
            </>
          )}
          <div className="span-2">
            <label>Complaint / Reason</label>
            <input maxLength={500} value={form.complaint} onChange={(e) => setForm({ ...form, complaint: e.target.value })} placeholder={fromAppointment ? 'Defaults to the appointment reason' : 'Reason for visit'} />
          </div>
        </div>
      </form>
    </HmsModal>
  );
}

export default function OPD() {
  const { user } = useAuth();
  const canCheckIn = ['admin', 'receptionist', 'nurse'].includes(user?.role);

  const [visits, setVisits] = useState([]);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [summary, setSummary] = useState({});
  const [doctors, setDoctors] = useState([]);
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState('All');
  const [doctorId, setDoctorId] = useState('');
  const [date, setDate] = useState(todayStr());
  const [showFilters, setShowFilters] = useState(false);
  const [openId, setOpenId] = useState(null);
  const [checkIn, setCheckIn] = useState(false);
  const [admitFrom, setAdmitFrom] = useState(null);
  const filterBtnRef = useRef(null);

  const status = TABS.find((t) => t.label === tab)?.status || '';
  const load = () =>
    Promise.all([
      api.get('/visits', {
        params: {
          type: 'OPD',
          page,
          limit: getPageSize(),
          ...(search.trim() ? { search: search.trim() } : {}),
          ...(status ? { status } : {}),
          ...(doctorId ? { doctorId } : {}),
          ...(date ? { date } : {})
        }
      }),
      api.get('/visits/summary')
    ]).then(([list, sum]) => {
      setVisits(list.data.data);
      setPages(list.data.pages);
      setTotal(list.data.total);
      setSummary(sum.data);
    });

  useEffect(() => { api.get('/doctors').then((res) => setDoctors(res.data)); }, []);
  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [page, tab, doctorId, date, search]);

  // Any filter change goes back to the first page.
  const change = (setter) => (value) => {
    setter(value);
    setPage(1);
  };

  const cards = [
    { label: "Today's OPD", value: summary.opdToday ?? 0, color: '#2a78d6', icon: '\u{1FA7A}' },
    { label: 'Waiting', value: summary.opdWaiting ?? 0, color: '#ca8a04', icon: '\u{23F3}' },
    { label: 'In Consultation', value: summary.opdInConsultation ?? 0, color: '#7c3aed', icon: '\u{1F468}\u{200D}\u{2695}\u{FE0F}' },
    { label: 'Completed', value: summary.opdCompleted ?? 0, color: '#16a34a', icon: '\u{2705}' }
  ];

  return (
    <div className="page">
      <Breadcrumb items={[{ label: 'OPD' }]} />
      <div className="page-header">
        <div>
          <h2 className="page-title">OPD Management</h2>
          <p className="page-subtitle">Outpatient check-in, queue and consultations</p>
        </div>
        {canCheckIn && <button className="btn btn-primary" onClick={() => setCheckIn(true)}>+ Check-in</button>}
      </div>

      <div className="dash-stat-grid">
        {cards.map((c) => (
          <div className="dash-stat-card" key={c.label}>
            <div className="dash-stat-icon" style={{ background: `${c.color}1f`, color: c.color }}>{c.icon}</div>
            <div>
              <div className="dash-stat-value">{c.value}</div>
              <div className="dash-stat-label">{c.label}</div>
            </div>
          </div>
        ))}
      </div>

      <div className="mgmt-card">
        <div className="mgmt-toolbar">
          <div className="search-wrap">
            <input className="search-input" placeholder="Search By Name, Mobile, Patient ID, Visit No..." value={search} onChange={(e) => change(setSearch)(e.target.value)} />
            <span className="search-icon"><SearchIcon /></span>
          </div>
          <div className="mgmt-filter-wrap">
            <button ref={filterBtnRef} type="button" className={'mgmt-filter-btn' + (showFilters || doctorId || date !== todayStr() ? ' active' : '')} onClick={() => setShowFilters((s) => !s)}>
              &#9660; Filter
            </button>
            <FilterDropdown
              open={showFilters}
              anchorRef={filterBtnRef}
              onClose={() => setShowFilters(false)}
              onReset={() => { setDoctorId(''); setDate(''); setPage(1); }}
              onApply={() => {}}
            >
              <div className="mgmt-filter-field">
                <label>Doctor</label>
                <Select value={doctorId} onChange={(e) => change(setDoctorId)(e.target.value)}>
                  <option value="">All doctors</option>
                  {doctors.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </Select>
              </div>
              <div className="mgmt-filter-field">
                <label>Date</label>
                <DatePicker value={date} onChange={(e) => change(setDate)(e.target.value)} />
              </div>
            </FilterDropdown>
          </div>
        </div>

        <div className="mgmt-tabs">
          {TABS.map((t) => (
            <button key={t.label} type="button" className={tab === t.label ? 'mgmt-tab active' : 'mgmt-tab'} onClick={() => change(setTab)(t.label)}>{t.label}</button>
          ))}
        </div>

        <table className="table mgmt-table">
          <thead>
            <tr><th>Token</th><th>Visit No</th><th>Patient Name</th><th>Mobile</th><th>Doctor</th><th>Date</th><th>Checked In</th><th>Status</th><th>Actions</th></tr>
          </thead>
          <tbody>
            {visits.map((v) => (
              <tr key={v.id}>
                <td><strong>#{v.tokenNo}</strong></td>
                <td>{v.visitNo}</td>
                <td>{v.patientName}<div className="visit-sub">{v.patientCode}</div></td>
                <td>{v.patientMobile || '-'}</td>
                <td>{v.doctorName || '-'}</td>
                <td>{formatDate(v.date)}</td>
                <td>{formatDateTime(v.startedAt)}</td>
                <td><span className={statusBadge(v.status)}>{statusLabel(v.status)}</span></td>
                <td className="action-cell">
                  <button className="btn btn-sm btn-outline" onClick={() => setOpenId(v.id)}>{v.status === 'Registered' || v.status === 'In Consultation' ? 'Open' : 'View'}</button>
                </td>
              </tr>
            ))}
            {visits.length === 0 && <tr><td colSpan="9" className="empty-row">No Data</td></tr>}
          </tbody>
        </table>
        <Pagination page={page} pages={pages} total={total} onPageChange={setPage} />
      </div>

      {checkIn && (
        <CheckInModal
          onClose={() => setCheckIn(false)}
          onDone={(visit) => {
            setCheckIn(false);
            load();
            setOpenId(visit.id);
          }}
        />
      )}
      {openId && (
        <VisitDetail
          visitId={openId}
          onClose={() => setOpenId(null)}
          onChanged={load}
          onAdmit={(v) => { setOpenId(null); setAdmitFrom(v); }}
        />
      )}
      {admitFrom && <AdmitModal fromVisit={admitFrom} onClose={() => setAdmitFrom(null)} onDone={() => setAdmitFrom(null)} />}
    </div>
  );
}
