import Select from '../components/Select.jsx';
import DatePicker from '../components/DatePicker.jsx';
import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import api from '../api/axios';
import { useToast } from '../context/ToastContext';
import { useAuth } from '../context/AuthContext';
import BackButton from '../components/BackButton';
import DetailPanel from '../components/DetailPanel';
import AvatarUpload from '../components/AvatarUpload';
import LanguagesSelect from '../components/LanguagesSelect';
import LoginCredentialsFields from '../components/LoginCredentialsFields';
import useMasterData from '../hooks/useMasterData';
import { validateStaffForm, validateLoginCredentials } from '../utils/validators';
import { formatDate } from '../utils/date';
import Breadcrumb from '../components/Breadcrumb';

const departments = ['General Medicine', 'Cardiology', 'Orthopedics', 'Pediatrics', 'Gynecology', 'ENT', 'Dermatology'];
const maritalStatuses = ['Single', 'Married', 'Divorced', 'Widowed'];
const emptyForm = {
  username: '', password: '',
  name: '', lastName: '', department: 'General Medicine', qualification: '', phone: '', email: '', fee: '', avatar: '',
  gender: '', maritalStatus: '', languagesSpoken: '', dob: '', aadhar: '', pan: '', experienceYears: '',
  registrationNumber: '', stateRegistrationNumber: '', dateOfQualification: '',
  address: { doorNo: '', street: '', city: '', state: '', country: '', zipcode: '' },
  bankDetails: { accountHolderName: '', accountNumber: '', ifsc: '', bankName: '', branch: '' }
};

export default function DoctorDetail() {
  const isAdmin = useAuth().user?.role === 'admin';
  const { id } = useParams();
  const toast = useToast();
  const [doctor, setDoctor] = useState(null);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const states = useMasterData('states');
  const countries = useMasterData('countries');

  const load = () => api.get(`/doctors/${id}`).then((res) => setDoctor(res.data));

  useEffect(() => {
    load();
  }, [id]);

  const startEdit = () => {
    setForm({
      username: doctor.username || '',
      password: doctor.password || "",
      name: doctor.name,
      lastName: doctor.lastName || '',
      department: doctor.department,
      qualification: doctor.qualification || '',
      phone: doctor.phone || '',
      email: doctor.email || '',
      fee: doctor.fee || '',
      avatar: doctor.avatar || '',
      gender: doctor.gender || '',
      maritalStatus: doctor.maritalStatus || '',
      languagesSpoken: doctor.languagesSpoken || '',
      dob: doctor.dob ? doctor.dob.slice(0, 10) : '',
      aadhar: doctor.aadhar || '',
      pan: doctor.pan || '',
      experienceYears: doctor.experienceYears ?? '',
      registrationNumber: doctor.registrationNumber || '',
      stateRegistrationNumber: doctor.stateRegistrationNumber || '',
      dateOfQualification: doctor.dateOfQualification ? doctor.dateOfQualification.slice(0, 10) : '',
      address: { doorNo: '', street: '', city: '', state: '', country: '', zipcode: '', ...(doctor.address || {}) },
      bankDetails: { accountHolderName: '', accountNumber: '', ifsc: '', bankName: '', branch: '', ...(doctor.bankDetails || {}) }
    });
    setError('');
    setEditing(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const validationError = validateStaffForm(form) || validateLoginCredentials(form, { isCreate: !doctor.username });
    if (validationError) {
      setError(validationError);
      toast(validationError, 'error');
      return;
    }
    setError('');
    setSaving(true);
    try {
      await api.put(`/doctors/${id}`, { ...form, fee: Number(form.fee || 0) });
      setEditing(false);
      load();
      toast('Doctor updated successfully');
    } catch (err) {
      const message = err.response?.data?.message || 'Failed to update doctor';
      setError(message);
      toast(message, 'error');
    } finally {
      setSaving(false);
    }
  };

  if (!doctor) return <div className="page">Loading...</div>;

  const bank = doctor.bankDetails || {};
  const address = doctor.address || {};

  return (
    <div className="page">
      <Breadcrumb items={[{ label: 'Facility Users' }, { label: 'Doctors', to: '/doctors' }, { label: 'Member Summary' }]} />
      <BackButton />
      <h2 className="detail-page-title">Member Summary</h2>

      {!editing ? (
        <>
          <div className="detail-identity">
            <div className="doctor-avatar" style={{ width: 64, height: 64, fontSize: 22, overflow: 'hidden', margin: 0 }}>
              {doctor.avatar
                ? <img src={doctor.avatar} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                : doctor.name.split(' ').map((w) => w[0]).filter(Boolean).slice(0, 2).join('').toUpperCase()}
            </div>
            <div>
              <div className="detail-identity-name">{doctor.name}</div>
              <div className="doctor-dept">{doctor.department}</div>
            </div>
          </div>

          <DetailPanel
            title="Personal Details"
            onEdit={isAdmin ? startEdit : undefined}
            fields={[
              { label: 'First Name', value: doctor.name },
              { label: 'Last Name', value: doctor.lastName },
              { label: 'Email ID', value: doctor.email },
              { label: 'Username', value: doctor.username },
              { label: 'Mobile Number', value: doctor.phone },
              { label: 'Gender', value: doctor.gender },
              { label: 'Date of Birth', value: doctor.dob ? formatDate(doctor.dob) : '' },
              { label: 'Marital Status', value: doctor.maritalStatus },
              { label: 'Languages Spoken', value: doctor.languagesSpoken }
            ]}
          />

          <DetailPanel
            title="Professional Details"
            fields={[
              { label: 'Registration Number', value: doctor.registrationNumber },
              { label: 'State Registration Number', value: doctor.stateRegistrationNumber },
              { label: 'Qualification', value: doctor.qualification },
              { label: 'Date of Qualification', value: doctor.dateOfQualification ? formatDate(doctor.dateOfQualification) : '' },
              { label: 'Number of Years of Practice', value: doctor.experienceYears != null ? `${doctor.experienceYears} yrs` : '' },
              { label: 'Field of Specialisation', value: doctor.department },
              { label: 'Consultation Fee', value: doctor.fee ? `₹${doctor.fee}` : '' }
            ]}
          />

          <DetailPanel
            title="Address Details"
            fields={[
              { label: 'Door No', value: address.doorNo },
              { label: 'Street', value: address.street },
              { label: 'City', value: address.city },
              { label: 'State', value: address.state },
              { label: 'Country', value: address.country },
              { label: 'Zipcode', value: address.zipcode }
            ]}
          />

          {isAdmin && <DetailPanel
            title="KYC Details"
            fields={[
              { label: 'Aadhar Number', value: doctor.aadhar },
              { label: 'PAN Number', value: doctor.pan },
              { label: 'Bank Account Number', value: bank.accountNumber },
              { label: 'Name of the Bank', value: bank.bankName },
              { label: 'IFSC Code', value: bank.ifsc },
              { label: 'Bank Branch', value: bank.branch }
            ]}
          />}
        </>
      ) : (
        <form className="card-form" style={{ marginTop: 24, maxWidth: 900 }} onSubmit={handleSubmit}>
          {error && <div className="alert-error">{error}</div>}
          <label>Profile Picture</label>
          <AvatarUpload value={form.avatar} onChange={(avatar) => setForm({ ...form, avatar })} name={form.name} />

          <div className="form-section-title">Personal Details</div>
          <div className="form-grid">
            <div>
              <label>First Name</label>
              <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </div>
            <div>
              <label>Last Name</label>
              <input value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} />
            </div>
            <div>
              <label>Email</label>
              <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </div>
            <div>
              <label>Mobile Number</label>
              <input
                required
                inputMode="numeric"
                maxLength={10}
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value.replace(/\D/g, '').slice(0, 10) })}
              />
            </div>
            <div>
              <label>Gender</label>
              <Select value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })}>
                <option value="">Select gender</option>
                <option value="Male">Male</option>
                <option value="Female">Female</option>
                <option value="Other">Other</option>
              </Select>
            </div>
            <div>
              <label>Date of Birth</label>
              <DatePicker max={new Date().toISOString().slice(0, 10)} value={form.dob} onChange={(e) => setForm({ ...form, dob: e.target.value })} />
            </div>
            <div>
              <label>Marital Status</label>
              <Select value={form.maritalStatus} onChange={(e) => setForm({ ...form, maritalStatus: e.target.value })}>
                <option value="">Select marital status</option>
                {maritalStatuses.map((m) => <option key={m}>{m}</option>)}
              </Select>
            </div>
            <div className="span-2">
              <label>Languages Spoken</label>
              <LanguagesSelect value={form.languagesSpoken} onChange={(v) => setForm({ ...form, languagesSpoken: v })} />
            </div>
          </div>

          <div className="form-section-title">Professional Details</div>
          <div className="form-grid">
            <div>
              <label>Registration Number</label>
              <input value={form.registrationNumber} onChange={(e) => setForm({ ...form, registrationNumber: e.target.value })} />
            </div>
            <div>
              <label>State Registration Number</label>
              <input value={form.stateRegistrationNumber} onChange={(e) => setForm({ ...form, stateRegistrationNumber: e.target.value })} />
            </div>
            <div>
              <label>Qualification</label>
              <input value={form.qualification} onChange={(e) => setForm({ ...form, qualification: e.target.value })} />
            </div>
            <div>
              <label>Date of Qualification</label>
              <DatePicker max={new Date().toISOString().slice(0, 10)} value={form.dateOfQualification} onChange={(e) => setForm({ ...form, dateOfQualification: e.target.value })} />
            </div>
            <div>
              <label>Number of Years of Practice</label>
              <input type="number" min="0" max="60" value={form.experienceYears} onChange={(e) => setForm({ ...form, experienceYears: e.target.value })} />
            </div>
            <div>
              <label>Field of Specialisation</label>
              <Select required value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })}>
                {departments.map((d) => <option key={d}>{d}</option>)}
              </Select>
            </div>
            <div>
              <label>Consultation Fee (₹)</label>
              <input type="number" min="0" value={form.fee} onChange={(e) => setForm({ ...form, fee: e.target.value })} />
            </div>
          </div>

          <div className="form-section-title">Address Details</div>
          <div className="form-grid">
            <div>
              <label>Door No</label>
              <input value={form.address.doorNo} onChange={(e) => setForm({ ...form, address: { ...form.address, doorNo: e.target.value } })} />
            </div>
            <div>
              <label>Street</label>
              <input value={form.address.street} onChange={(e) => setForm({ ...form, address: { ...form.address, street: e.target.value } })} />
            </div>
            <div>
              <label>City</label>
              <input value={form.address.city} onChange={(e) => setForm({ ...form, address: { ...form.address, city: e.target.value } })} />
            </div>
            <div>
              <label>State</label>
              <Select value={form.address.state} onChange={(e) => setForm({ ...form, address: { ...form.address, state: e.target.value } })}>
                <option value="">Select state</option>
                {states.map((s) => <option key={s}>{s}</option>)}
              </Select>
            </div>
            <div>
              <label>Country</label>
              <Select value={form.address.country} onChange={(e) => setForm({ ...form, address: { ...form.address, country: e.target.value } })}>
                <option value="">Select country</option>
                {countries.map((c) => <option key={c}>{c}</option>)}
              </Select>
            </div>
            <div>
              <label>Zipcode</label>
              <input value={form.address.zipcode} onChange={(e) => setForm({ ...form, address: { ...form.address, zipcode: e.target.value } })} />
            </div>
          </div>

          <div className="form-section-title">KYC Details</div>
          <div className="form-grid">
            <div>
              <label>Aadhar Number</label>
              <input maxLength={12} value={form.aadhar} onChange={(e) => setForm({ ...form, aadhar: e.target.value.replace(/\D/g, '') })} placeholder="12-digit Aadhar number" />
            </div>
            <div>
              <label>PAN Number</label>
              <input maxLength={10} style={{ textTransform: 'uppercase' }} value={form.pan} onChange={(e) => setForm({ ...form, pan: e.target.value.toUpperCase() })} placeholder="ABCDE1234F" />
            </div>
            <div>
              <label>Bank Account Number</label>
              <input value={form.bankDetails.accountNumber} onChange={(e) => setForm({ ...form, bankDetails: { ...form.bankDetails, accountNumber: e.target.value } })} />
            </div>
            <div>
              <label>Name of the Bank</label>
              <input value={form.bankDetails.bankName} onChange={(e) => setForm({ ...form, bankDetails: { ...form.bankDetails, bankName: e.target.value } })} />
            </div>
            <div>
              <label>IFSC Code</label>
              <input style={{ textTransform: 'uppercase' }} value={form.bankDetails.ifsc} onChange={(e) => setForm({ ...form, bankDetails: { ...form.bankDetails, ifsc: e.target.value.toUpperCase() } })} />
            </div>
            <div>
              <label>Bank Branch</label>
              <input value={form.bankDetails.branch} onChange={(e) => setForm({ ...form, bankDetails: { ...form.bankDetails, branch: e.target.value } })} />
            </div>
          </div>

          <LoginCredentialsFields form={form} setForm={setForm} isEdit={!!doctor.username} />

          <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
            <button className="btn btn-primary" type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save Changes'}</button>
            <button className="btn btn-outline" type="button" onClick={() => setEditing(false)}>Cancel</button>
          </div>
        </form>
      )}
    </div>
  );
}
