import { useEffect, useState } from 'react';
import Select from '../components/Select.jsx';
import SearchIcon from '../components/SearchIcon.jsx';
import HmsModal from '../components/HmsModal.jsx';
import StatCards from '../components/StatCards';
import AdmitModal from '../components/AdmitModal';
import VisitDetail from '../components/VisitDetail';
import Breadcrumb from '../components/Breadcrumb';
import api from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatDateTime } from '../utils/date';

const DAY_MS = 24 * 60 * 60 * 1000;
const daysSince = (from) => Math.max(1, Math.ceil((Date.now() - new Date(from)) / DAY_MS));
const VENT_MODES = ['CPAP', 'BiPAP', 'SIMV', 'AC/VC', 'PS', 'PRVC', 'High-flow O2'];
const VITALS = [
  { key: 'bp', label: 'BP (mmHg)', placeholder: '120/80', type: 'text' },
  { key: 'pulse', label: 'Pulse (bpm)', type: 'number' },
  { key: 'temperature', label: 'Temp (°F)', type: 'number', step: '0.1' },
  { key: 'spo2', label: 'SpO2 (%)', type: 'number' },
  { key: 'respRate', label: 'Resp. rate (/min)', type: 'number' }
];

const vitalsText = (v = {}) =>
  [
    v.bp && `BP ${v.bp}`,
    v.pulse != null && `P ${v.pulse}`,
    v.temperature != null && `T ${v.temperature}°F`,
    v.spo2 != null && `SpO2 ${v.spo2}%`,
    v.respRate != null && `RR ${v.respRate}`
  ].filter(Boolean).join(' · ');

const EMPTY_CHART = {
  vitals: Object.fromEntries(VITALS.map((f) => [f.key, ''])),
  gcs: '', onVentilator: false, ventMode: '', fio2: '', peep: '', intake: '', output: '', infusions: '', notes: ''
};

function ChartModal({ patient, onClose, onDone }) {
  const toast = useToast();
  const [form, setForm] = useState(EMPTY_CHART);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const res = await api.post(`/icu/patients/${patient.id}/charts`, form);
      toast(res.data.alerts.length ? `Chart saved - attention: ${res.data.alerts.join(', ')}` : 'Chart saved', res.data.alerts.length ? 'error' : undefined);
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
      title={`ICU Chart - ${patient.patientName} (Bed ${patient.bedNumber})`}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-outline" type="button" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" type="submit" form="icu-chart-form" disabled={saving}>{saving ? 'Saving...' : 'Save Entry'}</button>
        </>
      }
    >
      <form id="icu-chart-form" onSubmit={submit} className="hms-form">
        {error && <div className="alert-error">{error}</div>}
        <label>Vitals</label>
        <div className="hms-grid-4">
          {VITALS.map((f) => (
            <div key={f.key}>
              <label>{f.label}</label>
              <input
                type={f.type}
                step={f.step}
                min={f.type === 'number' ? 0 : undefined}
                maxLength={f.key === 'bp' ? 10 : undefined}
                placeholder={f.placeholder}
                value={form.vitals[f.key]}
                onChange={(e) => setForm({ ...form, vitals: { ...form.vitals, [f.key]: e.target.value } })}
              />
            </div>
          ))}
          <div>
            <label>GCS (3-15)</label>
            <input type="number" min="3" max="15" value={form.gcs} onChange={set('gcs')} />
          </div>
        </div>

        <label style={{ marginTop: 14, display: 'flex', alignItems: 'center', gap: 8 }}>
          <input type="checkbox" style={{ width: 'auto' }} checked={form.onVentilator} onChange={(e) => setForm({ ...form, onVentilator: e.target.checked })} />
          On ventilator / respiratory support
        </label>
        {form.onVentilator && (
          <div className="hms-grid-4" style={{ marginTop: 8 }}>
            <div>
              <label>Mode</label>
              <Select value={form.ventMode} onChange={set('ventMode')}>
                <option value="">Select mode</option>
                {VENT_MODES.map((m) => <option key={m}>{m}</option>)}
              </Select>
            </div>
            <div>
              <label>FiO2 (%)</label>
              <input type="number" min="21" max="100" value={form.fio2} onChange={set('fio2')} />
            </div>
            <div>
              <label>PEEP (cmH2O)</label>
              <input type="number" min="0" max="40" value={form.peep} onChange={set('peep')} />
            </div>
          </div>
        )}

        <div className="hms-grid" style={{ marginTop: 14 }}>
          <div>
            <label>Intake (mL)</label>
            <input type="number" min="0" value={form.intake} onChange={set('intake')} placeholder="IV fluids + oral + feeds" />
          </div>
          <div>
            <label>Output (mL)</label>
            <input type="number" min="0" value={form.output} onChange={set('output')} placeholder="Urine + drains" />
          </div>
          <div className="span-2">
            <label>Infusions / Drips</label>
            <input maxLength={300} value={form.infusions} onChange={set('infusions')} placeholder="e.g. Noradrenaline 5 mL/hr, Insulin 2 U/hr" />
          </div>
          <div className="span-2">
            <label>Notes</label>
            <textarea rows={3} maxLength={1000} value={form.notes} onChange={set('notes')} placeholder="Clinical observations, interventions, sedation level..." />
          </div>
        </div>
      </form>
    </HmsModal>
  );
}

function HistoryModal({ patient, onClose }) {
  const [charts, setCharts] = useState(null);
  useEffect(() => { api.get(`/icu/patients/${patient.id}/charts`).then((res) => setCharts(res.data)).catch(onClose); }, [patient.id]);

  return (
    <HmsModal
      wide
      title={`ICU Flow Sheet - ${patient.patientName} (Bed ${patient.bedNumber})`}
      onClose={onClose}
      footer={<button className="btn btn-outline" onClick={onClose}>Close</button>}
    >
      <div className="hms-form">
        <table className="table">
          <thead>
            <tr><th>Time</th><th>Vitals</th><th>GCS</th><th>Support</th><th>In / Out (mL)</th><th>Notes</th><th>By</th></tr>
          </thead>
          <tbody>
            {(charts || []).map((c) => (
              <tr key={c.id}>
                <td style={{ whiteSpace: 'nowrap' }}>{formatDateTime(c.recordedAt)}</td>
                <td>
                  {vitalsText(c.vitals) || '-'}
                  {c.alerts.length > 0 && <div><span className="badge badge-red">{c.alerts.join(', ')}</span></div>}
                </td>
                <td>{c.gcs ?? '-'}</td>
                <td>{c.onVentilator ? `${c.ventMode || 'Vent'}${c.fio2 ? ` · FiO2 ${c.fio2}%` : ''}${c.peep != null ? ` · PEEP ${c.peep}` : ''}` : '-'}</td>
                <td>{c.intake} / {c.output}</td>
                <td>{[c.infusions && `Infusions: ${c.infusions}`, c.notes].filter(Boolean).join(' — ') || '-'}</td>
                <td>{c.byName}<div className="visit-sub">{c.byRole}</div></td>
              </tr>
            ))}
            {charts && charts.length === 0 && <tr><td colSpan="7" className="empty-row">No chart entries yet</td></tr>}
            {!charts && <tr><td colSpan="7" className="empty-row">Loading...</td></tr>}
          </tbody>
        </table>
      </div>
    </HmsModal>
  );
}

export default function ICU() {
  const { user } = useAuth();
  const canAdmit = ['admin', 'receptionist', 'nurse'].includes(user?.role);
  const canChart = ['admin', 'doctor', 'nurse'].includes(user?.role);

  const [patients, setPatients] = useState([]);
  const [summary, setSummary] = useState({});
  const [search, setSearch] = useState('');
  const [chartFor, setChartFor] = useState(null);
  const [historyFor, setHistoryFor] = useState(null);
  const [openId, setOpenId] = useState(null);
  const [admit, setAdmit] = useState(false);

  const load = () =>
    api.get('/icu/patients').then((res) => {
      setPatients(res.data.data);
      setSummary(res.data.summary);
    });

  // The board is a live monitoring view, so it refreshes itself.
  useEffect(() => {
    load();
    const t = setInterval(load, 60000);
    return () => clearInterval(t);
  }, []);

  const q = search.trim().toLowerCase();
  const shown = patients.filter(
    (p) => !q || p.patientName.toLowerCase().includes(q) || p.patientCode.toLowerCase().includes(q) || p.visitNo.toLowerCase().includes(q) || p.bedNumber.toLowerCase().includes(q)
  );

  const cards = [
    { label: 'ICU Beds', value: summary.totalBeds ?? 0, color: '#2a78d6', icon: '\u{1F3E5}' },
    { label: 'Occupied', value: summary.occupied ?? 0, color: '#7c3aed', icon: '\u{1F6CF}\u{FE0F}' },
    { label: 'Available', value: summary.available ?? 0, color: '#16a34a', icon: '\u{2705}' },
    { label: 'Needs Attention', value: summary.critical ?? 0, color: '#dc2626', icon: '\u{1F6A8}' },
    { label: 'On Ventilator', value: summary.ventilated ?? 0, color: '#0ea5e9', icon: '\u{1FAC1}' }
  ];

  return (
    <div className="page">
      <Breadcrumb items={[{ label: 'ICU' }]} />
      <div className="page-header">
        <div>
          <h2 className="page-title">ICU</h2>
          <p className="page-subtitle">Intensive care census, monitoring charts and fluid balance. ICU beds are managed under Bed Management.</p>
        </div>
        {canAdmit && <button className="btn btn-primary" onClick={() => setAdmit(true)}>+ Admit to ICU</button>}
      </div>

      <StatCards cards={cards} />

      <div className="mgmt-card">
        <div className="mgmt-toolbar">
          <div className="search-wrap">
            <input className="search-input" placeholder="Search By Name, Patient ID, Visit No, Bed..." value={search} onChange={(e) => setSearch(e.target.value)} />
            <span className="search-icon"><SearchIcon /></span>
          </div>
        </div>

        <table className="table mgmt-table">
          <thead>
            <tr><th>Bed</th><th>Patient</th><th>Doctor</th><th>Day</th><th>Latest Reading</th><th>24h In / Out</th><th>Status</th><th>Actions</th></tr>
          </thead>
          <tbody>
            {shown.map((p) => (
              <tr key={p.id}>
                <td><strong>{p.bedNumber}</strong></td>
                <td>
                  {p.patientName}
                  <div className="visit-sub">{p.patientCode} · {p.gender}{p.age != null ? `, ${p.age} yrs` : ''}</div>
                  {p.diagnosis && <div className="visit-sub">{p.diagnosis}</div>}
                </td>
                <td>{p.doctorName || '-'}</td>
                <td>{daysSince(p.admittedAt)}</td>
                <td>
                  {p.latest ? (
                    <>
                      {vitalsText(p.latest.vitals) || '-'}
                      <div className="visit-sub">
                        {p.latest.gcs != null ? `GCS ${p.latest.gcs} · ` : ''}{p.latest.onVentilator ? 'Ventilated · ' : ''}{formatDateTime(p.latest.recordedAt)}
                      </div>
                    </>
                  ) : <span className="visit-sub">No chart yet</span>}
                </td>
                <td>{p.intake24h} / {p.output24h}<div className="visit-sub">Balance {p.intake24h - p.output24h > 0 ? '+' : ''}{p.intake24h - p.output24h}</div></td>
                <td>
                  {p.alerts.length > 0
                    ? <span className="badge badge-red" title={p.alerts.join(', ')}>{p.alerts.join(', ')}</span>
                    : <span className="badge badge-green">Stable</span>}
                </td>
                <td className="action-cell">
                  {canChart && <button className="btn btn-sm btn-primary" onClick={() => setChartFor(p)}>+ Chart</button>}
                  <button className="btn btn-sm btn-outline" onClick={() => setHistoryFor(p)}>Flow Sheet</button>
                  <button className="btn btn-sm btn-outline" onClick={() => setOpenId(p.id)}>Visit</button>
                </td>
              </tr>
            ))}
            {shown.length === 0 && <tr><td colSpan="8" className="empty-row">{patients.length ? 'No matching patients' : 'No patients in ICU'}</td></tr>}
          </tbody>
        </table>
      </div>

      {admit && <AdmitModal ward="ICU" onClose={() => setAdmit(false)} onDone={() => { setAdmit(false); load(); }} />}
      {chartFor && <ChartModal patient={chartFor} onClose={() => setChartFor(null)} onDone={() => { setChartFor(null); load(); }} />}
      {historyFor && <HistoryModal patient={historyFor} onClose={() => setHistoryFor(null)} />}
      {openId && <VisitDetail visitId={openId} onClose={() => setOpenId(null)} onChanged={load} />}
    </div>
  );
}
