import Select from '../components/Select.jsx';
import DatePicker from '../components/DatePicker.jsx';
import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import api from '../api/axios';
import { useToast } from '../context/ToastContext';
import BackButton from '../components/BackButton';
import DetailPanel from '../components/DetailPanel';
import PatientNotes from '../components/PatientNotes';
import PatientHealthVault from '../components/PatientHealthVault';
import PatientVitals from '../components/PatientVitals';
import AllergyBanner from '../components/AllergyBanner';
import RecordLabResults from '../components/RecordLabResults';
import { formatDate } from '../utils/date';
import Breadcrumb from '../components/Breadcrumb';
import { calcBmi } from '../utils/bmi';
import {
  BLOOD_GROUPS,
  validateName,
  validateAge,
  validateDob,
  validateMobile,
  validateSecondaryMobile,
  validateEmail,
  validateHeartRate,
  validateBloodPressure,
  validateHeight,
  validateWeight,
  validateRespRate,
  validateSpo2,
  validateTemperature,
  validateBloodGroup,
  validateRequiredText,
  firstError
} from '../utils/validators';

const emptyForm = { name: '', age: '', dob: '', gender: 'Male', maritalStatus: '', occupation: '', primaryPhone: '', secondaryPhone: '', email: '', heartRate: '', bloodPressure: '', height: '', weight: '', respRate: '', spo2: '', temperature: '', address: '', bloodGroup: '' };
const maritalStatuses = ['Single', 'Married', 'Divorced', 'Widowed'];

function validatePatientForm(form) {
  return firstError(
    validateName(form.name, 'Full name'),
    validateAge(form.age),
    validateDob(form.dob),
    validateMobile(form.primaryPhone, 'Primary phone number'),
    validateSecondaryMobile(form.secondaryPhone, form.primaryPhone),
    validateEmail(form.email),
    validateHeartRate(form.heartRate, true),
    validateBloodPressure(form.bloodPressure, true),
    validateHeight(form.height),
    validateWeight(form.weight),
    validateRespRate(form.respRate),
    validateSpo2(form.spo2),
    validateTemperature(form.temperature),
    validateBloodGroup(form.bloodGroup),
    validateRequiredText(form.address, 'Address')
  );
}

export default function PatientDetail() {
  const { id } = useParams();
  const toast = useToast();
  const [patient, setPatient] = useState(null);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useState('summary');

  const load = () => api.get(`/patients/${id}`).then((res) => setPatient(res.data));

  useEffect(() => {
    load();
  }, [id]);

  const startEdit = () => {
    setForm({
      name: patient.name,
      age: patient.age,
      dob: patient.dob ? patient.dob.slice(0, 10) : '',
      gender: patient.gender,
      maritalStatus: patient.maritalStatus || '',
      occupation: patient.occupation || '',
      primaryPhone: patient.primaryPhone,
      secondaryPhone: patient.secondaryPhone || '',
      email: patient.email || '',
      heartRate: patient.heartRate ?? '',
      bloodPressure: patient.bloodPressure || '',
      height: patient.height ?? '',
      weight: patient.weight ?? '',
      respRate: patient.respRate ?? '',
      spo2: patient.spo2 ?? '',
      temperature: patient.temperature ?? '',
      address: patient.address || '',
      bloodGroup: patient.bloodGroup || ''
    });
    setError('');
    setEditing(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const validationError = validatePatientForm(form);
    if (validationError) {
      setError(validationError);
      toast(validationError, 'error');
      return;
    }
    setError('');
    setSaving(true);
    try {
      await api.put(`/patients/${id}`, {
        ...form,
        age: Number(form.age),
        dob: form.dob || undefined,
        heartRate: form.heartRate ? Number(form.heartRate) : undefined,
        height: form.height ? Number(form.height) : undefined,
        weight: form.weight ? Number(form.weight) : undefined,
        respRate: form.respRate ? Number(form.respRate) : undefined,
        spo2: form.spo2 ? Number(form.spo2) : undefined,
        temperature: form.temperature ? Number(form.temperature) : undefined
      });
      setEditing(false);
      load();
      toast('Patient updated successfully');
    } catch (err) {
      const message = err.response?.data?.message || 'Failed to update patient';
      setError(message);
      toast(message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const bmi = patient ? calcBmi(patient.height, patient.weight) : null;

  if (!patient) return <div className="page">Loading...</div>;

  return (
    <div className="page">
      <Breadcrumb items={[{ label: 'Facility Users' }, { label: 'Patients', to: '/patients' }, { label: 'Patient Summary' }]} />
      <BackButton />
      <h2 className="detail-page-title">Patient Summary</h2>

      <AllergyBanner patientId={id} />

      <div className="detail-tabs">
        <button type="button" className={'detail-tab' + (tab === 'summary' ? ' active' : '')} onClick={() => setTab('summary')}>Summary</button>
        <button type="button" className={'detail-tab' + (tab === 'notes' ? ' active' : '')} onClick={() => setTab('notes')}>Clinical Notes</button>
        <button type="button" className={'detail-tab' + (tab === 'vitals' ? ' active' : '')} onClick={() => setTab('vitals')}>Vitals</button>
        <button type="button" className={'detail-tab' + (tab === 'labs' ? ' active' : '')} onClick={() => setTab('labs')}>Lab Results</button>
        <button type="button" className={'detail-tab' + (tab === 'vault' ? ' active' : '')} onClick={() => setTab('vault')}>Health Vault</button>
      </div>

      {tab === 'notes' && <PatientNotes patientId={id} />}

      {tab === 'vitals' && <PatientVitals patientId={id} />}

      {tab === 'vault' && <PatientHealthVault patientId={id} />}

      {tab === 'labs' && <div className="hms-form" style={{ marginTop: 16 }}><RecordLabResults patientId={id} /></div>}

      {tab === 'summary' && (<>

      {!editing ? (
        <DetailPanel
          title="Personal Info"
          onEdit={startEdit}
          fields={[
            { label: 'Patient ID', value: patient.patientId },
            { label: 'Full Name', value: patient.name },
            { label: 'Age', value: patient.age },
            { label: 'Date of Birth', value: patient.dob ? formatDate(patient.dob) : '' },
            { label: 'Gender', value: patient.gender },
            { label: 'Marital Status', value: patient.maritalStatus },
            { label: 'Occupation', value: patient.occupation },
            { label: 'Primary Phone', value: patient.primaryPhone },
            { label: 'Secondary Phone', value: patient.secondaryPhone },
            { label: 'Email ID', value: patient.email },
            { label: 'Pulse', value: patient.heartRate ? `${patient.heartRate} bpm` : '' },
            { label: 'Blood Pressure', value: patient.bloodPressure },
            { label: 'Height', value: patient.height ? `${patient.height} cm` : '' },
            { label: 'Weight', value: patient.weight ? `${patient.weight} kg` : '' },
            { label: 'BMI', value: bmi ? `${bmi.value} (${bmi.category})` : '' },
            { label: 'Resp. Rate', value: patient.respRate ? `${patient.respRate} /min` : '' },
            { label: 'SpO2', value: patient.spo2 ? `${patient.spo2} %` : '' },
            { label: 'Temp', value: patient.temperature ? `${patient.temperature} °F` : '' },
            { label: 'Blood Group', value: patient.bloodGroup },
            { label: 'Address', value: patient.address },
            { label: 'Registered', value: formatDate(patient.createdAt) }
          ]}
        />
      ) : (
        <form className="card-form" style={{ marginTop: 24, maxWidth: 760 }} onSubmit={handleSubmit}>
          {error && <div className="alert-error">{error}</div>}
          <div className="form-grid">
            <div>
              <label>Full Name</label>
              <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </div>
            <div>
              <label>Age</label>
              <input required type="number" min="0" max="120" value={form.age} onChange={(e) => setForm({ ...form, age: e.target.value })} />
            </div>
            <div>
              <label>Date of Birth</label>
              <DatePicker max={new Date().toISOString().slice(0, 10)} value={form.dob} onChange={(e) => setForm({ ...form, dob: e.target.value })} />
            </div>
            <div>
              <label>Gender</label>
              <Select required value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })}>
                <option>Male</option>
                <option>Female</option>
                <option>Other</option>
              </Select>
            </div>
            <div>
              <label>Marital Status</label>
              <Select value={form.maritalStatus} onChange={(e) => setForm({ ...form, maritalStatus: e.target.value })}>
                <option value="">Select marital status</option>
                {maritalStatuses.map((m) => <option key={m}>{m}</option>)}
              </Select>
            </div>
            <div>
              <label>Occupation</label>
              <input
                value={form.occupation}
                onChange={(e) => setForm({ ...form, occupation: e.target.value })}
                placeholder=""
              />
            </div>
            <div>
              <label>Primary Phone</label>
              <input
                required
                inputMode="numeric"
                maxLength={10}
                value={form.primaryPhone}
                onChange={(e) => setForm({ ...form, primaryPhone: e.target.value.replace(/\D/g, '').slice(0, 10) })}
              />
            </div>
            <div>
              <label>Secondary Phone</label>
              <input
                inputMode="numeric"
                maxLength={10}
                value={form.secondaryPhone}
                onChange={(e) => setForm({ ...form, secondaryPhone: e.target.value.replace(/\D/g, '').slice(0, 10) })}
              />
            </div>
            <div>
              <label>Email</label>
              <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </div>
            <div>
              <label>Pulse (bpm)</label>
              <input required type="number" min="20" max="300" value={form.heartRate} onChange={(e) => setForm({ ...form, heartRate: e.target.value })} />
            </div>
            <div>
              <label>Blood Pressure</label>
              <input required placeholder="e.g. 120/80" value={form.bloodPressure} onChange={(e) => setForm({ ...form, bloodPressure: e.target.value })} />
            </div>
            <div>
              <label>Height (cm)</label>
              <input type="number" min="30" max="300" value={form.height} onChange={(e) => setForm({ ...form, height: e.target.value })} />
            </div>
            <div>
              <label>Weight (kg)</label>
              <input type="number" min="1" max="500" value={form.weight} onChange={(e) => setForm({ ...form, weight: e.target.value })} />
            </div>
            <div>
              <label>Resp. Rate (/min)</label>
              <input type="number" min="4" max="100" value={form.respRate} onChange={(e) => setForm({ ...form, respRate: e.target.value })} />
            </div>
            <div>
              <label>SpO2 (%)</label>
              <input type="number" min="50" max="100" value={form.spo2} onChange={(e) => setForm({ ...form, spo2: e.target.value })} />
            </div>
            <div>
              <label>Temp (°F)</label>
              <input type="number" step="0.1" min="90" max="110" value={form.temperature} onChange={(e) => setForm({ ...form, temperature: e.target.value })} />
            </div>
            <div>
              <label>Blood Group</label>
              <Select value={form.bloodGroup} onChange={(e) => setForm({ ...form, bloodGroup: e.target.value })}>
                <option value="">Select blood group</option>
                {BLOOD_GROUPS.map((bg) => (
                  <option key={bg} value={bg}>{bg}</option>
                ))}
              </Select>
            </div>
            <div className="span-2">
              <label>Address</label>
              <input required value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn btn-primary" type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save Changes'}</button>
            <button className="btn btn-outline" type="button" onClick={() => setEditing(false)}>Cancel</button>
          </div>
        </form>
      )}
      </>)}
    </div>
  );
}
