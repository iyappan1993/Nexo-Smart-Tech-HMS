import { useState } from 'react';
import api from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatDateTime } from '../utils/date';

// Ordered lab tests with their results, and the box to enter or correct one.
export default function LabResultList({ rows, showPatient, onSaved }) {
  const { user } = useAuth();
  const toast = useToast();
  const canEnter = ['admin', 'doctor', 'nurse'].includes(user?.role);
  const [editing, setEditing] = useState(null); // { id, text }
  const [saving, setSaving] = useState(false);

  // Not a <form>: the list also sits inside other drawers.
  const save = async (row) => {
    setSaving(true);
    try {
      await api.put(`/lab-results/${row.source}/${row.recordId}/${row.id}`, { result: editing.text });
      toast('Result saved');
      setEditing(null);
      await onSaved();
    } catch (err) {
      toast(err.response?.data?.message || 'Could not save the result', 'error');
    } finally {
      setSaving(false);
    }
  };

  return rows.map((row) => (
    <div className="visit-note" key={row.id}>
      <div className="visit-note-head">
        <span className={row.result ? 'badge badge-green' : 'badge badge-yellow'}>{row.result ? 'Completed' : 'Result pending'}</span>
        <span>Ordered {row.orderedBy ? `by ${row.orderedBy} · ` : ''}{formatDateTime(row.orderedAt)}</span>
      </div>
      <div className="lab-row">
        <div>
          <strong>{row.testName}</strong>{row.sampleType ? ` · ${row.sampleType}` : ''}
          {showPatient && <div className="visit-sub">{row.patientName}{row.patientCode ? ` (${row.patientCode})` : ''} · {row.recordNo}</div>}
          {row.paymentStatus && row.paymentStatus !== 'Paid' && <div className="visit-sub">Payment: {row.paymentStatus}</div>}
        </div>
        {canEnter && editing?.id !== row.id && (
          <button type="button" className={'btn btn-sm ' + (row.result ? 'btn-outline' : 'btn-primary')} onClick={() => setEditing({ id: row.id, text: row.result })}>
            {row.result ? 'Edit' : 'Enter result'}
          </button>
        )}
      </div>
      {editing?.id === row.id ? (
        <div style={{ marginTop: 8 }}>
          <textarea autoFocus rows={4} maxLength={2000} aria-label={`Result for ${row.testName}`} placeholder="e.g. Haemoglobin 13.2 g/dL (normal 12-16)" value={editing.text} onChange={(e) => setEditing({ ...editing, text: e.target.value })} style={{ width: '100%' }} />
          <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
            <button type="button" className="btn btn-primary btn-sm" disabled={saving || !editing.text.trim()} onClick={() => save(row)}>Save result</button>
            <button type="button" className="btn btn-outline btn-sm" disabled={saving} onClick={() => setEditing(null)}>Cancel</button>
          </div>
        </div>
      ) : row.result && (
        <>
          <div className="lab-result-text">{row.result}</div>
          <div className="visit-sub">Entered by {row.resultBy || '-'} · {formatDateTime(row.resultAt)}</div>
        </>
      )}
    </div>
  ));
}
