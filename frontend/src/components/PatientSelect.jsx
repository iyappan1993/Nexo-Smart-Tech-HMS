import { useEffect, useMemo, useState } from 'react';
import Select from './Select.jsx';
import SearchIcon from './SearchIcon.jsx';
import api from '../api/axios';

// Search box + dropdown of registered patients. onChange receives the patient id ('' when cleared).
export default function PatientSelect({ value, onChange, required, disabled, placeholder = 'Select patient' }) {
  const [patients, setPatients] = useState([]);
  const [search, setSearch] = useState('');

  useEffect(() => { api.get('/patients').then((res) => setPatients(res.data)); }, []);

  const options = useMemo(() => {
    const q = search.trim().toLowerCase();
    return patients.filter(
      (p) => p.id === value || !q || p.name?.toLowerCase().includes(q) || p.patientId?.toLowerCase().includes(q) || p.primaryPhone?.includes(q)
    );
  }, [patients, search, value]);

  return (
    <>
      {!disabled && (
        <div style={{ position: 'relative', marginBottom: 6 }}>
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by name, mobile or patient ID..." style={{ paddingRight: 34 }} />
          <span style={{ position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)', color: '#9ca3af', fontSize: 14, pointerEvents: 'none' }}><SearchIcon /></span>
        </div>
      )}
      <Select required={required} disabled={disabled} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{search.trim() ? `${placeholder} (${options.length} found)` : placeholder}</option>
        {options.map((p) => <option key={p.id} value={p.id}>{p.name} - {p.patientId} - {p.primaryPhone}</option>)}
      </Select>
    </>
  );
}
