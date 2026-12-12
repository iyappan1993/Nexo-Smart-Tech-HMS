import Select from '../components/Select.jsx';
import { useEffect, useState } from 'react';
import api from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useConfirm } from '../context/ConfirmContext';
import DatePicker from '../components/DatePicker.jsx';
import Pagination from '../components/Pagination';
import { paginate, usePageSize } from '../utils/pagination';
import Breadcrumb from '../components/Breadcrumb';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const HOUR_HEIGHT = 64;
const emptyForm = { doctorId: '', days: [], startTime: '', endTime: '' };

// Slot times are stored as 24h "HH:mm" and always displayed in 12h "h:mm AM/PM".
const to12h = (t) => {
  if (!t) return '';
  const [h, m] = t.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};
const toMinutes = (t) => {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
};
// Half-hour steps across the day; an end time of 12:00 AM (24:00) is not offered, 11:30 PM is the latest.
const TIME_OPTIONS = Array.from({ length: 48 }, (_, i) => {
  const t = `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`;
  return { value: t, label: to12h(t) };
});
const doctorName = (d) => (d ? `${d.name} ${d.lastName || ''}`.trim() : '-');
const dayRange = (days) => days.map((d) => DAYS[d]).join(', ');
const toDateInput = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const TrashIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M3 6h18" />
    <path d="M8 6V4h8v2" />
    <path d="M19 6l-1 14H6L5 6" />
    <path d="M10 11v6M14 11v6" />
  </svg>
);

export default function Slots() {
  const { user } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const isAdmin = user?.role === 'admin';
  const [slots, setSlots] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [filterDoctor, setFilterDoctor] = useState('');
  const [view, setView] = useState('calendar');
  const [day, setDay] = useState(() => new Date());
  const [page, setPage] = useState(1);
  usePageSize(); // re-render when the shared page size changes
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [error, setError] = useState('');
  const [selectedSlot, setSelectedSlot] = useState(null);

  const load = () => api.get('/slots', { params: filterDoctor ? { doctorId: filterDoctor } : {} })
    .then((res) => { setSlots(res.data.filter((s) => Array.isArray(s.days) && s.days.length)); setPage(1); });

  useEffect(() => { load(); }, [filterDoctor]);
  useEffect(() => {
    if (isAdmin) api.get('/doctors').then((res) => setDoctors(res.data));
  }, [isAdmin]);

  const openForm = () => { setForm(emptyForm); setError(''); setShowForm(true); };

  const toggleDay = (d) => setForm((f) => ({
    ...f,
    days: f.days.includes(d) ? f.days.filter((x) => x !== d) : [...f.days, d]
  }));
  const allDays = form.days.length === 7;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await api.post('/slots', form);
      setShowForm(false);
      load();
      toast('Slot created successfully');
    } catch (err) {
      const message = err.response?.data?.message || 'Failed to create slot';
      setError(message);
      toast(message, 'error');
    }
  };

  const remove = async (id, selectedDay = null) => {
    const slot = slots.find((s) => s.id === id);
    if (!slot) return;

    let confirmMessage = 'This slot will be permanently removed.';
    if (selectedDay !== null && slot.days.length > 1) {
      confirmMessage = `Remove this slot for ${DAYS[selectedDay]} only?`;
    }

    if (!(await confirm({ title: 'Delete Slot', message: confirmMessage, confirmText: 'Delete' }))) return;
    try {
      if (selectedDay !== null && slot.days.length > 1) {
        const updatedDays = slot.days.filter((d) => d !== selectedDay);
        await api.put(`/slots/${id}`, { ...slot, days: updatedDays });
        toast(`Slot removed for ${DAYS[selectedDay]}`);
      } else {
        await api.delete(`/slots/${id}`);
        toast('Slot deleted');
      }
      load();
    } catch (err) {
      toast(err.response?.data?.message || 'Failed to delete slot', 'error');
    }
  };

  const shiftDay = (n) => setDay((d) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; });
  const daySlots = slots.filter((s) => s.days.includes(day.getDay()));
  // Admin sees several doctors at once: give each doctor its own lane so blocks don't overlap.
  const lanes = [...new Set(daySlots.map((s) => s.doctor?.id))];
  const paged = paginate(slots, page);
  const colSpan = isAdmin ? 4 : 3;

  return (
    <div className="page">
      <Breadcrumb items={[{ label: 'Slot Management' }]} />
      <div className="page-header">
        <div>
          <h2 className="page-title">Slot Management</h2>
          <p className="page-subtitle">{isAdmin ? 'View and create slots for all doctors' : 'Create and view your own slots'}</p>
        </div>
      </div>

      <div className="slot-card">
        <div className="slot-toolbar">
          {isAdmin ? (
            <div className="slot-filter">
              <span>Filter By :</span>
              <Select value={filterDoctor} onChange={(e) => setFilterDoctor(e.target.value)}>
                <option value="">All doctors</option>
                {doctors.map((d) => <option key={d.id} value={d.id}>{doctorName(d)}</option>)}
              </Select>
            </div>
          ) : <div />}
          <div className="slot-toolbar-right">
            <div className="slot-view-toggle">
              <button type="button" className={view === 'calendar' ? 'active' : ''} title="Calendar view" onClick={() => setView('calendar')}>{'\u{1F4C5}'}</button>
              <button type="button" className={view === 'list' ? 'active' : ''} title="List view" onClick={() => setView('list')}>{'☰'}</button>
            </div>
            <button className="btn btn-primary" onClick={openForm}>Add slot</button>
          </div>
        </div>

        {view === 'calendar' ? (
          <div className="slot-calendar">
            <div className="slot-cal-nav">
              <button type="button" className="slot-arrow" onClick={() => shiftDay(-1)}>{'‹'}</button>
              <DatePicker
                style={{ width: 170 }}
                required
                value={toDateInput(day)}
                onChange={(e) => { const [y, m, d] = e.target.value.split('-').map(Number); setDay(new Date(y, m - 1, d)); }}
              />
              <button type="button" className="slot-arrow" onClick={() => shiftDay(1)}>{'›'}</button>
              <span className="slot-cal-day">{DAYS[day.getDay()]}</span>
            </div>
            <div className="slot-grid" style={{ height: HOUR_HEIGHT * 24 }}>
              <div className="slot-hours">
                {Array.from({ length: 24 }, (_, h) => (
                  <div key={h} className="slot-hour" style={{ height: HOUR_HEIGHT }}>{to12h(`${String(h).padStart(2, '0')}:00`).replace(':00', '')}</div>
                ))}
              </div>
              <div className="slot-lane-area">
                {Array.from({ length: 24 }, (_, h) => <div key={h} className="slot-row" style={{ height: HOUR_HEIGHT }} />)}
                {daySlots.map((s) => {
                  const lane = lanes.indexOf(s.doctor?.id);
                  const top = (toMinutes(s.startTime) / 60) * HOUR_HEIGHT;
                  const height = ((toMinutes(s.endTime) - toMinutes(s.startTime)) / 60) * HOUR_HEIGHT;
                  return (
                    <div
                      key={s.id}
                      className="slot-block"
                      style={{ top, height, left: `${(lane / lanes.length) * 100}%`, width: `${100 / lanes.length}%`, cursor: 'pointer' }}
                      onClick={() => setSelectedSlot(s)}
                    >
                      {isAdmin && <strong>{doctorName(s.doctor)}</strong>}
                      <span>{to12h(s.startTime)} - {to12h(s.endTime)}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        ) : (
          <>
            <table className="table">
              <thead>
                <tr>{isAdmin && <th>Doctor</th>}<th>Day(s)</th><th>Slot Time</th><th>Action</th></tr>
              </thead>
              <tbody>
                {paged.items.map((s) => (
                  <tr key={s.id}>
                    {isAdmin && <td>{doctorName(s.doctor)}</td>}
                    <td>{dayRange(s.days)}</td>
                    <td>{to12h(s.startTime)} - {to12h(s.endTime)}</td>
                    <td><button className="slot-delete" title="Delete slot" aria-label="Delete slot" onClick={() => remove(s.id)}><TrashIcon /></button></td>
                  </tr>
                ))}
                {slots.length === 0 && <tr><td colSpan={colSpan} className="empty-row">No slots found</td></tr>}
              </tbody>
            </table>
            <Pagination page={paged.page} pages={paged.pages} total={paged.total} onPageChange={setPage} />
          </>
        )}
      </div>

      {showForm && (
        <div className="modal-overlay" onClick={() => setShowForm(false)}>
          <form className="modal-card slot-modal" onClick={(e) => e.stopPropagation()} onSubmit={handleSubmit}>
            <div className="slot-modal-header">
              <h3>Add Slot</h3>
              <button type="button" className="slot-close" onClick={() => setShowForm(false)}>{'✕'}</button>
            </div>
            {error && <div className="error-text">{error}</div>}

            {isAdmin && (
              <>
                <h4>Choose Doctor</h4>
                <Select required value={form.doctorId} onChange={(e) => setForm({ ...form, doctorId: e.target.value })}>
                  <option value="">Select doctor</option>
                  {doctors.map((d) => <option key={d.id} value={d.id}>{doctorName(d)}</option>)}
                </Select>
              </>
            )}

            <h4>Choose Day(s)</h4>
            <div className="slot-days">
              <div className="slot-day-buttons">
                {DAYS.map((label, i) => (
                  <button key={label} type="button" className={form.days.includes(i) ? 'active' : ''} onClick={() => toggleDay(i)}>{label}</button>
                ))}
              </div>
              <label className="slot-all-days">
                <input type="checkbox" checked={allDays} onChange={() => setForm({ ...form, days: allDays ? [] : [0, 1, 2, 3, 4, 5, 6] })} />
                Select All days
              </label>
            </div>

            <h4>Choose Start Time and End Time</h4>
            <div className="slot-times">
              <Select required value={form.startTime} onChange={(e) => setForm({ ...form, startTime: e.target.value })}>
                <option value="">Select Start Time</option>
                {TIME_OPTIONS.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
              </Select>
              <Select required value={form.endTime} onChange={(e) => setForm({ ...form, endTime: e.target.value })}>
                <option value="">Select End Time</option>
                {TIME_OPTIONS.filter((t) => !form.startTime || t.value > form.startTime).map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
              </Select>
            </div>

            <div className="slot-modal-footer">
              <button type="button" className="btn btn-outline" onClick={() => setShowForm(false)}>Cancel</button>
              <button type="submit" className="btn btn-primary" disabled={!form.days.length}>Add</button>
            </div>
          </form>
        </div>
      )}

      {selectedSlot && (
        <div className="modal-overlay" onClick={() => setSelectedSlot(null)}>
          <div className="modal-card" style={{ width: 320, padding: '16px', borderRadius: 8 }} onClick={(e) => e.stopPropagation()}>
            <div style={{ marginBottom: 16 }}>
              {isAdmin && (
                <div style={{ marginBottom: 12, display: 'flex', gap: 12 }}>
                  <label style={{ fontSize: 14, fontWeight: 500, color: '#333', minWidth: 110 }}>Doctor</label>
                  <span style={{ color: '#666' }}>{doctorName(selectedSlot.doctor)}</span>
                </div>
              )}
              <div style={{ marginBottom: 12, display: 'flex', gap: 12 }}>
                <label style={{ fontSize: 14, fontWeight: 500, color: '#333', minWidth: 110 }}>Time Slot</label>
                <span style={{ color: '#666' }}>: {to12h(selectedSlot.startTime)} - {to12h(selectedSlot.endTime)}</span>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 16, justifyContent: 'flex-start' }}>
              <button type="button" onClick={() => { remove(selectedSlot.id, day.getDay()); setSelectedSlot(null); }} style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6, color: '#dc2626', fontSize: 14 }}>
                <span style={{ fontSize: 18 }}>🗑</span>
                <span>Delete</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
