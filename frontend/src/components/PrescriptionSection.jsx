import { useEffect, useState } from 'react';
import Select from './Select.jsx';
import api from '../api/axios';
import { useToast } from '../context/ToastContext';
import { useConfirm } from '../context/ConfirmContext';
import { postWithAllergyCheck } from '../utils/allergyCheck';
import { formatDateTime } from '../utils/date';

// perDay is used to suggest the quantity (one unit per dose); null means the doctor types it.
const FREQUENCIES = [
  { label: 'Once daily', perDay: 1 },
  { label: 'Twice daily', perDay: 2 },
  { label: 'Thrice daily', perDay: 3 },
  { label: 'Four times daily', perDay: 4 },
  { label: 'At bedtime', perDay: 1 },
  { label: 'As needed', perDay: null }
];
const EMPTY = { medicineId: '', dose: '', frequency: '', days: '', quantity: '', dosage: '' };

// The doctor's medicine list on a visit or emergency case. `baseUrl` is that record's API path, and
// `run(action, message)` is the parent's helper that calls the API and reloads the record.
export default function PrescriptionSection({ items = [], baseUrl, canPrescribe, canReturn, busy, run, unsaved }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [medicines, setMedicines] = useState([]);
  const [rx, setRx] = useState(EMPTY);
  const [draft, setDraft] = useState([]); // medicines typed in but not saved yet

  useEffect(() => {
    api.get('/medicines/available')
      .then((res) => {
        // One entry per medicine: Pharmacy chooses the batch when dispensing.
        const unique = new Map();
        res.data.forEach((m) => { const key = `${m.name} ${m.strength}`.trim(); if (!unique.has(key)) unique.set(key, { id: m.id, label: key }); });
        setMedicines([...unique.values()]);
      })
      .catch(() => toast('Could not load the medicine list', 'error'));
  }, []);

  // Tells the parent (and the browser, on refresh or tab close) that there is something to lose.
  const pending = canPrescribe && (draft.length > 0 || Boolean(rx.medicineId));
  useEffect(() => {
    unsaved.current = pending;
    if (!pending) return undefined;
    const warn = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => { unsaved.current = false; window.removeEventListener('beforeunload', warn); };
  }, [pending]);

  // Changing frequency or days recalculates the quantity; it can still be overtyped.
  const setSchedule = (patch) => {
    const next = { ...rx, ...patch };
    const perDay = FREQUENCIES.find((f) => f.label === next.frequency)?.perDay;
    setRx(perDay && Number(next.days) > 0 ? { ...next, quantity: perDay * Number(next.days) } : next);
  };

  // "+ Add Medicine" puts the entry on the list below; nothing is saved until "Save Medicines".
  const add = (e) => {
    e.preventDefault();
    const label = medicines.find((m) => m.id === rx.medicineId)?.label || 'Medicine';
    setDraft([...draft, { ...rx, label, key: Date.now() + Math.random() }]);
    setRx(EMPTY);
  };
  const dropDraft = (key) => setDraft(draft.filter((d) => d.key !== key));
  const save = async () => {
    if (rx.medicineId) return toast('Click + Add Medicine first, to add the medicine you are typing', 'error');
    const payload = draft.map(({ medicineId, dose, frequency, days, quantity, dosage }) => ({ medicineId, dose, frequency, dosage, days: Number(days), quantity: Number(quantity) }));
    const res = await run(() => postWithAllergyCheck(confirm, `${baseUrl}/prescriptions`, { items: payload }, 'Prescribe anyway'));
    if (!res) return;
    setDraft([]);
    // A warning means the medicines went out but no bill was made, so it replaces the success message.
    if (res.data.warning) toast(res.data.warning, 'error');
    else toast(payload.length > 1 ? `${payload.length} medicines saved and billed in Pharmacy` : 'Medicine saved and billed in Pharmacy');
  };
  const takeBack = async (item) => {
    if (!(await confirm({
      title: 'Return medicine',
      message: `Return ${item.name} × ${item.quantity} to stock and take it off the bill? Only do this if the patient has not taken it.`,
      confirmText: 'Return',
      focusCancel: true
    }))) return;
    run(() => api.post(`/pharmacy/sales/${item.sale}/return`, { medicineId: item.dispensedMedicine || item.medicine }), 'Medicine returned to stock');
  };
  const remove = (item) => run(() => api.delete(`${baseUrl}/prescriptions/${item.id}`), 'Medicine removed');

  return (
    <div className="appt-detail-section">
      <div className="appt-detail-section-header"><span>Medicines ({items.length})</span></div>
      <div className="visit-section-body hms-form">
        {items.length === 0 && <div className="visit-empty">No medicines added</div>}
        {items.map((item) => (
          <div className="visit-note" key={item.id}>
            <div className="visit-note-head">
              <span className={item.sale && !item.returnedAt ? 'badge badge-green' : 'badge badge-yellow'}>{item.returnedAt ? 'Returned' : item.sale ? 'Dispensed / Billed' : 'Pending'}</span>
              <span>{item.byName} · {formatDateTime(item.at)}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
              <span>{item.name} × {item.quantity}{[item.dose, item.frequency, item.days && `${item.days} days`, item.dosage].filter(Boolean).map((t) => ` · ${t}`).join('')}</span>
              {canPrescribe && !item.sale && <button type="button" className="btn btn-danger-outline btn-sm" disabled={busy} onClick={() => remove(item)}>Remove</button>}
              {canReturn && item.sale && !item.returnedAt && <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => takeBack(item)}>Return</button>}
            </div>
            {item.dispensedQuantity && (item.dispensedQuantity !== item.quantity || item.dispensedName !== item.name) && (
              <div className="visit-sub">Given: {item.dispensedName} × {item.dispensedQuantity}</div>
            )}
          </div>
        ))}
        {canPrescribe && (
          <form onSubmit={add} style={{ marginTop: 12 }}>
            <div className="hms-grid">
              <div className="span-2">
                <label>Medicine</label>
                <Select required value={rx.medicineId} onChange={(e) => setRx({ ...rx, medicineId: e.target.value })}>
                  <option value="">{medicines.length ? 'Select medicine' : 'No medicines in stock'}</option>
                  {medicines.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
                </Select>
              </div>
              <div>
                <label>Dose</label>
                <input required maxLength={50} placeholder="e.g. 1 tablet, 5 ml" value={rx.dose} onChange={(e) => setRx({ ...rx, dose: e.target.value })} />
              </div>
              <div>
                <label>Frequency</label>
                <Select required value={rx.frequency} onChange={(e) => setSchedule({ frequency: e.target.value })}>
                  <option value="">Select frequency</option>
                  {FREQUENCIES.map((f) => <option key={f.label}>{f.label}</option>)}
                </Select>
              </div>
              <div>
                <label>Days</label>
                <input required type="number" min="1" max="365" step="1" value={rx.days} onChange={(e) => setSchedule({ days: e.target.value })} />
              </div>
              <div>
                <label>Quantity</label>
                <input required type="number" min="1" step="1" value={rx.quantity} onChange={(e) => setRx({ ...rx, quantity: e.target.value })} />
              </div>
              <div className="span-2">
                <label>Instructions</label>
                <input maxLength={200} placeholder="e.g. after food" value={rx.dosage} onChange={(e) => setRx({ ...rx, dosage: e.target.value })} />
              </div>
            </div>
            <button className="btn btn-outline" type="submit" disabled={busy} style={{ marginTop: 10 }}>+ Add Medicine</button>
          </form>
        )}
        {canPrescribe && draft.length > 0 && (
          <div style={{ marginTop: 14 }}>
            <label>To be saved ({draft.length})</label>
            {draft.map((d) => (
              <div className="visit-note" key={d.key}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                  <span>{d.label} × {d.quantity}{[d.dose, d.frequency, d.days && `${d.days} days`, d.dosage].filter(Boolean).map((t) => ` · ${t}`).join('')}</span>
                  <button type="button" className="btn btn-danger-outline btn-sm" disabled={busy} onClick={() => dropDraft(d.key)}>Remove</button>
                </div>
              </div>
            ))}
            <button className="btn btn-primary" type="button" disabled={busy} onClick={save} style={{ marginTop: 10 }}>Save Medicines ({draft.length})</button>
          </div>
        )}
      </div>
    </div>
  );
}
