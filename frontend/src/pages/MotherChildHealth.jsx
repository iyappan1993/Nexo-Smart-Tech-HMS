import Select from '../components/Select.jsx';
import DatePicker from '../components/DatePicker.jsx';
import { useEffect, useState } from 'react';
import api from '../api/axios';
import { useToast } from '../context/ToastContext';
import { formatDate } from '../utils/date';
import Pagination from '../components/Pagination';
import { paginate, usePageSize } from '../utils/pagination';
import Breadcrumb from '../components/Breadcrumb';

const emptyForm = { motherId: '', lmpDate: '', expectedDeliveryDate: '' };
const emptyVisit = { visitDate: '', weight: '', bp: '', notes: '' };
const emptyDelivery = { deliveryDate: '', deliveryOutcome: 'Normal', babyGender: '', babyWeight: '' };

export default function MotherChildHealth() {
  const toast = useToast();
  const [records, setRecords] = useState([]);
  const [page, setPage] = useState(1);
  usePageSize(); // re-render when the shared page size changes
  const [patients, setPatients] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [error, setError] = useState('');
  const [visitDrafts, setVisitDrafts] = useState({});
  const [deliveryDrafts, setDeliveryDrafts] = useState({});
  const [openDelivery, setOpenDelivery] = useState(null);

  const load = () => api.get('/mch').then((res) => setRecords(res.data));

  useEffect(() => {
    load();
    api.get('/patients').then((res) => setPatients(res.data));
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await api.post('/mch', form);
      setForm(emptyForm);
      setShowForm(false);
      load();
      toast('Pregnancy record created successfully');
    } catch (err) {
      const message = err.response?.data?.message || 'Failed to create record';
      setError(message);
      toast(message, 'error');
    }
  };

  const addVisit = async (id) => {
    const draft = visitDrafts[id] || emptyVisit;
    if (!draft.visitDate) return;
    try {
      await api.post(`/mch/${id}/visits`, { ...draft, weight: draft.weight ? Number(draft.weight) : undefined });
      setVisitDrafts({ ...visitDrafts, [id]: emptyVisit });
      load();
      toast('ANC visit added successfully');
    } catch (err) {
      toast(err.response?.data?.message || 'Failed to add ANC visit', 'error');
    }
  };

  const recordDelivery = async (id) => {
    const draft = deliveryDrafts[id] || emptyDelivery;
    if (!draft.deliveryDate) return;
    try {
      await api.put(`/mch/${id}`, {
        status: 'Delivered',
        deliveryDate: draft.deliveryDate,
        deliveryOutcome: draft.deliveryOutcome,
        babyGender: draft.babyGender,
        babyWeight: draft.babyWeight ? Number(draft.babyWeight) : undefined
      });
      setOpenDelivery(null);
      load();
      toast('Delivery recorded successfully');
    } catch (err) {
      toast(err.response?.data?.message || 'Failed to record delivery', 'error');
    }
  };

  const paged = paginate(records, page);

  return (
    <div className="page">
      <Breadcrumb items={[{ label: 'Mother & Child' }]} />
      <div className="page-header">
        <div>
          <h2 className="page-title">Maternal & Child Health</h2>
          <p className="page-subtitle">Antenatal visits and delivery outcomes</p>
        </div>
        <button className="btn btn-primary" onClick={() => setShowForm((s) => !s)}>
          {showForm ? 'Close' : '+ New Pregnancy Record'}
        </button>
      </div>

      {showForm && (
        <form className="card-form" onSubmit={handleSubmit}>
          {error && <div className="alert-error">{error}</div>}
          <div className="form-grid">
            <div>
              <label>Mother</label>
              <Select required value={form.motherId} onChange={(e) => setForm({ ...form, motherId: e.target.value })}>
                <option value="">Select patient</option>
                {patients.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.patientId})</option>)}
              </Select>
            </div>
            <div>
              <label>Last Menstrual Period (LMP)</label>
              <DatePicker required value={form.lmpDate} onChange={(e) => setForm({ ...form, lmpDate: e.target.value })} />
            </div>
            <div>
              <label>Expected Delivery Date</label>
              <DatePicker required value={form.expectedDeliveryDate} onChange={(e) => setForm({ ...form, expectedDeliveryDate: e.target.value })} />
            </div>
          </div>
          <button className="btn btn-primary" type="submit">Create Record</button>
        </form>
      )}

      {!showForm && paged.items.map((r) => (
        <div key={r.id} className="card-form" style={{ marginBottom: 16 }}>
          <div className="page-header" style={{ marginBottom: 8 }}>
            <div>
              <strong>{r.motherName}</strong>
              <span className={r.status === 'Delivered' ? 'badge badge-green' : 'badge badge-yellow'} style={{ marginLeft: 8 }}>{r.status}</span>
            </div>
            <div>LMP: {formatDate(r.lmpDate)} &nbsp;|&nbsp; EDD: {formatDate(r.expectedDeliveryDate)}</div>
          </div>

          <table className="table">
            <thead><tr><th>Visit Date</th><th>Weight (kg)</th><th>BP</th><th>Notes</th></tr></thead>
            <tbody>
              {r.ancVisits.map((v, i) => (
                <tr key={i}>
                  <td>{formatDate(v.visitDate)}</td><td>{v.weight ?? '-'}</td><td>{v.bp || '-'}</td><td>{v.notes || '-'}</td>
                </tr>
              ))}
              {r.ancVisits.length === 0 && <tr><td colSpan="4" className="empty-row">No ANC visits logged</td></tr>}
            </tbody>
          </table>

          {r.status === 'Pregnant' && (
            <>
              <div className="form-grid" style={{ marginTop: 10 }}>
                <DatePicker placeholder="Visit date"
                  value={visitDrafts[r.id]?.visitDate || ''}
                  onChange={(e) => setVisitDrafts({ ...visitDrafts, [r.id]: { ...visitDrafts[r.id], visitDate: e.target.value } })} />
                <input type="number" placeholder="Weight (kg)"
                  value={visitDrafts[r.id]?.weight || ''}
                  onChange={(e) => setVisitDrafts({ ...visitDrafts, [r.id]: { ...visitDrafts[r.id], weight: e.target.value } })} />
                <input placeholder="BP e.g. 120/80"
                  value={visitDrafts[r.id]?.bp || ''}
                  onChange={(e) => setVisitDrafts({ ...visitDrafts, [r.id]: { ...visitDrafts[r.id], bp: e.target.value } })} />
                <input placeholder="Notes"
                  value={visitDrafts[r.id]?.notes || ''}
                  onChange={(e) => setVisitDrafts({ ...visitDrafts, [r.id]: { ...visitDrafts[r.id], notes: e.target.value } })} />
              </div>
              <div style={{ marginTop: 8 }}>
                <button className="btn btn-sm btn-outline" onClick={() => addVisit(r.id)}>Add ANC Visit</button>
                <button className="btn btn-sm btn-primary" style={{ marginLeft: 8 }} onClick={() => setOpenDelivery(openDelivery === r.id ? null : r.id)}>
                  {openDelivery === r.id ? 'Close' : 'Record Delivery'}
                </button>
              </div>

              {openDelivery === r.id && (
                <div className="form-grid" style={{ marginTop: 10 }}>
                  <DatePicker placeholder="Delivery date"
                    value={deliveryDrafts[r.id]?.deliveryDate || ''}
                    onChange={(e) => setDeliveryDrafts({ ...deliveryDrafts, [r.id]: { ...deliveryDrafts[r.id], deliveryDate: e.target.value } })} />
                  <Select
                    value={deliveryDrafts[r.id]?.deliveryOutcome || 'Normal'}
                    onChange={(e) => setDeliveryDrafts({ ...deliveryDrafts, [r.id]: { ...deliveryDrafts[r.id], deliveryOutcome: e.target.value } })}>
                    <option value="Normal">Normal</option>
                    <option value="Cesarean">Cesarean</option>
                    <option value="Miscarriage">Miscarriage</option>
                  </Select>
                  <input placeholder="Baby gender"
                    value={deliveryDrafts[r.id]?.babyGender || ''}
                    onChange={(e) => setDeliveryDrafts({ ...deliveryDrafts, [r.id]: { ...deliveryDrafts[r.id], babyGender: e.target.value } })} />
                  <input type="number" placeholder="Baby weight (kg)"
                    value={deliveryDrafts[r.id]?.babyWeight || ''}
                    onChange={(e) => setDeliveryDrafts({ ...deliveryDrafts, [r.id]: { ...deliveryDrafts[r.id], babyWeight: e.target.value } })} />
                  <button className="btn btn-sm btn-primary" onClick={() => recordDelivery(r.id)}>Save Delivery</button>
                </div>
              )}
            </>
          )}

          {r.status === 'Delivered' && (
            <div style={{ marginTop: 8 }}>
              Delivered on {formatDate(r.deliveryDate)} — {r.deliveryOutcome} {r.babyGender && `(${r.babyGender}, ${r.babyWeight ?? '-'} kg)`}
            </div>
          )}
        </div>
      ))}
      {!showForm && <Pagination page={paged.page} pages={paged.pages} total={paged.total} onPageChange={setPage} />}
      {records.length === 0 && !showForm && <div className="empty-row">No MCH records found</div>}
    </div>
  );
}
