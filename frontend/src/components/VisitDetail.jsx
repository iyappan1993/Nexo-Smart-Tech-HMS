import { useEffect, useState } from 'react';
import Select from './Select.jsx';
import DatePicker from './DatePicker.jsx';
import HmsModal from './HmsModal.jsx';
import PrescriptionSection from './PrescriptionSection.jsx';
import AllergyBanner from './AllergyBanner.jsx';
import RecordLabResults from './RecordLabResults.jsx';
import { isMedicineCharge, useUnsavedMedicines } from '../utils/medicines';
import api from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useConfirm } from '../context/ConfirmContext';
import { formatDate, formatDateTime } from '../utils/date';

const VITALS = [
  { key: 'bp', label: 'BP (mmHg)', placeholder: '120/80', type: 'text' },
  { key: 'pulse', label: 'Pulse (bpm)', type: 'number' },
  { key: 'temperature', label: 'Temp (°F)', type: 'number', step: '0.1' },
  { key: 'spo2', label: 'SpO2 (%)', type: 'number' },
  { key: 'respRate', label: 'Resp. rate (/min)', type: 'number' },
  { key: 'weight', label: 'Weight (kg)', type: 'number', step: '0.1' },
  { key: 'height', label: 'Height (cm)', type: 'number', step: '0.1' }
];

const STATUS_BADGE = {
  Registered: 'badge badge-yellow',
  'In Consultation': 'badge badge-blue',
  Completed: 'badge badge-green',
  Cancelled: 'badge badge-gray',
  Admitted: 'badge badge-blue',
  Discharged: 'badge badge-green'
};
export const statusBadge = (status) => STATUS_BADGE[status] || 'badge badge-gray';
export const statusLabel = (status) => (status === 'Registered' ? 'Waiting' : status);

const vitalsText = (v = {}) =>
  [
    v.bp && `BP ${v.bp}`,
    v.pulse != null && `Pulse ${v.pulse}`,
    v.temperature != null && `Temp ${v.temperature}°F`,
    v.spo2 != null && `SpO2 ${v.spo2}%`,
    v.respRate != null && `RR ${v.respRate}`,
    v.weight != null && `${v.weight} kg`,
    v.height != null && `${v.height} cm`
  ].filter(Boolean).join('  ·  ');

const toForm = (v) => ({
  complaint: v.complaint || '',
  diagnosis: v.diagnosis || '',
  advice: v.advice || '',
  followUpDate: v.followUpDate || '',
  vitals: Object.fromEntries(VITALS.map((f) => [f.key, v.vitals?.[f.key] ?? '']))
});

function Section({ title, action, children }) {
  return (
    <div className="appt-detail-section">
      <div className="appt-detail-section-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span>{title}</span>
        {action}
      </div>
      <div className="visit-section-body hms-form">{children}</div>
    </div>
  );
}

function VitalInput({ field, value, onChange, disabled }) {
  return (
    <div>
      <label>{field.label}</label>
      <input
        type={field.type}
        step={field.step}
        min={field.type === 'number' ? 0 : undefined}
        maxLength={field.key === 'bp' ? 10 : undefined}
        placeholder={field.placeholder}
        disabled={disabled}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

// Full record of one OPD or IPD visit: vitals, clinical notes, progress notes (IPD), charges and billing.
export default function VisitDetail({ visitId, onClose, onChanged, onDischarge, onAdmit }) {
  const { user } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const role = user?.role;
  const isClinician = role === 'admin' || role === 'doctor';
  const canEdit = isClinician || role === 'nurse';
  const canBill = ['admin', 'receptionist', 'doctor'].includes(role);
  const canManageBed = ['admin', 'receptionist', 'nurse'].includes(role);

  const [visit, setVisit] = useState(null);
  const [form, setForm] = useState(null);
  const [note, setNote] = useState({ kind: 'Doctor', text: '', vitals: {} });
  const [charge, setCharge] = useState({ labTestId: '', description: '', amount: '' });
  const [fee, setFee] = useState('');
  const [labTests, setLabTests] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const { unsaved, guard, remind } = useUnsavedMedicines();

  const load = () =>
    api.get(`/visits/${visitId}`).then((res) => {
      setVisit(res.data);
      setForm(toForm(res.data));
    }).catch(() => {
      toast('Could not load this visit', 'error');
      onClose();
    });

  useEffect(() => { load(); }, [visitId]);
  useEffect(() => {
    api.get('/lab-tests/options')
      .then((res) => setLabTests(res.data))
      .catch(() => toast('Could not load the lab test list', 'error'));
  }, []);

  if (!visit || !form) return null;

  const isOpen = ['Registered', 'In Consultation', 'Admitted'].includes(visit.status);
  const isOpd = visit.type === 'OPD';
  const readOnly = !isOpen || !canEdit;
  const clinicalLocked = readOnly || role === 'nurse';

  // Runs an API call, then reloads the visit and tells the parent list to refresh.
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

  // OPD visits don't capture vitals (taken at patient registration), so don't send them
  const payload = () => { if (!isOpd) return form; const { vitals, ...rest } = form; return rest; };
  const save = async () => { if (await run(() => api.put(`/visits/${visit.id}/consultation`, payload()), 'Saved')) remind(); };
  const close = () => guard(onClose);

  const complete = async () => {
    if (!(await confirm({ title: 'Complete Consultation', message: 'Finish this consultation and generate the bill?', confirmText: 'Complete' }))) return;
    await run(async () => {
      await api.put(`/visits/${visit.id}/consultation`, payload());
      return api.post(`/visits/${visit.id}/complete`, fee === '' ? {} : { consultationFee: Number(fee) });
    }, 'Consultation completed');
  };

  const cancel = async () => {
    if (!(await confirm({ title: 'Cancel Visit', message: `Cancel ${visit.visitNo} for ${visit.patientName}?`, confirmText: 'Cancel visit' }))) return;
    run(() => api.post(`/visits/${visit.id}/cancel`), 'Visit cancelled');
  };

  const addNote = async (e) => {
    e.preventDefault();
    const res = await run(() => api.post(`/visits/${visit.id}/notes`, note), 'Note added');
    if (res) setNote({ ...note, text: '', vitals: {} });
  };

  const addCharge = async (e) => {
    e.preventDefault();
    // A lab test is billed by id so the server takes its name and price from the master.
    const res = await run(
      () => charge.labTestId && charge.labTestId !== 'other'
        ? api.post(`/visits/${visit.id}/lab-tests`, { labTestId: charge.labTestId })
        : api.post(`/visits/${visit.id}/charges`, charge),
      charge.labTestId && charge.labTestId !== 'other' ? 'Lab test added and billed' : 'Charge added'
    );
    if (res) setCharge({ labTestId: '', description: '', amount: '' });
  };

  // The Service dropdown holds a lab test id, or 'other' for a service typed by hand.
  const selectService = (e) => {
    const test = labTests.find((t) => t.id === e.target.value);
    setCharge(test
      ? { labTestId: test.id, description: `Lab Test - ${test.name}`, amount: test.price }
      : { labTestId: e.target.value, description: '', amount: '' });
  };

  const removeCharge = (c) => run(() => api.delete(`/visits/${visit.id}/charges/${c.id}`), 'Charge removed');

  const total = visit.charges.reduce((sum, c) => sum + c.amount, 0);
  const showChargeActions = isOpen && canBill;

  const footer = (
    <>
      {isOpd && isOpen && ['admin', 'receptionist', 'doctor'].includes(role) && (
        <button className="btn btn-danger-outline" disabled={busy} onClick={cancel} style={{ marginRight: 'auto' }}>Cancel Visit</button>
      )}
      {!isOpd && isOpen && canManageBed && onDischarge && (
        <button className="btn btn-danger-outline" onClick={() => guard(() => onDischarge(visit))} style={{ marginRight: 'auto' }}>Discharge</button>
      )}
      <button className="btn btn-outline" onClick={close}>Close</button>
      {!readOnly && <button className="btn btn-outline" disabled={busy} onClick={save}>Save</button>}
      {isOpd && visit.status === 'Registered' && isClinician && (
        <button className="btn btn-primary" disabled={busy} onClick={() => run(() => api.post(`/visits/${visit.id}/start`), 'Consultation started')}>Start Consultation</button>
      )}
      {isOpd && visit.status === 'In Consultation' && isClinician && (
        <>
          <div className="hms-form visit-fee">
            <input type="number" min="0" placeholder="Fee (default: doctor fee)" value={fee} onChange={(e) => setFee(e.target.value)} title="Consultation fee" />
          </div>
          <button className="btn btn-primary" disabled={busy} onClick={() => guard(complete)}>Complete &amp; Bill</button>
        </>
      )}
      {isOpd && visit.status === 'Completed' && canManageBed && onAdmit && (
        <button className="btn btn-primary" onClick={() => onAdmit(visit)}>Admit to IPD</button>
      )}
    </>
  );

  return (
    <HmsModal
      drawer
      title={`${isOpd ? 'OPD' : 'IPD'} Visit · ${visit.visitNo}`}
      badge={<span className={statusBadge(visit.status)}>{statusLabel(visit.status)}</span>}
      onClose={close}
      footer={footer}
    >
      <div className="appt-detail-body" style={{ padding: 0 }}>
        <AllergyBanner patientId={visit.patientId} />
        <div className="appt-detail-sidebar">
          <div className="appt-detail-name">{visit.patientName}</div>
          <div className="appt-detail-field"><label>Patient ID</label><span>{visit.patientCode || '-'}</span></div>
          <div className="appt-detail-field"><label>Gender / Age</label><span>{visit.patientGender || '-'}{visit.patientAge != null ? ` · ${visit.patientAge} yrs` : ''}</span></div>
          <div className="appt-detail-field"><label>Phone Number</label><span>{visit.patientMobile || '-'}</span></div>
          <div className="appt-detail-field"><label>Doctor</label><span>{visit.doctorName ? `Dr. ${visit.doctorName}` : '-'}</span></div>
          <div className="appt-detail-field"><label>Department</label><span>{visit.department || '-'}</span></div>
          {isOpd ? (
            <div className="appt-detail-field"><label>Token</label><span>#{visit.tokenNo}</span></div>
          ) : (
            <div className="appt-detail-field"><label>Bed</label><span>{visit.bedNumber ? `${visit.bedNumber} (${visit.ward})` : '-'}</span></div>
          )}
          <div className="appt-detail-field"><label>{isOpd ? 'Visit Date' : 'Admitted On'}</label><span>{isOpd ? formatDate(visit.date) : formatDateTime(visit.startedAt)}</span></div>
          {visit.endedAt && <div className="appt-detail-field"><label>{isOpd ? 'Closed On' : 'Discharged On'}</label><span>{formatDateTime(visit.endedAt)}</span></div>}
          {visit.opdVisitNo && <div className="appt-detail-field"><label>Admitted From</label><span>{visit.opdVisitNo}</span></div>}
        </div>

        <div className="appt-detail-main">
          {error && <div className="alert-error">{error}</div>}

          {!isOpd && <Section title="Vitals">
            <div className="hms-grid-4">
              {VITALS.map((f) => (
                <VitalInput
                  key={f.key}
                  field={f}
                  disabled={readOnly}
                  value={form.vitals[f.key]}
                  onChange={(v) => setForm({ ...form, vitals: { ...form.vitals, [f.key]: v } })}
                />
              ))}
            </div>
          </Section>}

          <Section title={isOpd ? 'Consultation' : 'Clinical Details'}>
            <div className="hms-grid">
              <div>
                <label>Complaint</label>
                <input maxLength={500} disabled={clinicalLocked} value={form.complaint} onChange={(e) => setForm({ ...form, complaint: e.target.value })} />
              </div>
              <div>
                <label>Diagnosis</label>
                <input maxLength={500} disabled={clinicalLocked} value={form.diagnosis} onChange={(e) => setForm({ ...form, diagnosis: e.target.value })} />
              </div>
              <div className={isOpd ? '' : 'span-2'}>
                <label>Advice / Treatment Plan</label>
                <textarea rows={3} maxLength={1000} disabled={clinicalLocked} value={form.advice} onChange={(e) => setForm({ ...form, advice: e.target.value })} />
              </div>
              {isOpd && (
                <div>
                  <label>Follow-up Date</label>
                  <DatePicker disabled={clinicalLocked} min={visit.date} value={form.followUpDate} onChange={(e) => setForm({ ...form, followUpDate: e.target.value })} />
                </div>
              )}
            </div>
          </Section>

          {!isOpd && (
            <Section title={`Progress Notes (${visit.progress.length})`}>
              {visit.progress.length === 0 && <div className="visit-empty">No notes yet</div>}
              {[...visit.progress].reverse().map((p) => (
                <div className="visit-note" key={p.id}>
                  <div className="visit-note-head">
                    <span className={p.kind === 'Doctor' ? 'badge badge-blue' : 'badge badge-green'}>{p.kind}</span>
                    <span>{p.byName} · {formatDateTime(p.at)}</span>
                  </div>
                  {p.vitals && <div className="visit-note-vitals">{vitalsText(p.vitals)}</div>}
                  <div>{p.text}</div>
                </div>
              ))}
              {isOpen && canEdit && (
                <form onSubmit={addNote} style={{ marginTop: 12 }}>
                  <div className="hms-grid-4">
                    {role === 'admin' && (
                      <div>
                        <label>Note by</label>
                        <Select value={note.kind} onChange={(e) => setNote({ ...note, kind: e.target.value })}>
                          <option>Doctor</option>
                          <option>Nurse</option>
                        </Select>
                      </div>
                    )}
                    {VITALS.slice(0, 4).map((f) => (
                      <VitalInput key={f.key} field={f} value={note.vitals[f.key] ?? ''} onChange={(v) => setNote({ ...note, vitals: { ...note.vitals, [f.key]: v } })} />
                    ))}
                  </div>
                  <label style={{ marginTop: 12 }}>New note</label>
                  <textarea rows={2} maxLength={1000} required placeholder="Round notes, medication given, observations..." value={note.text} onChange={(e) => setNote({ ...note, text: e.target.value })} />
                  <button className="btn btn-primary btn-sm" type="submit" disabled={busy} style={{ marginTop: 10 }}>+ Add Note</button>
                </form>
              )}
            </Section>
          )}

          {visit.discharge && (visit.discharge.summary || visit.discharge.condition) && (
            <Section title="Discharge Summary">
              <div className="hms-grid">
                <div><label>Condition</label><div className="detail-field-value">{visit.discharge.condition || '-'}</div></div>
                <div><label>Follow-up</label><div className="detail-field-value">{visit.discharge.followUp || '-'}</div></div>
                <div className="span-2"><label>Summary</label><div className="detail-field-value" style={{ fontWeight: 500 }}>{visit.discharge.summary || '-'}</div></div>
              </div>
            </Section>
          )}

          <PrescriptionSection items={visit.prescriptions} baseUrl={`/visits/${visit.id}`} canPrescribe={isOpen && isClinician} canReturn={isClinician && visit.status !== 'Cancelled'} busy={busy} run={run} unsaved={unsaved} />

          {visit.charges.some((c) => c.labTest) && (
            <Section title="Lab Results">
              <RecordLabResults recordId={visit.id} refreshKey={visit.charges.length} />
            </Section>
          )}

          <Section title="Charges & Billing" action={visit.invoiceNo && <span className={visit.invoiceStatus === 'Paid' ? 'badge badge-green' : 'badge badge-yellow'}>{visit.invoiceNo} · {visit.invoiceStatus}</span>}>
            <table className="table">
              <thead>
                <tr><th>Description</th><th style={{ width: 120 }}>Amount</th>{showChargeActions && <th style={{ width: 90 }} />}</tr>
              </thead>
              <tbody>
                {visit.charges.map((c) => (
                  <tr key={c.id}>
                    <td>
                      {c.description}
                      {c.invoice && <div className="visit-sub">{c.invoice.invoiceNo} · {c.invoice.status}</div>}
                      {showChargeActions && isMedicineCharge(c) && <div className="visit-sub">To take it back, use Return under Medicines or in Pharmacy</div>}
                    </td>
                    <td>{'₹'}{c.amount}</td>
                    {showChargeActions && (
                      <td>{c.byName !== 'System' && !isMedicineCharge(c) && c.invoice?.status !== 'Paid' && <button type="button" className="btn btn-danger-outline btn-sm" disabled={busy} onClick={() => removeCharge(c)}>Remove</button>}</td>
                    )}
                  </tr>
                ))}
                {visit.charges.length === 0 && (
                  <tr><td colSpan="3" className="empty-row">{isOpd ? 'The consultation fee is added when the visit is completed' : 'Bed charges are added at discharge'}</td></tr>
                )}
                {visit.charges.length > 0 && (
                  <tr className="visit-total-row"><td>Total</td><td>{'₹'}{total}</td>{showChargeActions && <td />}</tr>
                )}
              </tbody>
            </table>
            {showChargeActions && (
              <form className="visit-inline-form" onSubmit={addCharge}>
                <div>
                  <label>Service</label>
                  <Select required value={charge.labTestId} onChange={selectService}>
                    <option value="">Select service</option>
                    {labTests.map((t) => <option key={t.id} value={t.id}>{t.name} - {'₹'}{t.price}</option>)}
                    <option value="other">Other (type below)</option>
                  </Select>
                  {charge.labTestId === 'other' && (
                    <input required autoFocus maxLength={120} placeholder="e.g. ECG, dressing, injection" value={charge.description} onChange={(e) => setCharge({ ...charge, description: e.target.value })} style={{ marginTop: 8 }} />
                  )}
                </div>
                <div>
                  <label>Amount ({'₹'})</label>
                  <input required type="number" min="1" disabled={!!charge.labTestId && charge.labTestId !== 'other'} value={charge.amount} onChange={(e) => setCharge({ ...charge, amount: e.target.value })} />
                </div>
                <button className="btn btn-outline" type="submit" disabled={busy}>+ Add Charge</button>
              </form>
            )}
            {visit.medicineBills?.length > 0 && (
              <div style={{ marginTop: 14 }}>
                <label>Medicine bills (separate from the visit bill)</label>
                <table className="table">
                  <tbody>
                    {visit.medicineBills.map((b) => (
                      <tr key={b.saleNo}>
                        <td>Pharmacy {b.saleNo}{b.invoiceNo && <div className="visit-sub">{b.invoiceNo}</div>}</td>
                        <td style={{ width: 90 }}><span className={b.status === 'Paid' ? 'badge badge-green' : 'badge badge-yellow'}>{b.status}</span></td>
                        <td style={{ width: 120 }}>{'₹'}{b.status === 'Cancelled' ? 0 : b.amount}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {(visit.invoiceNo || visit.medicineBills?.length > 0) && <p className="hms-hint" style={{ margin: '10px 0 0' }}>Payment is managed in Billing.</p>}
          </Section>
        </div>
      </div>
    </HmsModal>
  );
}
