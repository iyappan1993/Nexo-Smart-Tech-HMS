import { useEffect, useRef, useState } from 'react';
import Select from '../components/Select.jsx';
import SearchIcon from '../components/SearchIcon.jsx';
import FilterDropdown from '../components/FilterDropdown';
import HmsModal from '../components/HmsModal.jsx';
import Pagination from '../components/Pagination';
import PatientSelect from '../components/PatientSelect';
import StatCards from '../components/StatCards';
import AdmitModal from '../components/AdmitModal';
import PrescriptionSection from '../components/PrescriptionSection';
import AllergyBanner from '../components/AllergyBanner';
import RecordLabResults from '../components/RecordLabResults';
import { isMedicineCharge, useUnsavedMedicines } from '../utils/medicines';
import Breadcrumb from '../components/Breadcrumb';
import api from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useConfirm } from '../context/ConfirmContext';
import { getPageSize } from '../utils/pagination';
import { formatDateTime } from '../utils/date';

const TRIAGE = ['Critical', 'Emergent', 'Urgent', 'Semi-Urgent', 'Non-Urgent'];
const TRIAGE_BADGE = {
  Critical: 'badge badge-red',
  Emergent: 'badge badge-yellow',
  Urgent: 'badge badge-blue',
  'Semi-Urgent': 'badge badge-green',
  'Non-Urgent': 'badge badge-gray'
};
const STATUS_BADGE = {
  Waiting: 'badge badge-yellow',
  'In Treatment': 'badge badge-blue',
  Admitted: 'badge badge-green',
  Discharged: 'badge badge-green',
  Referred: 'badge badge-gray',
  LAMA: 'badge badge-gray',
  Deceased: 'badge badge-red'
};
const OUTCOMES = ['Discharged', 'Admitted', 'Referred', 'LAMA', 'Deceased'];
const ARRIVAL = ['Walk-in', 'Ambulance', 'Police', 'Referred'];
const VITALS = [
  { key: 'bp', label: 'BP (mmHg)', placeholder: '120/80', type: 'text' },
  { key: 'pulse', label: 'Pulse (bpm)', type: 'number' },
  { key: 'temperature', label: 'Temp (°F)', type: 'number', step: '0.1' },
  { key: 'spo2', label: 'SpO2 (%)', type: 'number' },
  { key: 'respRate', label: 'Resp. rate (/min)', type: 'number' }
];
const TABS = [
  { label: 'Active', status: 'open' },
  { label: 'Closed', status: 'closed' }
];
const emptyVitals = () => Object.fromEntries(VITALS.map((f) => [f.key, '']));

function VitalInputs({ values, onChange, disabled }) {
  return (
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
            disabled={disabled}
            value={values[f.key] ?? ''}
            onChange={(e) => onChange({ ...values, [f.key]: e.target.value })}
          />
        </div>
      ))}
    </div>
  );
}

function RegisterModal({ onClose, onDone }) {
  const toast = useToast();
  const [doctors, setDoctors] = useState([]);
  const [known, setKnown] = useState(false); // registered patient vs. unidentified / not yet registered
  const [form, setForm] = useState({
    patientId: '', patientName: '', age: '', gender: '', phone: '',
    triage: 'Urgent', arrivalMode: 'Walk-in', broughtBy: '', complaint: '', doctorId: ''
  });
  const [vitals, setVitals] = useState(emptyVitals());
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  useEffect(() => { api.get('/doctors').then((res) => setDoctors(res.data)); }, []);

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const { patientId, patientName, age, gender, phone, ...rest } = form;
      const who = known ? { patientId } : { patientName, age, gender, phone };
      const res = await api.post('/emergency', { ...rest, ...who, vitals });
      toast(`Case registered - ${res.data.caseNo}`);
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
      wide
      title="Register Emergency Arrival"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-outline" type="button" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" type="submit" form="emergency-form" disabled={saving}>{saving ? 'Registering...' : 'Register'}</button>
        </>
      }
    >
      <form id="emergency-form" onSubmit={submit} className="hms-form">
        {error && <div className="alert-error">{error}</div>}
        <div className="hms-grid">
          <div className="span-2">
            <label>Patient</label>
            <Select value={known ? 'known' : 'new'} onChange={(e) => setKnown(e.target.value === 'known')}>
              <option value="new">Unidentified / not yet registered</option>
              <option value="known">Registered patient</option>
            </Select>
          </div>
          {known ? (
            <div className="span-2">
              <PatientSelect required value={form.patientId} onChange={(v) => setForm({ ...form, patientId: v })} />
            </div>
          ) : (
            <>
              <div>
                <label>Name</label>
                <input required maxLength={80} value={form.patientName} onChange={set('patientName')} placeholder='Use "Unknown" if not identified' />
              </div>
              <div>
                <label>Phone</label>
                <input maxLength={15} value={form.phone} onChange={set('phone')} />
              </div>
              <div>
                <label>Age</label>
                <input type="number" min="0" max="120" value={form.age} onChange={set('age')} />
              </div>
              <div>
                <label>Gender</label>
                <Select value={form.gender} onChange={set('gender')}>
                  <option value="">Select gender</option>
                  <option>Male</option>
                  <option>Female</option>
                  <option>Other</option>
                </Select>
              </div>
            </>
          )}
          <div>
            <label>Triage Level</label>
            <Select required value={form.triage} onChange={set('triage')}>
              {TRIAGE.map((t) => <option key={t}>{t}</option>)}
            </Select>
          </div>
          <div>
            <label>Arrival Mode</label>
            <Select value={form.arrivalMode} onChange={set('arrivalMode')}>
              {ARRIVAL.map((a) => <option key={a}>{a}</option>)}
            </Select>
          </div>
          <div>
            <label>Brought By</label>
            <input maxLength={100} value={form.broughtBy} onChange={set('broughtBy')} placeholder="Relative / ambulance service" />
          </div>
          <div>
            <label>Doctor</label>
            <Select value={form.doctorId} onChange={set('doctorId')}>
              <option value="">Assign later</option>
              {doctors.map((d) => <option key={d.id} value={d.id}>{d.name} - {d.department}</option>)}
            </Select>
          </div>
          <div className="span-2">
            <label>Presenting Complaint</label>
            <input required maxLength={500} value={form.complaint} onChange={set('complaint')} placeholder="e.g. Road traffic accident, chest pain" />
          </div>
        </div>
        <label style={{ marginTop: 14 }}>Initial Vitals (optional)</label>
        <VitalInputs values={vitals} onChange={setVitals} />
      </form>
    </HmsModal>
  );
}

function CloseModal({ c, onClose, onDone }) {
  const toast = useToast();
  const [outcome, setOutcome] = useState('Discharged');
  const [disposition, setDisposition] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await api.post(`/emergency/${c.id}/close`, { outcome, disposition });
      toast(`Case closed - ${outcome}`);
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
      title={`Close Case - ${c.patientName}`}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-outline" type="button" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" type="submit" form="close-form" disabled={saving}>{saving ? 'Closing...' : 'Close Case'}</button>
        </>
      }
    >
      <form id="close-form" onSubmit={submit} className="hms-form">
        {error && <div className="alert-error">{error}</div>}
        <p className="hms-hint">A bill is raised from the case charges. To admit the patient to a bed, use "Admit to IPD" instead.</p>
        <div className="hms-grid">
          <div className="span-2">
            <label>Outcome</label>
            <Select required value={outcome} onChange={(e) => setOutcome(e.target.value)}>
              {OUTCOMES.filter((o) => o !== 'Admitted').map((o) => <option key={o}>{o}</option>)}
            </Select>
          </div>
          <div className="span-2">
            <label>Disposition / Advice</label>
            <textarea rows={3} maxLength={500} value={disposition} onChange={(e) => setDisposition(e.target.value)} placeholder="Discharge advice, referral hospital, follow-up..." />
          </div>
        </div>
      </form>
    </HmsModal>
  );
}

// Registers an unidentified emergency patient without leaving the case. Pre-filled from what was captured on arrival.
function RegisterPatientModal({ c, onClose, onDone }) {
  const toast = useToast();
  const [form, setForm] = useState({
    name: /^unknown$/i.test(c.patientName) ? '' : c.patientName,
    age: c.age ?? '',
    gender: c.gender || '',
    primaryPhone: c.phone || '',
    heartRate: c.vitals?.pulse ?? '',
    bloodPressure: c.vitals?.bp || '',
    address: ''
  });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const res = await api.post('/patients', form);
      toast('Patient registered');
      onDone(res.data.id || res.data._id);
    } catch (err) {
      const message = err.response?.data?.message || 'Something went wrong';
      setError(message);
      toast(message, 'error');
      setSaving(false);
    }
  };

  return (
    <HmsModal
      title={`Register patient - ${c.caseNo}`}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-outline" type="button" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" type="submit" form="er-register-form" disabled={saving}>{saving ? 'Saving...' : 'Register & Link'}</button>
        </>
      }
    >
      <form id="er-register-form" onSubmit={submit} className="hms-form">
        {error && <div className="alert-error">{error}</div>}
        <div className="hms-grid">
          <div><label>Name</label><input required maxLength={80} value={form.name} onChange={set('name')} placeholder="Letters and spaces only" /></div>
          <div><label>Age</label><input required type="number" min="1" max="120" value={form.age} onChange={set('age')} /></div>
          <div>
            <label>Gender</label>
            <Select required value={form.gender} onChange={set('gender')}>
              <option value="">Select gender</option>
              <option>Male</option>
              <option>Female</option>
              <option>Other</option>
            </Select>
          </div>
          <div><label>Mobile Number</label><input required inputMode="numeric" maxLength={10} value={form.primaryPhone} onChange={set('primaryPhone')} placeholder="10 digits" /></div>
          <div><label>Heart Rate (bpm)</label><input required type="number" min="20" max="300" value={form.heartRate} onChange={set('heartRate')} /></div>
          <div><label>Blood Pressure</label><input required maxLength={10} value={form.bloodPressure} onChange={set('bloodPressure')} placeholder="120/80" /></div>
          <div className="span-2"><label>Address</label><input required maxLength={300} value={form.address} onChange={set('address')} /></div>
        </div>
      </form>
    </HmsModal>
  );
}

function CaseDetail({ caseId, onClose, onChanged }) {
  const { user } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const role = user?.role;
  const isClinician = role === 'admin' || role === 'doctor';
  const canChart = isClinician || role === 'nurse';
  const canBill = ['admin', 'receptionist', 'doctor'].includes(role);

  const [c, setC] = useState(null);
  const [doctors, setDoctors] = useState([]);
  const [form, setForm] = useState(null);
  const [linkId, setLinkId] = useState('');
  const [registering, setRegistering] = useState(false);
  const [note, setNote] = useState({ kind: 'Doctor', text: '' });
  const [charge, setCharge] = useState({ labTestId: '', description: '', amount: '' });
  const [labTests, setLabTests] = useState([]);
  const [closing, setClosing] = useState(false);
  const [admitting, setAdmitting] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = () =>
    api.get(`/emergency/${caseId}`).then((res) => {
      setC(res.data);
      setForm({
        triage: res.data.triage,
        complaint: res.data.complaint,
        doctorId: res.data.doctorId || '',
        diagnosis: res.data.diagnosis || '',
        treatment: res.data.treatment || '',
        vitals: { ...emptyVitals(), ...res.data.vitals }
      });
    }).catch(() => {
      toast('Could not load this case', 'error');
      onClose();
    });

  useEffect(() => {
    load();
    api.get('/doctors').then((res) => setDoctors(res.data));
  }, [caseId]);

  useEffect(() => {
    api.get('/lab-tests/options')
      .then((res) => setLabTests(res.data))
      .catch(() => toast('Could not load the lab test list', 'error'));
  }, []);

  const { unsaved, guard, remind } = useUnsavedMedicines();

  if (!c || !form) return null;

  const isOpen = c.status === 'Waiting' || c.status === 'In Treatment';
  const canEdit = isOpen && (canChart || role === 'receptionist');

  // The Service dropdown holds a lab test id, or 'other' for a service typed by hand.
  const selectService = (e) => {
    const test = labTests.find((t) => t.id === e.target.value);
    setCharge(test
      ? { labTestId: test.id, description: `Lab Test - ${test.name}`, amount: test.price }
      : { labTestId: e.target.value, description: '', amount: '' });
  };
  const isLabTest = !!charge.labTestId && charge.labTestId !== 'other';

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

  const save = (extra = {}) => run(() => api.put(`/emergency/${c.id}`, { ...form, ...extra }), 'Saved');
  const link = async () => {
    if (!linkId) return;
    const res = await save({ patientId: linkId });
    if (res) setLinkId('');
  };

  const addNote = async (e) => {
    e.preventDefault();
    const res = await run(() => api.post(`/emergency/${c.id}/notes`, note), 'Note added');
    if (res) setNote({ ...note, text: '' });
  };
  const addCharge = async (e) => {
    e.preventDefault();
    const res = await run(
      () => (isLabTest
        ? api.post(`/emergency/${c.id}/lab-tests`, { labTestId: charge.labTestId })
        : api.post(`/emergency/${c.id}/charges`, charge)),
      isLabTest && c.patientId ? 'Lab test added and billed' : 'Charge added'
    );
    if (res) setCharge({ labTestId: '', description: '', amount: '' });
  };
  const startTreatment = () => run(() => api.post(`/emergency/${c.id}/start`, form.doctorId ? { doctorId: form.doctorId } : {}), 'Treatment started');

  // Admission to a bed goes through the normal IPD flow; the case is closed once the bed is allocated.
  const admitted = async () => {
    setAdmitting(false);
    await run(() => api.post(`/emergency/${c.id}/close`, { outcome: 'Admitted', disposition: 'Admitted to IPD from emergency' }), 'Patient admitted to IPD');
  };
  const askAdmit = async () => {
    if (!c.registered) {
      toast('Register or link the patient first', 'error');
      setRegistering(true);
      return;
    }
    if (await confirm({ title: 'Admit to IPD', message: `Save changes and choose a bed for ${c.patientName}?`, confirmText: 'Continue', variant: 'primary' })) {
      await api.put(`/emergency/${c.id}`, form).catch(() => {});
      setAdmitting(true);
    }
  };

  const total = c.charges.reduce((sum, ch) => sum + ch.amount, 0);

  const close = () => guard(onClose);
  const footer = (
    <>
      <button className="btn btn-outline" onClick={close}>Close</button>
      {canEdit && <button className="btn btn-outline" disabled={busy} onClick={async () => { if (await save()) remind(); }}>Save</button>}
      {isOpen && c.status === 'Waiting' && isClinician && (
        <button className="btn btn-primary" disabled={busy} onClick={startTreatment}>Start Treatment</button>
      )}
      {isOpen && isClinician && (
        <>
          <button className="btn btn-outline" disabled={busy} onClick={() => guard(askAdmit)}>Admit to IPD</button>
          <button className="btn btn-primary" disabled={busy} onClick={() => guard(() => setClosing(true))}>Close Case</button>
        </>
      )}
    </>
  );

  return (
    <>
      <HmsModal
        drawer
        title={`Emergency · ${c.caseNo}`}
        badge={<span className={STATUS_BADGE[c.status]}>{c.status}</span>}
        onClose={close}
        footer={footer}
      >
        <div className="appt-detail-body" style={{ padding: 0 }}>
          <div className="appt-detail-sidebar">
            <div className="appt-detail-name">{c.patientName}</div>
            <div className="appt-detail-field"><label>Triage</label><span><span className={TRIAGE_BADGE[c.triage]}>{c.triage}</span></span></div>
            <div className="appt-detail-field"><label>Patient ID</label><span>{c.patientCode || 'Not registered'}</span></div>
            <div className="appt-detail-field"><label>Gender / Age</label><span>{c.gender || '-'}{c.age != null ? ` · ${c.age} yrs` : ''}</span></div>
            <div className="appt-detail-field"><label>Phone Number</label><span>{c.phone || '-'}</span></div>
            <div className="appt-detail-field"><label>Arrival</label><span>{c.arrivalMode}{c.broughtBy ? ` · ${c.broughtBy}` : ''}</span></div>
            <div className="appt-detail-field"><label>Doctor</label><span>{c.doctorName ? `Dr. ${c.doctorName}` : '-'}</span></div>
            <div className="appt-detail-field"><label>Arrived</label><span>{formatDateTime(c.arrivedAt)}</span></div>
            {c.closedAt && <div className="appt-detail-field"><label>Closed</label><span>{formatDateTime(c.closedAt)}</span></div>}
          </div>

          <div className="appt-detail-main">
            {error && <div className="alert-error">{error}</div>}

            {!c.registered && canEdit && role !== 'nurse' && (
              <div className="appt-detail-section">
                <div className="appt-detail-section-header">Link Registered Patient</div>
                <div className="visit-section-body hms-form">
                  <p className="hms-hint">This patient is not registered yet. Register them here, or link an existing patient. A registered patient is needed to bill, admit or close the case.</p>
                  <PatientSelect value={linkId} onChange={setLinkId} />
                  <button type="button" className="btn btn-outline btn-sm" style={{ marginTop: 8 }} disabled={busy || !linkId} onClick={link}>Link patient</button>
                  <button type="button" className="btn btn-primary btn-sm" style={{ marginTop: 8, marginLeft: 8 }} disabled={busy} onClick={() => setRegistering(true)}>+ Register new patient</button>
                </div>
              </div>
            )}

            <div className="appt-detail-section">
              <div className="appt-detail-section-header">Triage &amp; Vitals</div>
              <div className="visit-section-body hms-form">
                <div className="hms-grid" style={{ marginBottom: 12 }}>
                  <div>
                    <label>Triage Level</label>
                    <Select disabled={!canEdit} value={form.triage} onChange={(e) => setForm({ ...form, triage: e.target.value })}>
                      {TRIAGE.map((t) => <option key={t}>{t}</option>)}
                    </Select>
                  </div>
                  <div>
                    <label>Doctor</label>
                    <Select disabled={!canEdit || role === 'nurse'} value={form.doctorId} onChange={(e) => setForm({ ...form, doctorId: e.target.value })}>
                      <option value="">Unassigned</option>
                      {doctors.map((d) => <option key={d.id} value={d.id}>{d.name} - {d.department}</option>)}
                    </Select>
                  </div>
                </div>
                <VitalInputs values={form.vitals} disabled={!canEdit} onChange={(vitals) => setForm({ ...form, vitals })} />
              </div>
            </div>

            <div className="appt-detail-section">
              <div className="appt-detail-section-header">Clinical Details</div>
              <div className="visit-section-body hms-form">
                <div className="hms-grid">
                  <div className="span-2">
                    <label>Complaint</label>
                    <input maxLength={500} disabled={!canEdit || role === 'nurse'} value={form.complaint} onChange={(e) => setForm({ ...form, complaint: e.target.value })} />
                  </div>
                  <div className="span-2">
                    <label>Diagnosis</label>
                    <input maxLength={500} disabled={!canEdit || !isClinician} value={form.diagnosis} onChange={(e) => setForm({ ...form, diagnosis: e.target.value })} />
                  </div>
                  <div className="span-2">
                    <label>Treatment Given</label>
                    <textarea rows={3} maxLength={1000} disabled={!canEdit || !isClinician} value={form.treatment} onChange={(e) => setForm({ ...form, treatment: e.target.value })} />
                  </div>
                </div>
              </div>
            </div>

            <div className="appt-detail-section">
              <div className="appt-detail-section-header">Notes ({c.notes.length})</div>
              <div className="visit-section-body hms-form">
                {c.notes.length === 0 && <div className="visit-empty">No notes yet</div>}
                {[...c.notes].reverse().map((n) => (
                  <div className="visit-note" key={n.id}>
                    <div className="visit-note-head">
                      <span className={n.kind === 'Doctor' ? 'badge badge-blue' : 'badge badge-green'}>{n.kind}</span>
                      <span>{n.byName} · {formatDateTime(n.at)}</span>
                    </div>
                    <div>{n.text}</div>
                  </div>
                ))}
                {isOpen && canChart && (
                  <form onSubmit={addNote} style={{ marginTop: 12 }}>
                    {role === 'admin' && (
                      <div style={{ marginBottom: 8 }}>
                        <label>Note by</label>
                        <Select value={note.kind} onChange={(e) => setNote({ ...note, kind: e.target.value })}>
                          <option>Doctor</option>
                          <option>Nurse</option>
                        </Select>
                      </div>
                    )}
                    <label>New note</label>
                    <textarea rows={2} required maxLength={1000} placeholder="Observations, medication given, response to treatment..." value={note.text} onChange={(e) => setNote({ ...note, text: e.target.value })} />
                    <button className="btn btn-primary btn-sm" type="submit" disabled={busy} style={{ marginTop: 10 }}>+ Add Note</button>
                  </form>
                )}
              </div>
            </div>

            {!isOpen && c.disposition && (
              <div className="appt-detail-section">
                <div className="appt-detail-section-header">Disposition</div>
                <div className="visit-section-body hms-form"><div className="detail-field-value" style={{ fontWeight: 500 }}>{c.disposition}</div></div>
              </div>
            )}

            <AllergyBanner patientId={c.patientId} />

            {c.charges.some((ch) => ch.labTest) && (
              <div className="appt-detail-section">
                <div className="appt-detail-section-header">Lab Results</div>
                <div className="visit-section-body hms-form"><RecordLabResults recordId={c.id} refreshKey={c.charges.length} /></div>
              </div>
            )}

            <PrescriptionSection items={c.prescriptions} baseUrl={`/emergency/${c.id}`} canPrescribe={isOpen && isClinician} canReturn={isClinician} busy={busy} run={run} unsaved={unsaved} />

            <div className="appt-detail-section">
              <div className="appt-detail-section-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span>Charges &amp; Billing</span>
                {c.invoiceNo && <span className={c.invoiceStatus === 'Paid' ? 'badge badge-green' : 'badge badge-yellow'}>{c.invoiceNo} · {c.invoiceStatus}</span>}
              </div>
              <div className="visit-section-body hms-form">
                <table className="table">
                  <thead><tr><th>Description</th><th style={{ width: 110 }}>Amount</th>{isOpen && canBill && <th style={{ width: 90 }} />}</tr></thead>
                  <tbody>
                    {c.charges.map((ch) => (
                      <tr key={ch.id}>
                        <td>
                          {ch.description}
                          {ch.invoice && <div className="visit-sub">{ch.invoice.invoiceNo} · {ch.invoice.status}</div>}
                          {isOpen && canBill && isMedicineCharge(ch) && <div className="visit-sub">To take it back, use Return under Medicines or in Pharmacy</div>}
                        </td>
                        <td>{'₹'}{ch.amount}</td>
                        {isOpen && canBill && <td>{!isMedicineCharge(ch) && ch.invoice?.status !== 'Paid' && <button type="button" className="btn btn-danger-outline btn-sm" disabled={busy} onClick={() => run(() => api.delete(`/emergency/${c.id}/charges/${ch.id}`), 'Charge removed')}>Remove</button>}</td>}
                      </tr>
                    ))}
                    {c.charges.length === 0 && <tr><td colSpan="3" className="empty-row">No charges added</td></tr>}
                    {c.charges.length > 0 && <tr className="visit-total-row"><td>Total</td><td>{'₹'}{total}</td>{isOpen && canBill && <td />}</tr>}
                  </tbody>
                </table>
                {isOpen && canBill && (
                  <form className="visit-inline-form" onSubmit={addCharge}>
                    <div>
                      <label>Service</label>
                      <Select required value={charge.labTestId} onChange={selectService}>
                        <option value="">Select service</option>
                        {labTests.map((t) => <option key={t.id} value={t.id}>{t.name} - {'₹'}{t.price}</option>)}
                        <option value="other">Other (type below)</option>
                      </Select>
                      {charge.labTestId === 'other' && (
                        <input required autoFocus maxLength={120} placeholder="e.g. Casualty fee, X-ray, suturing" value={charge.description} onChange={(e) => setCharge({ ...charge, description: e.target.value })} style={{ marginTop: 8 }} />
                      )}
                    </div>
                    <div>
                      <label>Amount ({'₹'})</label>
                      <input required type="number" min="1" disabled={isLabTest} value={charge.amount} onChange={(e) => setCharge({ ...charge, amount: e.target.value })} />
                    </div>
                    <button className="btn btn-outline" type="submit" disabled={busy}>+ Add Charge</button>
                  </form>
                )}
                {c.invoiceNo && <p className="hms-hint" style={{ margin: '10px 0 0' }}>Payment is managed in Billing.</p>}
              </div>
            </div>
          </div>
        </div>
      </HmsModal>

      {closing && <CloseModal c={c} onClose={() => setClosing(false)} onDone={() => { setClosing(false); load(); onChanged?.(); }} />}
      {registering && (
        <RegisterPatientModal
          c={c}
          onClose={() => setRegistering(false)}
          onDone={(patientId) => { setRegistering(false); save({ patientId }); }}
        />
      )}
      {admitting && (
        <AdmitModal
          fromVisit={{ id: c.id, visitNo: c.caseNo, patientId: c.patientId, doctorId: c.doctorId, diagnosis: form.diagnosis, complaint: c.complaint }}
          onClose={() => setAdmitting(false)}
          onDone={admitted}
        />
      )}
    </>
  );
}

export default function Emergency() {
  const [cases, setCases] = useState([]);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [summary, setSummary] = useState({});
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState('Active');
  const [triage, setTriage] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [openId, setOpenId] = useState(null);
  const [register, setRegister] = useState(false);
  const filterBtnRef = useRef(null);
  const { user } = useAuth();
  const canRegister = ['admin', 'receptionist', 'doctor', 'nurse'].includes(user?.role);
  const isActive = tab === 'Active';

  const load = () =>
    Promise.all([
      api.get('/emergency', {
        params: {
          page,
          limit: getPageSize(),
          ...(search.trim() ? { search: search.trim() } : {}),
          ...(triage ? { triage } : {}),
          status: isActive ? 'open' : 'closed'
        }
      }),
      api.get('/emergency/summary')
    ]).then(([list, sum]) => {
      setCases(list.data.data);
      setPages(list.data.pages);
      setTotal(list.data.total);
      setSummary(sum.data);
    });

  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [page, tab, triage, search]);

  const change = (setter) => (value) => {
    setter(value);
    setPage(1);
  };

  const cards = [
    { label: 'Active Cases', value: summary.open ?? 0, color: '#2a78d6', icon: '\u{1F691}' },
    { label: 'Critical Now', value: summary.critical ?? 0, color: '#dc2626', icon: '\u{1F6A8}' },
    { label: 'Arrivals Today', value: summary.today ?? 0, color: '#7c3aed', icon: '\u{1F4CB}' },
    { label: 'Admitted Today', value: summary.admittedToday ?? 0, color: '#16a34a', icon: '\u{1F6CF}\u{FE0F}' }
  ];

  return (
    <div className="page">
      <Breadcrumb items={[{ label: 'Emergency Care' }]} />
      <div className="page-header">
        <div>
          <h2 className="page-title">Emergency Care</h2>
          <p className="page-subtitle">Casualty arrivals, triage, treatment and disposition</p>
        </div>
        {canRegister && <button className="btn btn-primary" onClick={() => setRegister(true)}>+ Register Arrival</button>}
      </div>

      <StatCards cards={cards} />

      <div className="mgmt-card">
        <div className="mgmt-toolbar">
          <div className="search-wrap">
            <input className="search-input" placeholder="Search By Name, Mobile, Case No..." value={search} onChange={(e) => change(setSearch)(e.target.value)} />
            <span className="search-icon"><SearchIcon /></span>
          </div>
          <div className="mgmt-filter-wrap">
            <button ref={filterBtnRef} type="button" className={'mgmt-filter-btn' + (showFilters || triage ? ' active' : '')} onClick={() => setShowFilters((s) => !s)}>
              &#9660; Filter
            </button>
            <FilterDropdown
              open={showFilters}
              anchorRef={filterBtnRef}
              onClose={() => setShowFilters(false)}
              onReset={() => { setTriage(''); setPage(1); }}
              onApply={() => {}}
            >
              <div className="mgmt-filter-field">
                <label>Triage</label>
                <Select value={triage} onChange={(e) => change(setTriage)(e.target.value)}>
                  <option value="">All levels</option>
                  {TRIAGE.map((t) => <option key={t}>{t}</option>)}
                </Select>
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
            <tr><th>Case No</th><th>Patient</th><th>Triage</th><th>Complaint</th><th>Doctor</th><th>Arrived</th><th>Status</th><th>Actions</th></tr>
          </thead>
          <tbody>
            {cases.map((c) => (
              <tr key={c.id}>
                <td>{c.caseNo}</td>
                <td>{c.patientName}<div className="visit-sub">{c.registered ? c.patientCode : 'Not registered'}</div></td>
                <td><span className={TRIAGE_BADGE[c.triage]}>{c.triage}</span></td>
                <td>{c.complaint}</td>
                <td>{c.doctorName || '-'}</td>
                <td>{formatDateTime(c.arrivedAt)}</td>
                <td><span className={STATUS_BADGE[c.status]}>{c.status}</span></td>
                <td className="action-cell"><button className="btn btn-sm btn-outline" onClick={() => setOpenId(c.id)}>{isActive ? 'Open' : 'View'}</button></td>
              </tr>
            ))}
            {cases.length === 0 && <tr><td colSpan="8" className="empty-row">No Data</td></tr>}
          </tbody>
        </table>
        <Pagination page={page} pages={pages} total={total} onPageChange={setPage} />
      </div>

      {register && (
        <RegisterModal
          onClose={() => setRegister(false)}
          onDone={(c) => { setRegister(false); load(); setOpenId(c.id); }}
        />
      )}
      {openId && <CaseDetail caseId={openId} onClose={() => setOpenId(null)} onChanged={load} />}
    </div>
  );
}
