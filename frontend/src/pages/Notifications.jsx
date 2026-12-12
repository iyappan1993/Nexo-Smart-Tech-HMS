import Select from '../components/Select.jsx';
import { useEffect, useState } from 'react';
import api from '../api/axios';
import { useToast } from '../context/ToastContext';
import { useConfirm } from '../context/ConfirmContext';
import Pagination from '../components/Pagination';
import { formatDateTime } from '../utils/date';
import { getPageSize } from '../utils/pagination';
import Breadcrumb from '../components/Breadcrumb';

const emptyForm = { recipientName: '', recipientPhone: '', type: 'General', message: '' };
const types = ['Appointment', 'Immunization', 'Billing', 'General'];

const emptyStats = { totalSent: 0, delivered: 0, read: 0, failed: 0 };

export default function Notifications() {
  const toast = useToast();
  const confirm = useConfirm();
  const [notifications, setNotifications] = useState([]);
  const [stats, setStats] = useState(emptyStats);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);

  const load = (p = page) => {
    api.get('/notifications', { params: { page: p, limit: getPageSize() } }).then((res) => {
      const isPaginated = Array.isArray(res.data?.data);
      setNotifications(isPaginated ? res.data.data : res.data || []);
      setPage(isPaginated ? res.data.page : 1);
      setPages(isPaginated ? res.data.pages : 1);
      setTotal(isPaginated ? res.data.total : (res.data || []).length);
    });
  };

  const loadStats = () => api.get('/notifications/stats').then((res) => setStats(res.data));

  useEffect(() => { load(1); loadStats(); }, []);

  const statusClass = (status) => {
    if (status === 'Delivered') return 'badge badge-green';
    if (status === 'Read') return 'badge badge-blue';
    if (status === 'Failed' || status === 'Undelivered') return 'badge badge-red';
    if (status === 'Sent') return 'badge badge-blue';
    return 'badge badge-gray';
  };

  const handlePageChange = (p) => {
    load(p);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await api.post('/notifications', form);
      setForm(emptyForm);
      setShowForm(false);
      load(1);
      loadStats();
      toast('Notification sent successfully');
    } catch (err) {
      const message = err.response?.data?.message || 'Failed to send notification';
      setError(message);
      toast(message, 'error');
    }
  };

  const remove = async (id) => {
    if (!(await confirm({ title: 'Remove Notification', message: 'This notification record will be permanently removed.', confirmText: 'Remove' }))) return;
    try {
      await api.delete(`/notifications/${id}`);
      load(page);
      loadStats();
      toast('Notification removed successfully');
    } catch (err) {
      toast(err.response?.data?.message || 'Failed to remove notification', 'error');
    }
  };

  return (
    <div className="page">
      <Breadcrumb items={[{ label: 'Notifications' }]} />
      <div className="page-header">
        <div>
          <h2 className="page-title">SMS / IVR Notifications</h2>
          <p className="page-subtitle">Send reminders and alerts to patients (simulated gateway)</p>
        </div>
        <button className="btn btn-primary" onClick={() => setShowForm((s) => !s)}>
          {showForm ? 'Close' : '+ Send Notification'}
        </button>
      </div>

      {!showForm && (
        <div className="dash-stat-grid">
          <div className="dash-stat-card">
            <div className="dash-stat-icon" style={{ background: '#2a78d61f', color: '#2a78d6' }}>{'\u{1F4E4}'}</div>
            <div>
              <div className="dash-stat-value">{stats.totalSent}</div>
              <div className="dash-stat-label">Total Sent</div>
            </div>
          </div>
          <div className="dash-stat-card">
            <div className="dash-stat-icon" style={{ background: '#1baf7a1f', color: '#1baf7a' }}>{'\u{2705}'}</div>
            <div>
              <div className="dash-stat-value">{stats.delivered}</div>
              <div className="dash-stat-label">Delivered</div>
            </div>
          </div>
          <div className="dash-stat-card">
            <div className="dash-stat-icon" style={{ background: '#6d28d91f', color: '#6d28d9' }}>{'\u{1F441}\u{FE0F}'}</div>
            <div>
              <div className="dash-stat-value">{stats.read}</div>
              <div className="dash-stat-label">Read</div>
            </div>
          </div>
          <div className="dash-stat-card">
            <div className="dash-stat-icon" style={{ background: '#dc26261f', color: '#dc2626' }}>{'\u{26A0}\u{FE0F}'}</div>
            <div>
              <div className="dash-stat-value">{stats.failed}</div>
              <div className="dash-stat-label">Failed</div>
            </div>
          </div>
        </div>
      )}

      {showForm && (
        <form className="card-form" onSubmit={handleSubmit}>
          {error && <div className="alert-error">{error}</div>}
          <div className="form-grid">
            <div>
              <label>Recipient Name</label>
              <input required value={form.recipientName} onChange={(e) => setForm({ ...form, recipientName: e.target.value })} />
            </div>
            <div>
              <label>Phone Number</label>
              <input required value={form.recipientPhone} onChange={(e) => setForm({ ...form, recipientPhone: e.target.value })} />
            </div>
            <div>
              <label>Type</label>
              <Select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
                {types.map((t) => <option key={t} value={t}>{t}</option>)}
              </Select>
            </div>
            <div className="span-2">
              <label>Message</label>
              <input required value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} placeholder="Message text" />
            </div>
          </div>
          <button className="btn btn-primary" type="submit">Send</button>
        </form>
      )}

      {!showForm && (
        <>
          <table className="table">
            <thead>
              <tr><th>Recipient</th><th>Phone</th><th>Type</th><th>Message</th><th>Status</th><th>Sent At</th><th>Delivered At</th><th></th></tr>
            </thead>
            <tbody>
              {notifications.map((n) => (
                <tr key={n._id}>
                  <td>{n.recipientName}</td>
                  <td>{n.recipientPhone}</td>
                  <td>{n.type}</td>
                  <td>{n.message}</td>
                  <td>
                    <span className={statusClass(n.status)} title={n.failureReason || undefined}>
                      {n.status}
                    </span>
                  </td>
                  <td>{formatDateTime(n.sentAt)}</td>
                  <td>{n.deliveredAt ? formatDateTime(n.deliveredAt) : '-'}</td>
                  <td className="action-cell">
                    <button className="btn btn-sm btn-danger-outline" onClick={() => remove(n._id)}>Remove</button>
                  </td>
                </tr>
              ))}
              {notifications.length === 0 && (
                <tr><td colSpan="8" className="empty-row">No notifications sent</td></tr>
              )}
            </tbody>
          </table>

          <Pagination page={page} pages={pages} total={total} onPageChange={handlePageChange} />
        </>
      )}
    </div>
  );
}
