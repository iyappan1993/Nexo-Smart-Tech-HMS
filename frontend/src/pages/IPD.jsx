import Select from '../components/Select.jsx';
import SearchIcon from '../components/SearchIcon.jsx';
import FilterDropdown from '../components/FilterDropdown';
import HmsModal from '../components/HmsModal.jsx';
import { useEffect, useRef, useState } from 'react';
import api from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import Pagination from '../components/Pagination';
import VisitDetail, { statusBadge } from '../components/VisitDetail';
import AdmitModal from '../components/AdmitModal';
import { getPageSize } from '../utils/pagination';
import { formatDateTime } from '../utils/date';
import Breadcrumb from '../components/Breadcrumb';

const DAY_MS = 24 * 60 * 60 * 1000;
const daysSince = (from) => Math.max(1, Math.ceil((Date.now() - new Date(from)) / DAY_MS));
const TABS = ['Admitted', 'Discharged'];
const CONDITIONS = ['Recovered', 'Improved', 'Stable', 'Referred', 'LAMA', 'Absconded', 'Deceased'];

function DischargeModal({ visit, onClose, onDone }) {
  const toast = useToast();
  const [form, setForm] = useState({ condition: '', summary: '', followUp: '' });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const res = await api.post(`/beds/${visit.bedId}/discharge`, { ...form, notes: form.summary });
      if (res.data.warning) toast(res.data.warning, 'error');
      else toast('Patient discharged and bill generated');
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
      title={`Discharge - ${visit.patientName}`}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-outline" type="button" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" type="submit" form="discharge-form" disabled={saving}>{saving ? 'Discharging...' : 'Discharge & Bill'}</button>
        </>
      }
    >
      <form id="discharge-form" onSubmit={submit} className="hms-form">
        {error && <div className="alert-error">{error}</div>}
        <p className="hms-hint">Bed {visit.bedNumber} will be freed and a bill generated from every bed stay plus any added charges.</p>
        <div className="hms-grid">
          <div className="span-2">
            <label>Condition at Discharge</label>
            <Select required value={form.condition} onChange={(e) => setForm({ ...form, condition: e.target.value })}>
              <option value="">Select condition</option>
              {CONDITIONS.map((c) => <option key={c}>{c}</option>)}
            </Select>
          </div>
          <div className="span-2">
            <label>Discharge Summary</label>
            <textarea rows={4} maxLength={2000} value={form.summary} onChange={(e) => setForm({ ...form, summary: e.target.value })} placeholder="Course in hospital, treatment given, medication on discharge..." />
          </div>
          <div className="span-2">
            <label>Follow-up Instructions</label>
            <input maxLength={500} value={form.followUp} onChange={(e) => setForm({ ...form, followUp: e.target.value })} placeholder="e.g. Review after 1 week" />
          </div>
        </div>
      </form>
    </HmsModal>
  );
}

export default function IPD() {
  const { user } = useAuth();
  const canManage = ['admin', 'receptionist', 'nurse'].includes(user?.role);

  const [visits, setVisits] = useState([]);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [summary, setSummary] = useState({});
  const [doctors, setDoctors] = useState([]);
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState('Admitted');
  const [doctorId, setDoctorId] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [openId, setOpenId] = useState(null);
  const [admit, setAdmit] = useState(false);
  const [discharge, setDischarge] = useState(null);
  const filterBtnRef = useRef(null);

  const load = () =>
    Promise.all([
      api.get('/visits', {
        params: {
          type: 'IPD',
          status: tab === 'Admitted' ? 'open' : 'Discharged',
          page,
          limit: getPageSize(),
          ...(search.trim() ? { search: search.trim() } : {}),
          ...(doctorId ? { doctorId } : {})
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
  }, [page, tab, doctorId, search]);

  // Any filter change goes back to the first page.
  const change = (setter) => (value) => {
    setter(value);
    setPage(1);
  };

  const cards = [
    { label: 'Admitted Now', value: summary.ipdAdmitted ?? 0, color: '#dc2626', icon: '\u{1F6CF}\u{FE0F}' },
    { label: 'Discharged Today', value: summary.ipdDischargedToday ?? 0, color: '#16a34a', icon: '\u{2705}' }
  ];
  const isAdmitted = tab === 'Admitted';

  return (
    <div className="page">
      <Breadcrumb items={[{ label: 'IPD' }]} />
      <div className="page-header">
        <div>
          <h2 className="page-title">IPD Management</h2>
          <p className="page-subtitle">Inpatient admissions, daily rounds, charges and discharge</p>
        </div>
        {canManage && <button className="btn btn-primary" onClick={() => setAdmit(true)}>+ Admit Patient</button>}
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
            <button ref={filterBtnRef} type="button" className={'mgmt-filter-btn' + (showFilters || doctorId ? ' active' : '')} onClick={() => setShowFilters((s) => !s)}>
              &#9660; Filter
            </button>
            <FilterDropdown
              open={showFilters}
              anchorRef={filterBtnRef}
              onClose={() => setShowFilters(false)}
              onReset={() => { setDoctorId(''); setPage(1); }}
              onApply={() => {}}
            >
              <div className="mgmt-filter-field">
                <label>Doctor</label>
                <Select value={doctorId} onChange={(e) => change(setDoctorId)(e.target.value)}>
                  <option value="">All doctors</option>
                  {doctors.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </Select>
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
            <tr><th>Visit No</th><th>Patient Name</th><th>Mobile</th><th>{isAdmitted ? 'Bed' : 'Last Bed'}</th><th>Doctor</th><th>Admitted</th><th>{isAdmitted ? 'Days' : 'Discharged'}</th><th>Status</th><th>Actions</th></tr>
          </thead>
          <tbody>
            {visits.map((v) => (
              <tr key={v.id}>
                <td>{v.visitNo}</td>
                <td>{v.patientName}<div className="visit-sub">{v.patientCode}</div></td>
                <td>{v.patientMobile || '-'}</td>
                <td>{v.bedNumber ? `${v.bedNumber} (${v.ward})` : '-'}</td>
                <td>{v.doctorName || '-'}</td>
                <td>{formatDateTime(v.startedAt)}</td>
                <td>{isAdmitted ? daysSince(v.startedAt) : formatDateTime(v.endedAt)}</td>
                <td><span className={statusBadge(v.status)}>{v.status}</span></td>
                <td className="action-cell">
                  <button className="btn btn-sm btn-outline" onClick={() => setOpenId(v.id)}>{isAdmitted ? 'Open' : 'View'}</button>
                  {isAdmitted && canManage && <button className="btn btn-sm btn-danger-outline" onClick={() => setDischarge(v)}>Discharge</button>}
                </td>
              </tr>
            ))}
            {visits.length === 0 && <tr><td colSpan="9" className="empty-row">No Data</td></tr>}
          </tbody>
        </table>
        <Pagination page={page} pages={pages} total={total} onPageChange={setPage} />
      </div>

      {admit && <AdmitModal onClose={() => setAdmit(false)} onDone={() => { setAdmit(false); load(); }} />}
      {openId && (
        <VisitDetail
          visitId={openId}
          onClose={() => setOpenId(null)}
          onChanged={load}
          onDischarge={(v) => setDischarge(v)}
        />
      )}
      {discharge && <DischargeModal visit={discharge} onClose={() => setDischarge(null)} onDone={() => { setDischarge(null); setOpenId(null); load(); }} />}
    </div>
  );
}
