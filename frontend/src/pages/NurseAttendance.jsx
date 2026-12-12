import Select from '../components/Select.jsx';
import DatePicker from '../components/DatePicker.jsx';
import { useEffect, useState } from 'react';
import api from '../api/axios';
import { useToast } from '../context/ToastContext';
import { useConfirm } from '../context/ConfirmContext';
import { formatDate } from '../utils/date';
import Pagination from '../components/Pagination.jsx';
import { paginate, usePageSize } from '../utils/pagination';
import Breadcrumb from '../components/Breadcrumb';
import HmsModal from '../components/HmsModal.jsx';

const statuses = ['Present', 'Absent', 'Leave', 'Half Day'];
const shifts = ['Morning', 'Evening', 'Night'];
const todayStr = () => new Date().toISOString().slice(0, 10);

const statusClass = (status) => {
  if (status === 'Present') return 'badge badge-green';
  if (status === 'Absent') return 'badge badge-red';
  if (status === 'Leave') return 'badge badge-yellow';
  if (status === 'Half Day') return 'badge badge-blue';
  return 'badge badge-gray';
};

export default function NurseAttendance() {
  const toast = useToast();
  const confirm = useConfirm();
  const [date, setDate] = useState(todayStr());
  const [roster, setRoster] = useState([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState(null);
  const [summaryNurse, setSummaryNurse] = useState(null);
  const [summary, setSummary] = useState(null);
  const [page, setPage] = useState(1);
  const [bulk, setBulk] = useState(false);
  usePageSize();
  const [summaryMonth, setSummaryMonth] = useState(todayStr().slice(0, 7));

  const load = (d = date) => {
    setLoading(true);
    api.get('/nurse-attendance', { params: { date: d } }).then((res) => {
      setRoster(res.data.roster);
      setLoading(false);
    });
  };

  useEffect(() => {
    setPage(1);
    load(date);
  }, [date]);

  const mark = async (row, status) => {
    setSavingId(row.nurseId);
    try {
      await api.put('/nurse-attendance', {
        nurseId: row.nurseId,
        date,
        status,
        shift: row.shift,
        remarks: row.remarks
      });
      load(date);
      toast(`${row.name} marked as ${status}`);
    } catch (err) {
      toast(err.response?.data?.message || 'Failed to mark attendance', 'error');
    } finally {
      setSavingId(null);
    }
  };

  const changeShift = async (row, shift) => {
    setRoster((r) => r.map((x) => (x.nurseId === row.nurseId ? { ...x, shift } : x)));
    if (row.status !== 'Not Marked') {
      try {
        await api.put('/nurse-attendance', { nurseId: row.nurseId, date, status: row.status, shift, remarks: row.remarks });
        toast(`${row.name}'s shift updated to ${shift}`);
      } catch (err) {
        toast(err.response?.data?.message || 'Failed to update shift', 'error');
      }
    }
  };

  const openSummary = (row) => {
    setSummaryNurse(row);
    setSummaryMonth(todayStr().slice(0, 7));
  };

  useEffect(() => {
    if (!summaryNurse) return;
    api.get(`/nurse-attendance/summary/${summaryNurse.nurseId}`, { params: { month: summaryMonth } }).then((res) => {
      setSummary(res.data);
    });
  }, [summaryNurse, summaryMonth]);

  const presentCount = roster.filter((r) => r.status === 'Present').length;
  const absentCount = roster.filter((r) => r.status === 'Absent').length;
  const leaveCount = roster.filter((r) => r.status === 'Leave' || r.status === 'Half Day').length;
  const unmarkedCount = roster.filter((r) => r.status === 'Not Marked').length;

  const paged = paginate(roster, page);

  const closeSummary = () => { setSummaryNurse(null); setSummary(null); };

  const markAllPresent = async () => {
    const targets = roster.filter((r) => r.status === 'Not Marked');
    if (!targets.length) return toast('All nurses are already marked');
    setBulk(true);
    try {
      await Promise.all(targets.map((r) => api.put('/nurse-attendance', { nurseId: r.nurseId, date, status: 'Present', shift: r.shift, remarks: r.remarks })));
      toast(`${targets.length} nurse${targets.length > 1 ? 's' : ''} marked Present`);
    } catch (err) {
      toast(err.response?.data?.message || 'Failed to mark attendance', 'error');
    } finally {
      setBulk(false);
      load(date);
    }
  };

  const resetAll = async () => {
    if (!roster.some((r) => r.status !== 'Not Marked')) return;
    const ok = await confirm({
      title: 'Reset attendance?',
      message: `This will clear all attendance marked for ${formatDate(date)}. This action cannot be undone.`,
      confirmText: 'Reset',
      cancelText: 'Cancel'
    });
    if (!ok) return;
    setBulk(true);
    try {
      await api.delete('/nurse-attendance', { params: { date } });
      toast('Attendance reset');
    } catch (err) {
      toast(err.response?.data?.message || 'Failed to reset attendance', 'error');
    } finally {
      setBulk(false);
      load(date);
    }
  };

  const marked = roster.length - unmarkedCount;
  const pct = (n) => (roster.length ? (n / roster.length) * 100 : 0);
  const isToday = date === todayStr();

  return (
    <div className="page na">
      <Breadcrumb items={[{ label: "Nurse Attendance" }]} />
      <div className="na-header">
        <div>
          <h2 className="na-title">Nurse attendance</h2>
          <p className="na-subtitle">Mark and track daily nursing staff attendance</p>
        </div>
        <div className="na-date">
          <label>Date</label>
          <DatePicker className="na-date-input" style={{ width: 170 }} required value={date} max={todayStr()} onChange={(e) => setDate(e.target.value)} />
        </div>
      </div>

      <div className="na-card na-summary">
        <div className="na-tiles">
          <div className="na-tile present"><div className="na-tile-value">{presentCount}</div><div className="na-tile-label">Present</div></div>
          <div className="na-tile absent"><div className="na-tile-value">{absentCount}</div><div className="na-tile-label">Absent</div></div>
          <div className="na-tile leave"><div className="na-tile-value">{leaveCount}</div><div className="na-tile-label">Leave / half day</div></div>
          <div className="na-tile pending"><div className="na-tile-value">{unmarkedCount}</div><div className="na-tile-label">Not marked</div></div>
        </div>
        <div className="na-progress">
          <span className="present" style={{ width: pct(presentCount) + '%' }} />
          <span className="absent" style={{ width: pct(absentCount) + '%' }} />
          <span className="leave" style={{ width: pct(leaveCount) + '%' }} />
        </div>
        <div className="na-progress-text">{marked} of {roster.length} nurses marked</div>
      </div>

      <div className="na-card na-roster">
        <div className="na-roster-head">
          <h3>{isToday ? 'Today’s roster' : `Roster · ${formatDate(date)}`} &middot; {roster.length} nurses</h3>
          <div className="na-roster-actions">
            <button type="button" className="na-btn" disabled={bulk} onClick={resetAll}>Reset</button>
            <button type="button" className="na-btn primary" disabled={bulk} onClick={markAllPresent}>Mark all present</button>
          </div>
        </div>
        <div className="att-table-wrap">
          <table className="na-table">
            <thead>
              <tr><th>Nurse</th><th>Shift</th><th>Status</th><th>Mark attendance</th><th className="na-right">History</th></tr>
            </thead>
            <tbody>
              {paged.items.map((row, i) => (
                <tr key={row.nurseId}>
                  <td>
                    <div className="na-person">
                      <span className={`na-avatar tone-${i % 5}`}>
                        {row.avatar ? <img src={row.avatar} alt="" /> : (row.name || '?').trim().charAt(0).toUpperCase()}
                      </span>
                      <div>
                        <div className="na-name">{row.name}</div>
                        <div className="na-dept">{row.department}</div>
                      </div>
                    </div>
                  </td>
                  <td>
                    <Select className="na-shift" value={row.shift} onChange={(e) => changeShift(row, e.target.value)}>
                      {shifts.map((s) => <option key={s}>{s}</option>)}
                    </Select>
                  </td>
                  <td><span className={'na-pill ' + row.status.replace(' ', '').toLowerCase()}>{row.status === 'Not Marked' ? 'Not marked' : row.status}</span></td>
                  <td>
                    <div className="na-marks">
                      {statuses.map((s) => (
                        <button
                          key={s}
                          type="button"
                          className={'na-mark ' + s.replace(' ', '').toLowerCase() + (row.status === s ? ' active' : '')}
                          disabled={savingId === row.nurseId || bulk}
                          onClick={() => mark(row, s)}
                        >
                          {s === 'Half Day' ? 'Half day' : s}
                        </button>
                      ))}
                    </div>
                  </td>
                  <td className="na-right">
                    <button type="button" className="na-monthly" onClick={() => openSummary(row)}>
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" /></svg>
                      Monthly
                    </button>
                  </td>
                </tr>
              ))}
              {!loading && roster.length === 0 && (
                <tr><td colSpan="5" className="empty-row">No nurses found</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <Pagination page={paged.page} pages={paged.pages} total={paged.total} onPageChange={setPage} />
      </div>


      {summaryNurse && (
        <HmsModal drawer title="Monthly Attendance" onClose={closeSummary} footer={<button className="btn btn-outline" onClick={closeSummary}>Close</button>}>
          <div className="appt-detail-body" style={{ padding: 0 }}>
            <div className="appt-detail-sidebar">
              <div className="nsum-avatar" style={{ margin: "0 auto 10px", width: 64, height: 64, fontSize: 26 }}>{summaryNurse.avatar ? <img src={summaryNurse.avatar} alt="" /> : (summaryNurse.name || '?').trim().charAt(0).toUpperCase()}</div>
              <div className="appt-detail-name">{summaryNurse.name}</div>
              <div className="appt-detail-field"><label>Department</label><span>{summaryNurse.department || '-'}</span></div>
            </div>

            <div className="appt-detail-main">
              <div className="appt-detail-section">
                <div className="appt-detail-section-header">Month</div>
                <div className="appt-detail-section-body" style={{ display: 'block' }}>
                  <DatePicker mode="month"
                    value={summaryMonth}
                    max={todayStr().slice(0, 7)}
                    onChange={(e) => setSummaryMonth(e.target.value)}
                    style={{ width: '100%', padding: '10px 12px', border: '1px solid #d1d5db', borderRadius: 8 }}
                  />
                </div>
              </div>

              {summary && (
                <>
                  <div className="appt-detail-section">
                    <div className="appt-detail-section-header">Summary</div>
                    <div className="appt-detail-section-body" style={{ display: 'block' }}>
                      <div className="nsum-stats" style={{ marginTop: 0 }}>
                        <div className="nsum-stat present"><strong>{summary.counts.Present || 0}</strong><span>Present</span></div>
                        <div className="nsum-stat absent"><strong>{summary.counts.Absent || 0}</strong><span>Absent</span></div>
                        <div className="nsum-stat leave"><strong>{summary.counts.Leave || 0}</strong><span>Leave</span></div>
                        <div className="nsum-stat half"><strong>{summary.counts['Half Day'] || 0}</strong><span>Half Day</span></div>
                      </div>
                    </div>
                  </div>

                  <div className="appt-detail-section">
                    <div className="appt-detail-section-header">Daily Records</div>
                    <div className="nsum-list" style={{ maxHeight: 'none', border: 0, borderRadius: 0 }}>
                      {summary.records.length === 0 && <div className="nsum-empty">No records for this month</div>}
                      {summary.records.map((r) => (
                        <div key={r._id} className="nsum-row">
                          <span>{formatDate(r.date)}</span>
                          <span className={statusClass(r.status)}>{r.status}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </HmsModal>
      )}
    </div>
  );
}
