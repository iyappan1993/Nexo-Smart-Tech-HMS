import { useEffect, useState } from 'react';
import Select from './Select.jsx';
import HmsModal from './HmsModal.jsx';
import api from '../api/axios';
import { useToast } from '../context/ToastContext';

const CONDITIONS = ['Recovered', 'Improved', 'Stable', 'Referred', 'LAMA', 'Absconded', 'Deceased'];

// What will be billed, what is still owed and which results are missing, before the patient leaves.
function DischargeCheck({ check }) {
  return (
    <>
      <strong>Final bill</strong>
      <table className="table">
        <tbody>
          {check.lines.map((line, i) => <tr key={i}><td>{line.description}</td><td style={{ width: 110 }}>₹{line.amount}</td></tr>)}
          {check.lines.length === 0 && <tr><td colSpan="2" className="empty-row">Nothing to bill</td></tr>}
          <tr className="visit-total-row"><td>Total</td><td>₹{check.finalTotal}</td></tr>
        </tbody>
      </table>
      {check.dues.length > 0 && (
        <div className="alert-error" style={{ marginTop: 10 }}>
          <strong>Unpaid bills: ₹{check.duesTotal}</strong>
          {check.dues.map((d) => <div key={d.invoiceNo}>{d.invoiceNo} · ₹{d.total} · {d.what}</div>)}
          <div>Collect these in Billing, along with the final bill.</div>
        </div>
      )}
      {check.advanceHeld > 0 && (
        <p className="hms-hint" style={{ marginTop: 10 }}>Advance held: <strong>₹{check.advanceHeld}</strong>. Use it on the bill in Billing, then refund what is left in Advances &amp; Refunds.</p>
      )}
      {check.pendingResults.length > 0 && (
        <div className="alert-error" style={{ marginTop: 10 }}>Lab results still pending: {check.pendingResults.join(', ')}</div>
      )}
    </>
  );
}

export default function DischargeModal({ bedId, bedNumber, patientName, onClose, onDone }) {
  const toast = useToast();
  const [form, setForm] = useState({ condition: '', summary: '', followUp: '' });
  const [check, setCheck] = useState(null);
  const [checkError, setCheckError] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api.get(`/beds/${bedId}/discharge-check`)
      .then((res) => setCheck(res.data))
      .catch((err) => setCheckError(err.response?.data?.message || 'The bill preview could not be loaded'));
  }, [bedId]);

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const res = await api.post(`/beds/${bedId}/discharge`, { ...form, notes: form.summary });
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
      title={`Discharge - ${patientName}`}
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
        <p className="hms-hint">Bed {bedNumber} will be freed and the bill below generated.</p>
        {check ? <DischargeCheck check={check} /> : <div className="visit-empty">{checkError || 'Loading the bill...'}</div>}
        <div className="hms-grid" style={{ marginTop: 14 }}>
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
