import Select from '../components/Select.jsx';
import SearchIcon from '../components/SearchIcon.jsx';
import { useEffect, useMemo, useState } from 'react';
import api from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useConfirm } from '../context/ConfirmContext';
import { formatDateTime } from '../utils/date';
import Pagination from '../components/Pagination';
import { getPageSize } from '../utils/pagination';
import { EditButton, DeleteButton } from '../components/ActionIcons';
import Breadcrumb from '../components/Breadcrumb';

const BED_PAGE_SIZE = 12; // bed cards sit in a grid, so a page holds a full set of rows

const WARDS = ['General Ward', 'Semi-Private', 'Private Room', 'ICU', 'Emergency', 'Maternity', 'Pediatric'];
const emptyBed = { bedNumber: '', ward: 'General Ward', floor: '', dailyCharge: '' };
const emptyAdmit = { patientId: '', doctorId: '', reason: '' };

const STATUS_STYLE = {
  Available: { badge: 'badge badge-green', color: '#16a34a' },
  Occupied: { badge: 'badge badge-red', color: '#dc2626' },
  Maintenance: { badge: 'badge badge-yellow', color: '#ca8a04' }
};

function Modal({ title, onClose, children }) {
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-card bed-modal" onClick={(e) => e.stopPropagation()}>
        <h3 style={{ margin: '0 0 14px', color: '#0f4c81' }}>{title}</h3>
        {children}
      </div>
    </div>
  );
}

export default function Beds() {
  const { user } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const isAdmin = user?.role === 'admin';
  const canManage = ['admin', 'receptionist', 'nurse'].includes(user?.role);

  const [tab, setTab] = useState('beds');
  const [beds, setBeds] = useState([]);
  const [summary, setSummary] = useState({ total: 0, available: 0, occupied: 0, maintenance: 0 });
  const [admissions, setAdmissions] = useState([]);
  const [admPage, setAdmPage] = useState(1);
  const [admPages, setAdmPages] = useState(1);
  const [admTotal, setAdmTotal] = useState(0);
  const [admSearch, setAdmSearch] = useState('');
  const [admStatus, setAdmStatus] = useState('');
  const [bedPage, setBedPage] = useState(1);
  const [patients, setPatients] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [wardFilter, setWardFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  // modal state: { type: 'bed' | 'admit' | 'discharge' | 'transfer', bed }
  const [modal, setModal] = useState(null);
  const [bedForm, setBedForm] = useState(emptyBed);
  const [admitForm, setAdmitForm] = useState(emptyAdmit);
  const [patientSearch, setPatientSearch] = useState('');
  const [toBedId, setToBedId] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const loadBeds = () =>
    api.get('/beds').then((res) => {
      setBeds(res.data.beds);
      setSummary(res.data.summary);
    });
  const loadAdmissions = (page = admPage, search = admSearch, status = admStatus) =>
    api.get('/beds/admissions', {
      params: { page, limit: getPageSize(), ...(search ? { search } : {}), ...(status ? { status } : {}) }
    }).then((res) => {
      setAdmissions(res.data.data);
      setAdmPage(res.data.page);
      setAdmPages(res.data.pages);
      setAdmTotal(res.data.total);
    });

  useEffect(() => {
    loadBeds();
    loadAdmissions();
    api.get('/patients').then((res) => setPatients(res.data));
    api.get('/doctors').then((res) => setDoctors(res.data));
  }, []);

  const refresh = () => Promise.all([loadBeds(), loadAdmissions()]);

  const closeModal = () => {
    setModal(null);
    setError('');
    setSaving(false);
  };

  const openAddBed = () => {
    setBedForm(emptyBed);
    setModal({ type: 'bed', bed: null });
  };
  const openEditBed = (bed) => {
    setBedForm({ bedNumber: bed.bedNumber, ward: bed.ward, floor: bed.floor || '', dailyCharge: bed.dailyCharge ?? '' });
    setModal({ type: 'bed', bed });
  };
  const openAdmit = (bed) => {
    setAdmitForm(emptyAdmit);
    setPatientSearch('');
    setModal({ type: 'admit', bed });
  };
  const openDischarge = (bed) => {
    setNotes('');
    setModal({ type: 'discharge', bed });
  };
  const openTransfer = (bed) => {
    setToBedId('');
    setNotes('');
    setModal({ type: 'transfer', bed });
  };

  // Runs a save action, shows the server's message on failure and refreshes on success.
  const submit = async (action, successMessage) => {
    setSaving(true);
    setError('');
    try {
      await action();
      toast(successMessage);
      closeModal();
      refresh();
    } catch (err) {
      const message = err.response?.data?.message || 'Something went wrong';
      setError(message);
      toast(message, 'error');
      setSaving(false);
    }
  };

  const saveBed = (e) => {
    e.preventDefault();
    const payload = { ...bedForm, dailyCharge: bedForm.dailyCharge === '' ? 0 : Number(bedForm.dailyCharge) };
    submit(
      () => (modal.bed ? api.put(`/beds/${modal.bed.id}`, payload) : api.post('/beds', payload)),
      modal.bed ? 'Bed updated successfully' : 'Bed added successfully'
    );
  };

  const admit = (e) => {
    e.preventDefault();
    submit(() => api.post(`/beds/${modal.bed.id}/admit`, admitForm), 'Patient admitted successfully');
  };

  const discharge = (e) => {
    e.preventDefault();
    submit(() => api.post(`/beds/${modal.bed.id}/discharge`, { notes }), 'Patient discharged');
  };

  const transfer = (e) => {
    e.preventDefault();
    submit(() => api.post(`/beds/${modal.bed.id}/transfer`, { toBedId, notes }), 'Patient transferred');
  };

  const setMaintenance = async (bed, status) => {
    try {
      await api.put(`/beds/${bed.id}`, { status });
      toast(status === 'Maintenance' ? `Bed ${bed.bedNumber} marked for maintenance` : `Bed ${bed.bedNumber} is available again`);
      refresh();
    } catch (err) {
      toast(err.response?.data?.message || 'Failed to update bed', 'error');
    }
  };

  const removeBed = async (bed) => {
    if (!(await confirm({ title: 'Remove Bed', message: `Bed ${bed.bedNumber} will be removed. Past admission history is kept.`, confirmText: 'Remove' }))) return;
    try {
      await api.delete(`/beds/${bed.id}`);
      toast('Bed removed');
      refresh();
    } catch (err) {
      toast(err.response?.data?.message || 'Failed to remove bed', 'error');
    }
  };

  const visibleBeds = useMemo(
    () => beds.filter((b) => (!wardFilter || b.ward === wardFilter) && (!statusFilter || b.status === statusFilter)),
    [beds, wardFilter, statusFilter]
  );
  // Ward totals come from all beds, not just the current page.
  const wardStats = useMemo(() => {
    const stats = {};
    beds.forEach((b) => {
      stats[b.ward] = stats[b.ward] || { total: 0, available: 0 };
      stats[b.ward].total += 1;
      if (b.status === 'Available') stats[b.ward].available += 1;
    });
    return stats;
  }, [beds]);
  const bedPages = Math.max(1, Math.ceil(visibleBeds.length / BED_PAGE_SIZE));
  const currentBedPage = Math.min(bedPage, bedPages);
  const pagedBeds = useMemo(
    () => visibleBeds.slice((currentBedPage - 1) * BED_PAGE_SIZE, currentBedPage * BED_PAGE_SIZE),
    [visibleBeds, currentBedPage]
  );
  const grouped = useMemo(() => {
    const map = new Map();
    pagedBeds.forEach((b) => map.set(b.ward, [...(map.get(b.ward) || []), b]));
    return [...map.entries()];
  }, [pagedBeds]);

  // Patients already in a bed can't be admitted again, so leave them out of the picker.
  const admittedPatientIds = useMemo(() => new Set(beds.filter((b) => b.admission).map((b) => b.admission.patientId)), [beds]);
  const patientOptions = useMemo(() => {
    const q = patientSearch.trim().toLowerCase();
    return patients.filter(
      (p) =>
        !admittedPatientIds.has(p.id) &&
        (!q || p.name?.toLowerCase().includes(q) || p.patientId?.toLowerCase().includes(q) || p.primaryPhone?.includes(q))
    );
  }, [patients, patientSearch, admittedPatientIds]);

  const cards = [
    { label: 'Total Beds', value: summary.total, color: '#2a78d6', icon: '\u{1F6CF}\u{FE0F}' },
    { label: 'Available', value: summary.available, color: '#16a34a', icon: '\u{2705}' },
    { label: 'Occupied', value: summary.occupied, color: '#dc2626', icon: '\u{1F9D1}\u{200D}\u{2695}\u{FE0F}' },
    { label: 'Maintenance', value: summary.maintenance, color: '#ca8a04', icon: '\u{1F527}' }
  ];

  return (
    <div className="page">
      <Breadcrumb items={[{ label: 'Bed Management' }]} />
      <div className="page-header">
        <div>
          <h2 className="page-title">Bed Management</h2>
          <p className="page-subtitle">Track bed availability, admissions, transfers and discharges</p>
        </div>
        {isAdmin && <button className="btn btn-primary" onClick={openAddBed}>+ Add Bed</button>}
      </div>

      <div className="dash-stat-grid">
        {cards.map((c) => (
          <div className="dash-stat-card" key={c.label}>
            <div className="dash-stat-icon" style={{ background: `${c.color}1f`, color: c.color }}>{c.icon}</div>
            <div>
              <div className="dash-stat-value">{c.value}</div>
              <div className="dash-stat-label">{c.label}</div>
            </div>
          </div>
        ))}
      </div>

      <div className="mgmt-card">
        <div className="mgmt-tabs">
          <button type="button" className={tab === 'beds' ? 'mgmt-tab active' : 'mgmt-tab'} onClick={() => setTab('beds')}>Beds</button>
          <button type="button" className={tab === 'history' ? 'mgmt-tab active' : 'mgmt-tab'} onClick={() => setTab('history')}>Admissions</button>
        </div>

        {tab === 'beds' && (
          <>
            <div className="bed-filters">
              <Select value={wardFilter} onChange={(e) => { setWardFilter(e.target.value); setBedPage(1); }}>
                <option value="">All wards</option>
                {WARDS.map((w) => <option key={w}>{w}</option>)}
              </Select>
              <Select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setBedPage(1); }}>
                <option value="">All statuses</option>
                <option>Available</option>
                <option>Occupied</option>
                <option>Maintenance</option>
              </Select>
            </div>

            {grouped.length === 0 && (
              <div className="notes-empty" style={{ marginTop: 16 }}>
                <div className="notes-empty-icon">{'\u{1F6CF}\u{FE0F}'}</div>
                <p>{beds.length === 0 ? 'No beds added yet.' : 'No beds match the selected filters.'}</p>
                {isAdmin && beds.length === 0 && <button className="btn btn-primary" onClick={openAddBed}>+ Add Bed</button>}
              </div>
            )}

            {grouped.map(([ward, list]) => (
              <div key={ward} className="bed-ward">
                <h4 className="bed-ward-title">
                  {ward} <span>{wardStats[ward].available}/{wardStats[ward].total} available</span>
                </h4>
                <div className="bed-grid">
                  {list.map((bed) => (
                    <div className="bed-card" key={bed.id} style={{ borderTopColor: STATUS_STYLE[bed.status].color }}>
                      <div className="bed-card-head">
                        <strong>Bed {bed.bedNumber}</strong>
                        <span className={STATUS_STYLE[bed.status].badge}>{bed.status}</span>
                      </div>
                      <div className="bed-card-meta">
                        {bed.floor ? `Floor ${bed.floor}` : 'Floor -'} · {'₹'}{bed.dailyCharge || 0}/day
                      </div>

                      {bed.admission && (
                        <div className="bed-patient">
                          <div className="bed-patient-name">{bed.admission.patientName}</div>
                          <div>{bed.admission.patientCode} · {bed.admission.patientMobile}</div>
                          {bed.admission.doctorName && <div>{bed.admission.doctorName}</div>}
                          {bed.admission.reason && <div>{bed.admission.reason}</div>}
                          <div className="bed-since">Since {formatDateTime(bed.admission.admittedAt)}</div>
                        </div>
                      )}

                      <div className="bed-actions">
                        {canManage && bed.status === 'Available' && <button className="btn btn-primary btn-sm" onClick={() => openAdmit(bed)}>Admit</button>}
                        {canManage && bed.status === 'Occupied' && (
                          <>
                            <button className="btn btn-outline btn-sm" onClick={() => openTransfer(bed)}>Transfer</button>
                            <button className="btn btn-danger-outline btn-sm" onClick={() => openDischarge(bed)}>Discharge</button>
                          </>
                        )}
                        {isAdmin && bed.status !== 'Occupied' && (
                          <>
                            <EditButton onClick={() => openEditBed(bed)} />
                            <button className="btn btn-outline btn-sm" onClick={() => setMaintenance(bed, bed.status === 'Maintenance' ? 'Available' : 'Maintenance')}>
                              {bed.status === 'Maintenance' ? 'Mark Available' : 'Maintenance'}
                            </button>
                            <DeleteButton title="Remove" onClick={() => removeBed(bed)} />
                          </>
                        )}
                        {isAdmin && bed.status === 'Occupied' && (
                          <EditButton onClick={() => openEditBed(bed)} />
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
            <Pagination page={currentBedPage} pages={bedPages} total={visibleBeds.length} onPageChange={setBedPage} pageSize={BED_PAGE_SIZE} showSizes={false} />
          </>
        )}

        {tab === 'history' && (
          <>
          <div className="bed-filters">
            <div style={{ position: 'relative', flex: '0 1 320px' }}>
              <input
                value={admSearch}
                onChange={(e) => { setAdmSearch(e.target.value); loadAdmissions(1, e.target.value, admStatus); }}
                placeholder="Search by patient, mobile, ID or bed..."
                style={{ width: '100%', boxSizing: 'border-box', padding: '9px 34px 9px 12px', border: '1px solid #d1d5db', borderRadius: 8, fontSize: 13 }}
              />
              <span style={{ position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)', color: '#9ca3af', fontSize: 14, pointerEvents: 'none' }}><SearchIcon /></span>
            </div>
            <Select value={admStatus} onChange={(e) => { setAdmStatus(e.target.value); loadAdmissions(1, admSearch, e.target.value); }}>
              <option value="">All statuses</option>
              <option>Admitted</option>
              <option>Discharged</option>
              <option>Transferred</option>
            </Select>
          </div>
          <table className="table mgmt-table">
            <thead>
              <tr><th>Patient</th><th>Patient ID</th><th>Bed</th><th>Ward</th><th>Doctor</th><th>Admitted</th><th>Left</th><th>Status</th><th>Notes</th></tr>
            </thead>
            <tbody>
              {admissions.map((a) => (
                <tr key={a.id}>
                  <td>{a.patientName}</td>
                  <td>{a.patientCode}</td>
                  <td>{a.bedNumber}</td>
                  <td>{a.ward}</td>
                  <td>{a.doctorName || '-'}</td>
                  <td>{formatDateTime(a.admittedAt)}</td>
                  <td>{a.endedAt ? formatDateTime(a.endedAt) : '-'}</td>
                  <td>
                    <span className={'badge ' + (a.status === 'Admitted' ? 'badge-blue' : a.status === 'Discharged' ? 'badge-green' : 'badge-yellow')}>{a.status}</span>
                  </td>
                  <td>{a.notes || '-'}</td>
                </tr>
              ))}
              {admissions.length === 0 && <tr><td colSpan="9" className="empty-row">No admissions found</td></tr>}
            </tbody>
          </table>
          <Pagination page={admPage} pages={admPages} total={admTotal} onPageChange={(p) => loadAdmissions(p)} />
          </>
        )}
      </div>

      {modal?.type === 'bed' && (
        <Modal title={modal.bed ? `Edit Bed ${modal.bed.bedNumber}` : 'Add Bed'} onClose={closeModal}>
          <form onSubmit={saveBed} className="bed-form">
            {error && <div className="alert-error">{error}</div>}
            <label>Bed Number</label>
            <input required maxLength={20} value={bedForm.bedNumber} onChange={(e) => setBedForm({ ...bedForm, bedNumber: e.target.value })} placeholder="e.g. A-101" />
            <label>Ward</label>
            <Select value={bedForm.ward} onChange={(e) => setBedForm({ ...bedForm, ward: e.target.value })}>
              {WARDS.map((w) => <option key={w}>{w}</option>)}
            </Select>
            <label>Floor</label>
            <input maxLength={20} value={bedForm.floor} onChange={(e) => setBedForm({ ...bedForm, floor: e.target.value })} placeholder="e.g. 1" />
            <label>Daily Charge ({'₹'})</label>
            <input type="number" min="0" value={bedForm.dailyCharge} onChange={(e) => setBedForm({ ...bedForm, dailyCharge: e.target.value })} />
            <div className="bed-form-actions">
              <button className="btn btn-primary" type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save'}</button>
              <button className="btn btn-outline" type="button" onClick={closeModal}>Cancel</button>
            </div>
          </form>
        </Modal>
      )}

      {modal?.type === 'admit' && (
        <Modal title={`Admit Patient - Bed ${modal.bed.bedNumber}`} onClose={closeModal}>
          <form onSubmit={admit} className="bed-form">
            {error && <div className="alert-error">{error}</div>}
            <label>Patient</label>
            <input value={patientSearch} onChange={(e) => setPatientSearch(e.target.value)} placeholder="Search by name, mobile or patient ID..." />
            <Select required value={admitForm.patientId} onChange={(e) => setAdmitForm({ ...admitForm, patientId: e.target.value })}>
              <option value="">{patientSearch.trim() ? `Select patient (${patientOptions.length} found)` : 'Select patient'}</option>
              {patientOptions.map((p) => <option key={p.id} value={p.id}>{p.name} - {p.patientId} - {p.primaryPhone}</option>)}
            </Select>
            <label>Doctor</label>
            <Select value={admitForm.doctorId} onChange={(e) => setAdmitForm({ ...admitForm, doctorId: e.target.value })}>
              <option value="">Select doctor (optional)</option>
              {doctors.map((d) => <option key={d.id} value={d.id}>{d.name} - {d.department}</option>)}
            </Select>
            <label>Reason for admission</label>
            <input maxLength={300} value={admitForm.reason} onChange={(e) => setAdmitForm({ ...admitForm, reason: e.target.value })} />
            <div className="bed-form-actions">
              <button className="btn btn-primary" type="submit" disabled={saving}>{saving ? 'Admitting...' : 'Admit'}</button>
              <button className="btn btn-outline" type="button" onClick={closeModal}>Cancel</button>
            </div>
          </form>
        </Modal>
      )}

      {modal?.type === 'discharge' && (
        <Modal title={`Discharge - Bed ${modal.bed.bedNumber}`} onClose={closeModal}>
          <form onSubmit={discharge} className="bed-form">
            {error && <div className="alert-error">{error}</div>}
            <p style={{ margin: 0, fontSize: 14 }}>Discharge <strong>{modal.bed.admission?.patientName}</strong> and free this bed?</p>
            <label>Discharge notes</label>
            <input maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional" />
            <div className="bed-form-actions">
              <button className="btn btn-danger-outline" type="submit" disabled={saving}>{saving ? 'Discharging...' : 'Discharge'}</button>
              <button className="btn btn-outline" type="button" onClick={closeModal}>Cancel</button>
            </div>
          </form>
        </Modal>
      )}

      {modal?.type === 'transfer' && (
        <Modal title={`Transfer - Bed ${modal.bed.bedNumber}`} onClose={closeModal}>
          <form onSubmit={transfer} className="bed-form">
            {error && <div className="alert-error">{error}</div>}
            <p style={{ margin: 0, fontSize: 14 }}>Move <strong>{modal.bed.admission?.patientName}</strong> to another bed.</p>
            <label>Move to</label>
            <Select required value={toBedId} onChange={(e) => setToBedId(e.target.value)}>
              <option value="">Select an available bed</option>
              {beds.filter((b) => b.status === 'Available').map((b) => <option key={b.id} value={b.id}>Bed {b.bedNumber} - {b.ward}</option>)}
            </Select>
            <label>Notes</label>
            <input maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional" />
            <div className="bed-form-actions">
              <button className="btn btn-primary" type="submit" disabled={saving}>{saving ? 'Moving...' : 'Transfer'}</button>
              <button className="btn btn-outline" type="button" onClick={closeModal}>Cancel</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
