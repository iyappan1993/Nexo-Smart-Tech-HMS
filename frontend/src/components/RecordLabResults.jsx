import { useEffect, useState } from 'react';
import api from '../api/axios';
import LabResultList from './LabResultList';

// Lab tests for one patient, or for one visit / emergency case. `refreshKey` reloads after a test is ordered.
export default function RecordLabResults({ patientId, recordId, refreshKey }) {
  const [rows, setRows] = useState(null);
  const [failed, setFailed] = useState(false);

  const load = () =>
    api.get('/lab-results', { params: patientId ? { patientId } : { recordId } })
      .then((res) => { setRows(res.data.data); setFailed(false); })
      .catch(() => setFailed(true));

  useEffect(() => { load(); }, [patientId, recordId, refreshKey]);

  if (failed) return <div className="alert-error">Lab results could not be loaded.</div>;
  if (!rows) return <div className="visit-empty">Loading...</div>;
  if (rows.length === 0) return <div className="visit-empty">No lab tests ordered</div>;
  return <LabResultList rows={rows} showPatient={Boolean(patientId)} onSaved={load} />;
}
