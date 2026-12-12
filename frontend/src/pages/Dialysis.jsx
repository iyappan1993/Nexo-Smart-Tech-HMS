import { useEffect, useRef, useState } from 'react';
import Select from '../components/Select.jsx';
import SearchIcon from '../components/SearchIcon.jsx';
import DatePicker from '../components/DatePicker.jsx';
import FilterDropdown from '../components/FilterDropdown';
import HmsModal from '../components/HmsModal.jsx';
import Pagination from '../components/Pagination';
import PatientSelect from '../components/PatientSelect';
import StatCards from '../components/StatCards';
import Breadcrumb from '../components/Breadcrumb';
import api from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useConfirm } from '../context/ConfirmContext';
import { getPageSize } from '../utils/pagination';
import { formatDate, formatDateTime } from '../utils/date';

const todayStr = () => new Date().toLocaleDateString('en-CA');
const TYPES = ['Hemodialysis', 'Peritoneal Dialysis', 'CRRT', 'SLED'];
const SHIFTS = ['Morning', 'Afternoon', 'Evening', 'Night'];
const ACCESS = ['AV Fistula', 'AV Graft', 'Central Venous Catheter', 'Peritoneal Catheter', 'Other'];
const TABS = ['All', 'Scheduled', 'In Progress', 'Completed', 'Cancelled'];
const STATUS_BADGE = {
  Scheduled: 'badge badge-yellow',
  'In Progress': 'badge badge-blue',
  Completed: 'badge badge-green',
  Cancelled: 'badge badge-gray'
};

const toForm = (s) => ({
  type: s.type, date: s.date, shift: s.shift, machineNo: s.machineNo, technician: s.technician || '',
  accessType: s.accessType || '', dialyzer: s.dialyzer || '', heparin: s.heparin || '',
  durationHours: s.durationHours ?? '', bloodFlowRate: s.bloodFlowRate ?? '', dryWeight: s.dryWeight ?? '', ufGoal: s.ufGoal ?? '', fee: s.fee ?? '',
  preWeight: s.preWeight ?? '', postWeight: s.postWeight ?? '', preBP: s.preBP || '', postBP: s.postBP || '', ufAchieved: s.ufAchieved ?? '',
  complications: s.complications || '', notes: s.notes || ''
});

// Schedules a new session, or reschedules/edits one that has not started yet.
function ScheduleModal({ session, onClose, onDone }) {
  const toast = useToast();
  const [doctors, setDoctors] = useState([]);
  const [patientId, setPatientId] = useState(session?.patientId || '');
  const [doctorId, setDoctorId] = useState(session?.doctorId || '');
  const [form, setForm] = useState(
    session
      ? toForm(session)
      : { type: 'Hemodialysis', date: todayStr(), shift: '', machineNo: '', technician: '', accessType: '', dialyzer: '', heparin: '', durationHours: 4, bloodFlowRate: '', dryWeight: '', ufGoal: '', fee: '' }
  );
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  useEffect(() => { api.get('/doctors').then((res) => setDoctors(res.data)); }, []);

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const body = { ...form, doctorId };
      if (session) await api.put(`/dialysis/${session.id}`, body);
      else await api.post('/dialysis', { ...body, patientId });
      toast(session ? 'Session updated' : 'Session scheduled');
      onDone();
    } catch (err) {
      const message = err.response?.data?.message || 'Something went wrong';
      setError(message);
      toast(message, 'error');
      setSaving(false);
    }
  };

  return (
    <HmsModal
      wide
      title={session ? `Edit Session - ${session.sessionNo}` : 'Schedule Dialysis Session'}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-outline" type="button" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" type="submit" form="dialysis-form" disabled={saving}>{saving ? 'Saving...' : 'Save'}</button>
        </>
      }
    >
      <form id="dialysis-form" onSubmit={submit} className="hms-form">
        {error && <div className="alert-error">{error}</div>}
        <div className="hms-grid">
          <div className="span-2">
            <label>Patient</label>
            <PatientSelect required disabled={!!session} value={patientId} onChange={setPatientId} />
            {session && <div className="detail-field-value" style={{ marginTop: 6 }}>{session.patientName} ({session.patientCode})</div>}
          </div>
          <div>
            <label>Doctor</label>
            <Select value={doctorId} onChange={(e) => setDoctorId(e.target.value)}>
              <option value="">Select doctor (optional)</option>
              {doctors.map((d) => <option key={d.id} value={d.id}>{d.name} - {d.department}</option>)}
            </Select>
          </div>
          <div>
            <label>Dialysis Type</label>
            <Select required value={form.type} onChange={set('type')}>
              {TYPES.map((t) => <option key={t}>{t}</option>)}
            </Select>
          </div>
          <div>
            <label>Date</label>
            <DatePicker min={todayStr()} value={form.date} onChange={set('date')} />
          </div>
          <div>
            <label>Shift</label>
            <Select required value={form.shift} onChange={set('shift')}>
              <option value="">Select shift</option>
              {SHIFTS.map((s) => <option key={s}>{s}</option>)}
            </Select>
          </div>
          <div>
            <label>Machine</label>
            <input required maxLength={20} value={form.machineNo} onChange={set('machineNo')} placeholder="e.g. HD-01" />
          </div>
          <div>
            <label>Technician / Nurse</label>
            <input maxLength={80} value={form.technician} onChange={set('technician')} />
          </div>
          <div>
            <label>Vascular Access</label>
            <Select value={form.accessType} onChange={set('accessType')}>
              <option value="">Select access</option>
              {ACCESS.map((a) => <option key={a}>{a}</option>)}
            </Select>
          </div>
          <div>
            <label>Dialyzer</label>
            <input maxLength={60} value={form.dialyzer} onChange={set('dialyzer')} placeholder="e.g. FX60" />
          </div>
          <div>
            <label>Duration (hours)</label>
            <input type="number" min="0.5" max="24" step="0.5" value={form.durationHours} onChange={set('durationHours')} />
          </div>
          <div>
            <label>Blood Flow (mL/min)</label>
            <input type="number" min="0" max="600" value={form.bloodFlowRate} onChange={set('bloodFlowRate')} />
          </div>
          <div>
            <label>Heparin</label>
            <input maxLength={60} value={form.heparin} onChange={set('heparin')} placeholder="e.g. 2000 IU bolus" />
          </div>
          <div>
            <label>Dry Weight (kg)</label>
            <input type="number" min="0" step="0.1" value={form.dryWeight} onChange={set('dryWeight')} />
          </div>
          <div>
            <label>UF Goal (L)</label>
            <input type="number" min="0" max="20" step="0.1" value={form.ufGoal} onChange={set('ufGoal')} />
          </div>
          <div>
            <label>Session Fee ({'₹'})</label>
            <input type="number" min="0" value={form.fee} onChange={set('fee')} placeholder="Billed when the session is completed" />
          </div>
        </div>
      </form>
    </HmsModal>
  );
}

function SessionDetail({ sessionId, onClose, onChanged, onEdit }) {
  const { user } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const role = user?.role;
  const isClinical = ['admin', 'doctor', 'nurse'].includes(role);
  const canSchedule = ['admin', 'receptionist', 'doctor', 'nurse'].includes(role);

  const [s, setS] = useState(null);
  const [form, setForm] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = () =>
    api.get(`/dialysis/${sessionId}`).then((res) => {
      setS(res.data);
      setForm(toForm(res.data));
    }).catch(() => {
      toast('Could not load this session', 'error');
      onClose();
    });
  useEffect(() => { load(); }, [sessionId]);
  if (!s || !form) return null;

  const scheduled = s.status === 'Scheduled';
  const running = s.status === 'In Progress';
  const active = scheduled || running;
  const canRecord = active && isClinical;
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  const run = async (action, success) => {
    setBusy(true);
    setError('');
    try {
      const res = await action();
      if (success) toast(success);
      await load();
      onChanged?.();
      return res;
    } catch (err) {
      const message = err.response?.data?.message || 'Something went wrong';
      setError(message);
      toast(message, 'error');
      return null;
    } finally {
      setBusy(false);
    }
  };

  const save = () => run(() => api.put(`/dialysis/${s.id}`, form), 'Saved');
  const start = () => run(() => api.post(`/dialysis/${s.id}/start`, { preWeight: form.preWeight, preBP: form.preBP }), 'Session started');
  const complete = async () => {
    const msg = form.fee > 0 ? `Finish this session and raise a bill of ₹${form.fee}?` : 'Finish this session? No fee is set, so no bill will be raised.';
    if (!(await confirm({ title: 'Complete Session', message: msg, confirmText: 'Complete', variant: 'primary' }))) return;
    run(() => api.post(`/dialysis/${s.id}/complete`, form), 'Session completed');
  };
  const cancel = async () => {
    if (!(await confirm({ title: 'Cancel Session', message: `Cancel ${s.sessionNo} for ${s.patientName}?`, confirmText: 'Cancel session' }))) return;
    run(() => api.post(`/dialysis/${s.id}/cancel`), 'Session cancelled');
  };

  const weightLoss = s.preWeight != null && s.postWeight != null ? (s.preWeight - s.postWeight).toFixed(1) : null;

  const footer = (
    <>
      {scheduled && canSchedule && <button className="btn btn-danger-outline" disabled={busy} onClick={cancel} style={{ marginRight: 'auto' }}>Cancel Session</button>}
      <button className="btn btn-outline" onClick={onClose}>Close</button>
      {scheduled && canSchedule && <button className="btn btn-outline" onClick={() => onEdit(s)}>Reschedule / Edit</button>}
      {canRecord && <button className="btn btn-outline" disabled={busy} onClick={save}>Save</button>}
      {scheduled && isClinical && <button className="btn btn-primary" disabled={busy} onClick={start}>Start Session</button>}
      {running && isClinical && <button className="btn btn-primary" disabled={busy} onClick={complete}>Complete &amp; Bill</button>}
    </>
  );

  return (
    <HmsModal
      drawer
      title={`Dialysis · ${s.sessionNo}`}
      badge={<span className={STATUS_BADGE[s.status]}>{s.status}</span>}
      onClose={onClose}
      footer={footer}
    >
      <div className="appt-detail-body" style={{ padding: 0 }}>
        <div className="appt-detail-sidebar">
          <div className="appt-detail-name">{s.patientName}</div>
          <div className="appt-detail-field"><label>Patient ID</label><span>{s.patientCode || '-'}</span></div>
          <div className="appt-detail-field"><label>Phone Number</label><span>{s.patientMobile || '-'}</span></div>
          <div className="appt-detail-field"><label>Doctor</label><span>{s.doctorName ? `Dr. ${s.doctorName}` : '-'}</span></div>
          <div className="appt-detail-field"><label>Type</label><span>{s.type}</span></div>
          <div className="appt-detail-field"><label>Date / Shift</label><span>{formatDate(s.date)} · {s.shift}</span></div>
          <div className="appt-detail-field"><label>Machine</label><span>{s.machineNo}</span></div>
          <div className="appt-detail-field"><label>Technician</label><span>{s.technician || '-'}</span></div>
          <div className="appt-detail-field"><label>Access</label><span>{s.accessType || '-'}</span></div>
          <div className="appt-detail-field"><label>Dialyzer</label><span>{s.dialyzer || '-'}</span></div>
          <div className="appt-detail-field"><label>Duration</label><span>{s.durationHours} hrs{s.bloodFlowRate ? ` · ${s.bloodFlowRate} mL/min` : ''}</span></div>
          {s.startedAt && <div className="appt-detail-field"><label>Started</label><span>{formatDateTime(s.startedAt)}</span></div>}
          {s.endedAt && <div className="appt-detail-field"><label>Ended</label><span>{formatDateTime(s.endedAt)}</span></div>}
          {s.invoiceNo && <div className="appt-detail-field"><label>Invoice</label><span>{s.invoiceNo} · {s.invoiceStatus}</span></div>}
        </div>

        <div className="appt-detail-main">
          {error && <div className="alert-error">{error}</div>}

          <div className="appt-detail-section">
            <div className="appt-detail-section-header">Pre-Dialysis</div>
            <div className="visit-section-body hms-form">
              <div className="hms-grid">
                <div>
                  <label>Dry Weight (kg)</label>
                  <input disabled value={form.dryWeight} readOnly placeholder="-" />
                </div>
                <div>
                  <label>Pre Weight (kg)</label>
                  <input type="number" min="0" step="0.1" disabled={!canRecord} value={form.preWeight} onChange={set('preWeight')} />
                </div>
                <div>
                  <label>Pre BP (mmHg)</label>
                  <input maxLength={10} placeholder="120/80" disabled={!canRecord} value={form.preBP} onChange={set('preBP')} />
                </div>
                <div>
                  <label>UF Goal (L)</label>
                  <input disabled readOnly value={form.ufGoal} placeholder="-" />
                </div>
              </div>
            </div>
          </div>

          <div className="appt-detail-section">
            <div className="appt-detail-section-header">Post-Dialysis</div>
            <div className="visit-section-body hms-form">
              <div className="hms-grid">
                <div>
                  <label>Post Weight (kg)</label>
                  <input type="number" min="0" step="0.1" disabled={!canRecord || !running} value={form.postWeight} onChange={set('postWeight')} />
                </div>
                <div>
                  <label>Post BP (mmHg)</label>
                  <input maxLength={10} placeholder="120/80" disabled={!canRecord || !running} value={form.postBP} onChange={set('postBP')} />
                </div>
                <div>
                  <label>UF Achieved (L)</label>
                  <input type="number" min="0" max="20" step="0.1" disabled={!canRecord || !running} value={form.ufAchieved} onChange={set('ufAchieved')} />
                </div>
                <div>
                  <label>Weight Loss</label>
                  <input disabled readOnly value={weightLoss != null ? `${weightLoss} kg` : '-'} />
                </div>
                <div className="span-2">
                  <label>Complications</label>
                  <input maxLength={500} placeholder="e.g. hypotension, cramps, none" disabled={!canRecord} value={form.complications} onChange={set('complications')} />
                </div>
                <div className="span-2">
                  <label>Notes</label>
                  <textarea rows={3} maxLength={1000} disabled={!canRecord} value={form.notes} onChange={set('notes')} />
                </div>
              </div>
            </div>
          </div>

          <div className="appt-detail-section">
            <div className="appt-detail-section-header">Billing</div>
            <div className="visit-section-body hms-form">
              <label>Session Fee ({'₹'})</label>
              <input type="number" min="0" disabled={!canRecord} value={form.fee} onChange={set('fee')} />
              <p className="hms-hint" style={{ margin: '10px 0 0' }}>
                {s.invoiceNo ? 'Payment is managed in Billing.' : 'The invoice is raised when the session is completed.'}
              </p>
            </div>
          </div>
        </div>
      </div>
    </HmsModal>
  );
}

export default function Dialysis() {
  const { user } = useAuth();
  const canSchedule = ['admin', 'receptionist', 'doctor', 'nurse'].includes(user?.role);

  const [sessions, setSessions] = useState([]);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [summary, setSummary] = useState({});
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState('All');
  const [date, setDate] = useState(todayStr());
  const [showFilters, setShowFilters] = useState(false);
  const [openId, setOpenId] = useState(null);
  const [editing, setEditing] = useState(null); // null | 'new' | session
  const filterBtnRef = useRef(null);

  const load = () =>
    Promise.all([
      api.get('/dialysis', {
        params: {
          page,
          limit: getPageSize(),
          ...(search.trim() ? { search: search.trim() } : {}),
          ...(tab !== 'All' ? { status: tab } : {}),
          ...(date ? { date } : {})
        }
      }),
      api.get('/dialysis/summary')
    ]).then(([list, sum]) => {
      setSessions(list.data.data);
      setPages(list.data.pages);
      setTotal(list.data.total);
      setSummary(sum.data);
    });

  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [page, tab, date, search]);

  const change = (setter) => (value) => {
    setter(value);
    setPage(1);
  };

  const cards = [
    { label: 'Scheduled Today', value: summary.scheduledToday ?? 0, color: '#ca8a04', icon: '\u{1F4C5}' },
    { label: 'In Progress', value: summary.inProgress ?? 0, color: '#2a78d6', icon: '\u{1FA78}' },
    { label: 'Completed Today', value: summary.completedToday ?? 0, color: '#16a34a', icon: '\u{2705}' },
    { label: 'Machines Running', value: summary.machinesInUse ?? 0, color: '#7c3aed', icon: '\u{2699}\u{FE0F}' }
  ];

  return (
    <div className="page">
      <Breadcrumb items={[{ label: 'Dialysis' }]} />
      <div className="page-header">
        <div>
          <h2 className="page-title">Dialysis</h2>
          <p className="page-subtitle">Session scheduling, machine allocation, pre/post records and billing</p>
        </div>
        {canSchedule && <button className="btn btn-primary" onClick={() => setEditing('new')}>+ Schedule Session</button>}
      </div>

      <StatCards cards={cards} />

      <div className="mgmt-card">
        <div className="mgmt-toolbar">
          <div className="search-wrap">
            <input className="search-input" placeholder="Search By Name, Mobile, Session No, Machine..." value={search} onChange={(e) => change(setSearch)(e.target.value)} />
            <span className="search-icon"><SearchIcon /></span>
          </div>
          <div className="mgmt-filter-wrap">
            <button ref={filterBtnRef} type="button" className={'mgmt-filter-btn' + (showFilters || date !== todayStr() ? ' active' : '')} onClick={() => setShowFilters((s) => !s)}>
              &#9660; Filter
            </button>
            <FilterDropdown
              open={showFilters}
              anchorRef={filterBtnRef}
              onClose={() => setShowFilters(false)}
              onReset={() => { setDate(''); setPage(1); }}
              onApply={() => {}}
            >
              <div className="mgmt-filter-field">
                <label>Date</label>
                <DatePicker value={date} onChange={(e) => change(setDate)(e.target.value)} />
              </div>
            </FilterDropdown>
          </div>
        </div>

        <div className="mgmt-tabs">
          {TABS.map((t) => (
            <button key={t} type="button" className={tab === t ? 'mgmt-tab active' : 'mgmt-tab'} onClick={() => change(setTab)(t)}>{t}</button>
          ))}
        </div>

        <table className="table mgmt-table">
          <thead>
            <tr><th>Session</th><th>Patient</th><th>Type</th><th>Date</th><th>Shift</th><th>Machine</th><th>Doctor</th><th>Status</th><th>Actions</th></tr>
          </thead>
          <tbody>
            {sessions.map((s) => (
              <tr key={s.id}>
                <td>{s.sessionNo}</td>
                <td>{s.patientName}<div className="visit-sub">{s.patientCode}</div></td>
                <td>{s.type}</td>
                <td>{formatDate(s.date)}</td>
                <td>{s.shift}</td>
                <td>{s.machineNo}</td>
                <td>{s.doctorName || '-'}</td>
                <td><span className={STATUS_BADGE[s.status]}>{s.status}</span></td>
                <td className="action-cell"><button className="btn btn-sm btn-outline" onClick={() => setOpenId(s.id)}>{s.status === 'Scheduled' || s.status === 'In Progress' ? 'Open' : 'View'}</button></td>
              </tr>
            ))}
            {sessions.length === 0 && <tr><td colSpan="9" className="empty-row">No Data</td></tr>}
          </tbody>
        </table>
        <Pagination page={page} pages={pages} total={total} onPageChange={setPage} />
      </div>

      {editing && (
        <ScheduleModal
          session={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onDone={() => { setEditing(null); load(); }}
        />
      )}
      {openId && !editing && (
        <SessionDetail sessionId={openId} onClose={() => setOpenId(null)} onChanged={load} onEdit={(s) => setEditing(s)} />
      )}
    </div>
  );
}
