import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Select from '../components/Select.jsx';
import SearchIcon from '../components/SearchIcon.jsx';
import DatePicker from '../components/DatePicker.jsx';
import FilterDropdown from '../components/FilterDropdown';
import HmsModal from '../components/HmsModal.jsx';
import Pagination from '../components/Pagination';
import StatCards from '../components/StatCards';
import Breadcrumb from '../components/Breadcrumb';
import { statusBadge, statusLabel } from '../components/VisitDetail';
import api from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { getPageSize } from '../utils/pagination';
import { formatDate, formatDateTime } from '../utils/date';

const TYPE_TABS = [
  { label: 'All Patients', type: '' },
  { label: 'In-patients (IPD)', type: 'IPD' },
  { label: 'Out-patients (OPD)', type: 'OPD' },
  { label: 'Emergency (ER)', type: 'ER' }
];
const STATUS_TABS = [
  { label: 'Any status', status: '' },
  { label: 'Still In', status: 'active' },
  { label: 'Discharged / Completed', status: 'done' }
];

const CONDITIONS = ['Recovered', 'Improved', 'Stable', 'Referred', 'LAMA', 'Absconded', 'Deceased'];
const TYPE_LABELS = { IPD: 'In-patient', OPD: 'Out-patient', ER: 'Emergency' };
const TYPE_BADGES = { IPD: 'badge badge-blue', OPD: 'badge badge-gray', ER: 'badge badge-red' };
const typeLabel = (type) => TYPE_LABELS[type] || type;
const documentTitle = (d) => {
  if (d.type === 'OPD') return 'Out-patient Visit Summary';
  if (d.type === 'ER') {
    if (!d.closed) return 'Interim Emergency Summary (case still open)';
    return d.status === 'Referred' ? 'Referral Summary' : 'Emergency Discharge Summary';
  }
  return d.status === 'Discharged' ? 'Discharge Summary' : 'Interim Summary (patient still admitted)';
};
const schedule = (m) => [m.dose, m.frequency, m.days && `${m.days} days`].filter(Boolean).join(' · ') || '-';

const vitalsText = (v = {}) =>
  [
    v.bp && `BP ${v.bp}`,
    v.pulse != null && `Pulse ${v.pulse}`,
    v.temperature != null && `Temp ${v.temperature}°F`,
    v.spo2 != null && `SpO2 ${v.spo2}%`,
    v.respRate != null && `RR ${v.respRate}`,
    v.weight != null && `Weight ${v.weight} kg`,
    v.height != null && `Height ${v.height} cm`
  ].filter(Boolean).join(', ');

function Block({ title, children }) {
  return (
    <div className="ds-block">
      <h4>{title}</h4>
      {children}
    </div>
  );
}

// The summary itself. Rendered inside the dialog and again, hidden, as the printable copy.
function SummaryDocument({ d }) {
  const isIpd = d.type === 'IPD';
  const isEr = d.type === 'ER';
  const vitals = vitalsText(d.vitals);
  const field = (label, value) => <div><span>{label}</span>{value || '-'}</div>;

  return (
    <div className="ds-doc">
      <div className="ds-head">
        <div className="ds-hospital">Nexo Smart Tech Hospital</div>
        <div className="ds-title">{documentTitle(d)}</div>
      </div>

      <div className="ds-fields">
        {field('Patient', d.patientName)}
        {field('Patient ID', d.patientCode)}
        {field('Gender / Age', [d.patientGender, d.patientAge != null && `${d.patientAge} yrs`].filter(Boolean).join(' · '))}
        {field('Blood Group', d.patientBloodGroup)}
        {field('Phone', d.patientMobile)}
        {field('Address', d.patientAddress)}
        {field('Visit No', `${d.visitNo} (${typeLabel(d.type)})`)}
        {field('Doctor', d.doctorName && `Dr. ${d.doctorName}${d.doctorQualification ? `, ${d.doctorQualification}` : ''}`)}
        {field('Department', d.department)}
        {field(isIpd ? 'Admitted On' : isEr ? 'Arrived On' : 'Visited On', formatDateTime(d.inAt))}
        {field(isIpd ? 'Discharged On' : isEr ? 'Left Emergency On' : 'Closed On', d.outAt ? formatDateTime(d.outAt) : '')}
        {field(isIpd ? 'Condition at Discharge' : isEr ? 'Outcome' : 'Status', isIpd ? d.condition : statusLabel(d.status))}
        {isEr && field('Arrival', d.arrivalMode)}
      </div>

      <Block title="Allergies"><p>{d.allergies.length > 0 ? <strong>{d.allergies.join(', ')}</strong> : 'None recorded'}</p></Block>

      <Block title="Presenting Complaint"><p>{d.complaint || '-'}</p></Block>
      <Block title="Diagnosis"><p>{d.diagnosis || '-'}</p></Block>
      {vitals && <Block title={isIpd ? 'Vitals (latest recorded on the visit)' : 'Vitals'}><p>{vitals}</p></Block>}
      {isIpd && <Block title="Course in Hospital / Discharge Summary"><p>{d.summary || '-'}</p></Block>}
      {isEr && <Block title="Treatment Given"><p>{d.summary || '-'}</p></Block>}
      <Block title="Advice / Treatment Plan"><p>{d.advice || '-'}</p></Block>
      {isEr && d.disposition && <Block title="Disposition"><p>{d.disposition}</p></Block>}

      {d.investigations.length > 0 && (
        <Block title="Investigations">
          <table>
            <thead><tr><th>Test</th><th>Result</th><th>Ordered</th></tr></thead>
            <tbody>
              {d.investigations.map((t, i) => <tr key={i}><td>{t.name}</td><td className="ds-pre">{t.result || 'Result pending'}</td><td>{formatDate(t.orderedAt)}</td></tr>)}
            </tbody>
          </table>
        </Block>
      )}

      {d.medicines.length > 0 && (
        <Block title="Medicines">
          <table>
            <thead><tr><th>Medicine</th><th>How to take</th><th>Instructions</th><th>Qty</th><th>Date</th></tr></thead>
            <tbody>
              {d.medicines.map((m, i) => <tr key={i}><td>{m.name}</td><td>{schedule(m)}</td><td>{m.instructions || '-'}</td><td>{m.quantity}</td><td>{formatDate(m.at)}</td></tr>)}
            </tbody>
          </table>
        </Block>
      )}

      {d.stays.length > 0 && (
        <Block title="Bed / Ward History">
          <table>
            <thead><tr><th>Bed</th><th>Ward</th><th>From</th><th>To</th></tr></thead>
            <tbody>
              {d.stays.map((s) => (
                <tr key={s.id}><td>{s.bedNumber}</td><td>{s.ward}</td><td>{formatDateTime(s.from)}</td><td>{s.to ? formatDateTime(s.to) : 'Current'}</td></tr>
              ))}
            </tbody>
          </table>
        </Block>
      )}

      {d.progress.length > 0 && (
        <Block title={isEr ? 'Treatment Notes' : 'Progress Notes'}>
          <table>
            <thead><tr><th>Date</th><th>By</th><th>Note</th></tr></thead>
            <tbody>
              {d.progress.map((p) => (
                <tr key={p.id}><td>{formatDateTime(p.at)}</td><td>{p.byName} ({p.kind})</td><td>{p.text}{p.vitals && <div>{vitalsText(p.vitals)}</div>}</td></tr>
              ))}
            </tbody>
          </table>
        </Block>
      )}

      <Block title="Follow-up">
        <p>{[d.followUpDate && `Review on ${formatDate(d.followUpDate)}`, d.followUpNotes].filter(Boolean).join(' — ') || '-'}</p>
      </Block>

      {d.bills.length > 0 && (
        <Block title="Bills">
          <table>
            <thead><tr><th>Invoice</th><th>For</th><th>Status</th><th className="ds-num">Amount</th></tr></thead>
            <tbody>
              {d.bills.map((b) => <tr key={b.invoiceNo}><td>{b.invoiceNo}</td><td>{b.what}</td><td>{b.status}</td><td className="ds-num">₹{b.amount}</td></tr>)}
              <tr><td colSpan="3"><strong>Total billed</strong></td><td className="ds-num"><strong>₹{d.totals.billed}</strong></td></tr>
              <tr><td colSpan="3">Paid</td><td className="ds-num">₹{d.totals.paid}</td></tr>
              {d.totals.insurer > 0 && <tr><td colSpan="3">Awaiting insurer</td><td className="ds-num">₹{d.totals.insurer}</td></tr>}
              <tr><td colSpan="3"><strong>Balance due</strong></td><td className="ds-num"><strong>₹{d.totals.due}</strong></td></tr>
            </tbody>
          </table>
        </Block>
      )}

      {d.unbilled.length > 0 && (
        <Block title="Not yet billed">
          <table>
            <tbody>
              {d.unbilled.map((c, i) => <tr key={i}><td>{c.description}</td><td className="ds-num">₹{c.amount}</td></tr>)}
              <tr><td><strong>Total</strong></td><td className="ds-num"><strong>₹{d.totals.unbilled}</strong></td></tr>
            </tbody>
          </table>
        </Block>
      )}

      {d.editedAt && <p className="ds-edited">Last edited by {d.editedByName || 'staff'} on {formatDateTime(d.editedAt)}</p>}

      <div className="ds-sign">
        <div>Patient / Attendant</div>
        <div>Doctor&rsquo;s Signature</div>
      </div>
    </div>
  );
}

function EditModal({ d, onClose, onSaved }) {
  const toast = useToast();
  const isIpd = d.type === 'IPD';
  const isEr = d.type === 'ER';
  const [form, setForm] = useState({
    complaint: d.complaint,
    diagnosis: d.diagnosis,
    condition: d.condition,
    summary: d.summary,
    advice: d.advice,
    followUpDate: d.followUpDate,
    followUpNotes: d.followUpNotes
  });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  // Keep a value recorded elsewhere selectable even if it is not in the standard list.
  const conditions = d.condition && !CONDITIONS.includes(d.condition) ? [d.condition, ...CONDITIONS] : CONDITIONS;

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await api.put(`/discharge-summaries/${d.id}`, form);
      toast('Summary saved');
      await onSaved();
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
      title={`Edit Summary - ${d.patientName} · ${d.visitNo}`}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-outline" type="button" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" type="submit" form="summary-form" disabled={saving}>{saving ? 'Saving...' : 'Save'}</button>
        </>
      }
    >
      <form id="summary-form" onSubmit={submit} className="hms-form">
        {error && <div className="alert-error">{error}</div>}
        <div className="hms-grid">
          <div className="span-2">
            <label>Presenting Complaint</label>
            <input maxLength={500} value={form.complaint} onChange={set('complaint')} />
          </div>
          <div className="span-2">
            <label>Diagnosis</label>
            <input maxLength={500} value={form.diagnosis} onChange={set('diagnosis')} />
          </div>
          {isEr && (
            <div className="span-2">
              <label>Treatment Given</label>
              <textarea rows={4} maxLength={1000} value={form.summary} onChange={set('summary')} />
            </div>
          )}
          {isIpd && (
            <>
              <div className="span-2">
                <label>Condition at Discharge</label>
                <Select value={form.condition} onChange={set('condition')}>
                  <option value="">Not recorded</option>
                  {conditions.map((c) => <option key={c}>{c}</option>)}
                </Select>
              </div>
              <div className="span-2">
                <label>Course in Hospital / Discharge Summary</label>
                <textarea rows={5} maxLength={2000} value={form.summary} onChange={set('summary')} />
              </div>
            </>
          )}
          <div className="span-2">
            <label>Advice / Treatment Plan</label>
            <textarea rows={3} maxLength={1000} value={form.advice} onChange={set('advice')} placeholder="Medicines to continue, diet, activity..." />
          </div>
          <div>
            <label>Follow-up Date</label>
            <DatePicker value={form.followUpDate} min={new Date(d.inAt).toLocaleDateString('en-CA')} onChange={set('followUpDate')} />
          </div>
          <div>
            <label>Follow-up Instructions</label>
            <input maxLength={500} value={form.followUpNotes} onChange={set('followUpNotes')} placeholder="e.g. Review after 1 week" />
          </div>
        </div>
      </form>
    </HmsModal>
  );
}

function SummaryModal({ visitId, onClose, onChanged }) {
  const toast = useToast();
  const { user } = useAuth();
  const [d, setD] = useState(null);
  const [editing, setEditing] = useState(false);

  const load = () =>
    api.get(`/discharge-summaries/${visitId}`).then((res) => setD(res.data)).catch(() => {
      toast('Could not load this summary', 'error');
      onClose();
    });

  useEffect(() => { load(); }, [visitId]);

  if (!d) return null;

  // Open records are edited from OPD / IPD / Emergency; this screen corrects closed ones.
  const canEdit = ['admin', 'doctor'].includes(user?.role) && d.closed;

  if (editing) {
    return (
      <EditModal
        d={d}
        onClose={() => setEditing(false)}
        onSaved={async () => { await load(); onChanged(); setEditing(false); }}
      />
    );
  }

  return (
    <>
      <HmsModal
        wide
        title={`${d.patientName} · ${d.visitNo}`}
        badge={<span className={statusBadge(d.status)}>{statusLabel(d.status)}</span>}
        onClose={onClose}
        footer={
          <>
            <button className="btn btn-outline" onClick={onClose}>Close</button>
            {canEdit && <button className="btn btn-outline" onClick={() => setEditing(true)}>Edit</button>}
            <button className="btn btn-primary" onClick={() => window.print()}>Print / Save PDF</button>
          </>
        }
      >
        <SummaryDocument d={d} />
      </HmsModal>
      {/* Print copy lives directly under <body> so the dialog's scrolling never clips the pages. */}
      {createPortal(<div className="ds-print"><SummaryDocument d={d} /></div>, document.body)}
    </>
  );
}

export default function DischargeSummary() {
  const [rows, setRows] = useState([]);
  const [counts, setCounts] = useState({});
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState('');
  const [type, setType] = useState('');
  const [status, setStatus] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [openId, setOpenId] = useState(null);
  const filterBtnRef = useRef(null);

  const load = () =>
    Promise.all([
      api.get('/discharge-summaries', {
        params: {
          page,
          limit: getPageSize(),
          ...(search.trim() ? { search: search.trim() } : {}),
          ...(type ? { type } : {}),
          ...(status ? { status } : {}),
          ...(from ? { from } : {}),
          ...(to ? { to } : {})
        }
      }),
      api.get('/discharge-summaries/counts')
    ]).then(([list, c]) => {
      setRows(list.data.data);
      setPages(list.data.pages);
      setTotal(list.data.total);
      setCounts(c.data);
    });

  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [page, type, status, from, to, search]);

  // Any filter change goes back to the first page.
  const change = (setter) => (value) => {
    setter(value);
    setPage(1);
  };

  const cards = [
    { label: 'In-patients Now', value: counts.admitted ?? 0, color: '#dc2626', icon: '\u{1F6CF}\u{FE0F}' },
    { label: 'Total Discharged', value: counts.discharged ?? 0, color: '#16a34a', icon: '\u{2705}' },
    { label: 'Discharged Today', value: counts.dischargedToday ?? 0, color: '#0ea5e9', icon: '\u{1F4C4}' },
    { label: 'Out-patient Visits', value: counts.outPatients ?? 0, color: '#7c3aed', icon: '\u{1FA7A}' },
    { label: 'Out-patients Today', value: counts.outPatientsToday ?? 0, color: '#ca8a04', icon: '\u{1F4C5}' },
    { label: 'Emergency Cases', value: counts.emergency ?? 0, color: '#ea580c', icon: '\u{1F691}' }
  ];

  return (
    <div className="page">
      <Breadcrumb items={[{ label: 'Discharge Summary' }]} />
      <div className="page-header">
        <div>
          <h2 className="page-title">Discharge Summary</h2>
          <p className="page-subtitle">In-patients, out-patients and emergency cases, with a printable summary for each</p>
        </div>
      </div>

      <StatCards cards={cards} />

      <div className="mgmt-card">
        <div className="mgmt-toolbar">
          <div className="search-wrap">
            <input className="search-input" placeholder="Search By Name, Mobile, Patient ID, Visit No..." value={search} onChange={(e) => change(setSearch)(e.target.value)} />
            <span className="search-icon"><SearchIcon /></span>
          </div>
          <div className="mgmt-filter-wrap">
            <button ref={filterBtnRef} type="button" className={'mgmt-filter-btn' + (showFilters || from || to ? ' active' : '')} onClick={() => setShowFilters((s) => !s)}>
              &#9660; Filter
            </button>
            <FilterDropdown
              open={showFilters}
              anchorRef={filterBtnRef}
              onClose={() => setShowFilters(false)}
              onReset={() => { setFrom(''); setTo(''); setPage(1); }}
              onApply={() => {}}
            >
              <div className="mgmt-filter-field">
                <label>Visit / admission from</label>
                <DatePicker value={from} onChange={(e) => change(setFrom)(e.target.value)} />
              </div>
              <div className="mgmt-filter-field">
                <label>To</label>
                <DatePicker value={to} min={from || undefined} onChange={(e) => change(setTo)(e.target.value)} />
              </div>
            </FilterDropdown>
          </div>
        </div>

        <div className="mgmt-tabs">
          {TYPE_TABS.map((t) => (
            <button key={t.label} type="button" className={type === t.type ? 'mgmt-tab active' : 'mgmt-tab'} onClick={() => change(setType)(t.type)}>{t.label}</button>
          ))}
        </div>
        <div className="mgmt-tabs">
          {STATUS_TABS.map((t) => (
            <button key={t.label} type="button" className={status === t.status ? 'mgmt-tab active' : 'mgmt-tab'} onClick={() => change(setStatus)(t.status)}>{t.label}</button>
          ))}
        </div>

        <table className="table mgmt-table">
          <thead>
            <tr><th>Visit No</th><th>Type</th><th>Patient</th><th>Mobile</th><th>Doctor</th><th>Diagnosis</th><th>In</th><th>Out</th><th>Status</th><th>Actions</th></tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>{r.visitNo}</td>
                <td><span className={TYPE_BADGES[r.type]}>{typeLabel(r.type)}</span></td>
                <td>
                  {r.patientName}
                  <div className="visit-sub">{[r.patientCode, r.patientGender, r.patientAge != null && `${r.patientAge} yrs`].filter(Boolean).join(' · ')}</div>
                </td>
                <td>{r.patientMobile || '-'}</td>
                <td>{r.doctorName || '-'}<div className="visit-sub">{r.department}</div></td>
                <td>{r.diagnosis || r.complaint || '-'}{r.bedNumber && <div className="visit-sub">Bed {r.bedNumber} ({r.ward})</div>}</td>
                <td>{formatDateTime(r.inAt)}</td>
                <td>{r.outAt ? formatDateTime(r.outAt) : '-'}</td>
                <td><span className={statusBadge(r.status)}>{statusLabel(r.status)}</span>{r.condition && <div className="visit-sub">{r.condition}</div>}</td>
                <td className="action-cell"><button className="btn btn-sm btn-outline" onClick={() => setOpenId(r.id)}>View Summary</button></td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan="10" className="empty-row">No Data</td></tr>}
          </tbody>
        </table>
        <Pagination page={page} pages={pages} total={total} onPageChange={setPage} />
      </div>

      {openId && <SummaryModal visitId={openId} onClose={() => setOpenId(null)} onChanged={load} />}
    </div>
  );
}
