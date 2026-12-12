import { useEffect, useMemo, useState } from 'react';
import Select from './Select.jsx';
import SearchIcon from './SearchIcon.jsx';
import HmsModal from './HmsModal.jsx';
import api from '../api/axios';
import { useToast } from '../context/ToastContext';

// Admits a patient to a bed (creating the IPD visit). `fromVisit` pre-fills it from an OPD visit.
// `ward` limits the choice to beds of one ward (e.g. 'ICU'); `reason` pre-fills the reason for admission.
export default function AdmitModal({ fromVisit, ward, reason, onClose, onDone }) {
  const toast = useToast();
  const [patients, setPatients] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [beds, setBeds] = useState([]);
  const [search, setSearch] = useState('');
  const [form, setForm] = useState({
    patientId: fromVisit?.patientId || '',
    doctorId: fromVisit?.doctorId || '',
    bedId: '',
    reason: fromVisit ? fromVisit.diagnosis || fromVisit.complaint || '' : reason || ''
  });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    Promise.all([api.get('/patients'), api.get('/doctors'), api.get('/beds')]).then(([p, d, b]) => {
      setPatients(p.data);
      setDoctors(d.data);
      setBeds(b.data.beds);
    });
  }, []);

  // Patients already in a bed can't be admitted again.
  const admitted = useMemo(() => new Set(beds.filter((b) => b.admission).map((b) => b.admission.patientId)), [beds]);
  const patientOptions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return patients.filter(
      (p) => !admitted.has(p.id) && (!q || p.name?.toLowerCase().includes(q) || p.patientId?.toLowerCase().includes(q) || p.primaryPhone?.includes(q))
    );
  }, [patients, search, admitted]);
  const freeBeds = beds.filter((b) => b.status === 'Available' && (!ward || b.ward === ward));

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const { bedId, ...body } = form;
      await api.post(`/beds/${bedId}/admit`, { ...body, ...(fromVisit ? { visitId: fromVisit.id } : {}) });
      toast('Patient admitted successfully');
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
      title={`Admit Patient (${ward || 'IPD'})${fromVisit ? ` - from ${fromVisit.visitNo}` : ''}`}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-outline" type="button" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" type="submit" form="admit-form" disabled={saving}>{saving ? 'Admitting...' : 'Admit Patient'}</button>
        </>
      }
    >
      <form id="admit-form" onSubmit={submit} className="hms-form">
        {error && <div className="alert-error">{error}</div>}
        <div className="hms-grid">
          <div className="span-2">
            <label>Patient</label>
            {!fromVisit && (
              <div style={{ position: 'relative', marginBottom: 6 }}>
                <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by name, mobile or patient ID..." style={{ paddingRight: 34 }} />
                <span style={{ position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)', color: '#9ca3af', fontSize: 14, pointerEvents: 'none' }}><SearchIcon /></span>
              </div>
            )}
            <Select required disabled={!!fromVisit} value={form.patientId} onChange={(e) => setForm({ ...form, patientId: e.target.value })}>
              <option value="">{search.trim() ? `Select patient (${patientOptions.length} found)` : 'Select patient'}</option>
              {(fromVisit ? patients.filter((p) => p.id === fromVisit.patientId) : patientOptions).map((p) => (
                <option key={p.id} value={p.id}>{p.name} - {p.patientId} - {p.primaryPhone}</option>
              ))}
            </Select>
          </div>
          <div>
            <label>Doctor</label>
            <Select value={form.doctorId} onChange={(e) => setForm({ ...form, doctorId: e.target.value })}>
              <option value="">Select doctor (optional)</option>
              {doctors.map((d) => <option key={d.id} value={d.id}>{d.name} - {d.department}</option>)}
            </Select>
          </div>
          <div>
            <label>Bed</label>
            <Select required value={form.bedId} onChange={(e) => setForm({ ...form, bedId: e.target.value })}>
              <option value="">{freeBeds.length ? 'Select an available bed' : `No ${ward ? `${ward} ` : ''}beds available`}</option>
              {freeBeds.map((b) => <option key={b.id} value={b.id}>Bed {b.bedNumber} - {b.ward} ({'₹'}{b.dailyCharge || 0}/day)</option>)}
            </Select>
          </div>
          <div className="span-2">
            <label>Reason for admission</label>
            <input maxLength={300} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} placeholder="Reason for admission" />
          </div>
        </div>
      </form>
    </HmsModal>
  );
}
