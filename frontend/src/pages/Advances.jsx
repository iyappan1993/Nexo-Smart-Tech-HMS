import { useEffect, useState } from 'react';
import SearchIcon from '../components/SearchIcon.jsx';
import Select from '../components/Select.jsx';
import HmsModal from '../components/HmsModal.jsx';
import Pagination from '../components/Pagination';
import PatientSelect from '../components/PatientSelect';
import StatCards from '../components/StatCards';
import Breadcrumb from '../components/Breadcrumb';
import api from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { getPageSize } from '../utils/pagination';
import { formatDateTime } from '../utils/date';
import { printPdf } from '../utils/printPdf';

const TABS = [{ label: 'All', type: '' }, { label: 'Advance taken', type: 'Deposit' }, { label: 'Refunds', type: 'Refund' }];
const rupees = (n) => `₹${Number(n || 0).toFixed(2)}`;
const errorText = (err) => err.response?.data?.message || 'Something went wrong';

// Takes an advance from a patient, or refunds the unused part of it.
function AdvanceForm({ refund, onClose, onDone }) {
  const toast = useToast();
  const [patientId, setPatientId] = useState('');
  const [account, setAccount] = useState(null);
  const [amount, setAmount] = useState('');
  const [mode, setMode] = useState('Cash');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setAccount(null);
    if (!patientId) return undefined;
    let current = true; // the patient may be changed again before this answers
    api.get('/advances/balance', { params: { patientId } })
      .then((res) => {
        if (!current) return;
        setAccount(res.data);
        if (refund) setAmount(res.data.balance > 0 ? res.data.balance : '');
      })
      .catch((err) => toast(errorText(err), 'error'));
    return () => { current = false; };
  }, [patientId]);

  const submit = async (e) => {
    e.preventDefault();
    if (!patientId) {
      setError('Please select a patient');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const res = await api.post(refund ? '/advances/refund' : '/advances', { patientId, amount: Number(amount), mode, note });
      toast(refund ? `Refund recorded (${res.data.receiptNo})` : `Advance received (${res.data.receiptNo})`);
      onDone(res.data);
    } catch (err) {
      setError(errorText(err));
      toast(errorText(err), 'error');
      setSaving(false);
    }
  };

  return (
    <HmsModal
      title={refund ? 'Refund Advance' : 'Take Advance'}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-outline" type="button" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" type="submit" form="advance-form" disabled={saving}>{saving ? 'Saving...' : refund ? 'Refund' : 'Receive'}</button>
        </>
      }
    >
      <form id="advance-form" onSubmit={submit} className="hms-form">
        {error && <div className="alert-error">{error}</div>}
        <label>Patient</label>
        <PatientSelect required value={patientId} onChange={(id) => { setPatientId(id); setAmount(''); }} />
        {account && (
          <p className="hms-hint" style={{ margin: '8px 0' }}>
            Unused advance: <strong>{rupees(account.balance)}</strong> (paid {rupees(account.deposited)}, used {rupees(account.used)}, refunded {rupees(account.refunded)})
          </p>
        )}
        <div className="hms-grid">
          <div>
            <label>Amount ({'₹'})</label>
            <input type="number" required min="0.01" step="0.01" max={refund ? account?.balance : undefined} value={amount} onChange={(e) => setAmount(e.target.value)} />
          </div>
          <div>
            <label>{refund ? 'Paid back by' : 'Payment Type'}</label>
            <Select value={mode} onChange={(e) => setMode(e.target.value)}>
              {['Cash', 'Card', 'UPI'].map((m) => <option key={m}>{m}</option>)}
            </Select>
          </div>
          <div className="span-2">
            <label>{refund ? 'Reason' : 'Note'}</label>
            <input required={refund} maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder={refund ? 'e.g. discharged, balance returned' : 'e.g. admission deposit'} />
          </div>
        </div>
      </form>
    </HmsModal>
  );
}

export default function Advances() {
  const { user } = useAuth();
  const toast = useToast();
  const isAdmin = user?.role === 'admin';
  const [rows, setRows] = useState([]);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [summary, setSummary] = useState({});
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState('All');
  const [form, setForm] = useState(null); // null | 'take' | 'refund'
  const [version, setVersion] = useState(0);

  const type = TABS.find((t) => t.label === tab)?.type || '';

  useEffect(() => {
    let current = true; // an older search can answer late
    const t = setTimeout(() => {
      Promise.all([
        api.get('/advances', { params: { page, limit: getPageSize(), ...(search.trim() ? { search: search.trim() } : {}), ...(type ? { type } : {}) } }),
        api.get('/advances/summary')
      ]).then(([list, sum]) => {
        if (!current) return;
        setRows(list.data.data);
        setPages(list.data.pages);
        setTotal(list.data.total);
        setSummary(sum.data);
      }).catch((err) => toast(errorText(err), 'error'));
    }, 250);
    return () => { current = false; clearTimeout(t); };
  }, [page, tab, search, version]);

  const change = (setter) => (value) => {
    setter(value);
    setPage(1);
  };

  const printReceipt = (id) => printPdf(`/advances/${id}/receipt`).catch(() => toast('Failed to print the receipt', 'error'));

  const cards = [
    { label: 'Advance Held', value: rupees(summary.held), color: '#2a78d6', icon: '₹' },
    { label: 'Patients With Balance', value: summary.patients ?? 0, color: '#7c3aed', icon: '#' },
    { label: 'Taken Today', value: rupees(summary.depositsToday), color: '#16a34a', icon: '+' },
    { label: 'Refunded Today', value: rupees(summary.refundsToday), color: '#dc2626', icon: '−' }
  ];

  return (
    <div className="page">
      <Breadcrumb items={[{ label: 'Advances & Refunds' }]} />
      <div className="page-header">
        <div>
          <h2 className="page-title">Advances &amp; Refunds</h2>
          <p className="page-subtitle">Money taken ahead of a bill. Use it against an invoice from Billing.</p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          {isAdmin && <button className="btn btn-outline" onClick={() => setForm('refund')}>Refund</button>}
          <button className="btn btn-primary" onClick={() => setForm('take')}>+ Take Advance</button>
        </div>
      </div>

      <StatCards cards={cards} />

      <div className="mgmt-card">
        <div className="mgmt-toolbar">
          <div className="search-wrap">
            <input className="search-input" placeholder="Search by patient, mobile or receipt no..." value={search} onChange={(e) => change(setSearch)(e.target.value)} />
            <span className="search-icon"><SearchIcon /></span>
          </div>
        </div>

        <div className="mgmt-tabs">
          {TABS.map((t) => (
            <button key={t.label} type="button" className={tab === t.label ? 'mgmt-tab active' : 'mgmt-tab'} onClick={() => change(setTab)(t.label)}>{t.label}</button>
          ))}
        </div>

        <table className="table mgmt-table">
          <thead><tr><th>Receipt</th><th>Date</th><th>Patient</th><th>Type</th><th>Amount</th><th>Mode</th><th>Note</th><th>By</th><th>Actions</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>{r.receiptNo}</td>
                <td>{formatDateTime(r.createdAt)}</td>
                <td>{r.patientName}<div className="visit-sub">{r.patientCode}</div></td>
                <td><span className={r.type === 'Refund' ? 'badge badge-red' : 'badge badge-green'}>{r.type === 'Refund' ? 'Refund' : 'Advance'}</span></td>
                <td>{rupees(r.amount)}</td>
                <td>{r.mode}</td>
                <td>{r.note || '-'}</td>
                <td>{r.byName}</td>
                <td className="action-cell"><button className="btn btn-sm btn-outline" onClick={() => printReceipt(r.id)}>Print</button></td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan="9" className="empty-row">No Data</td></tr>}
          </tbody>
        </table>
        <Pagination page={page} pages={pages} total={total} onPageChange={setPage} />
      </div>

      {form && (
        <AdvanceForm
          refund={form === 'refund'}
          onClose={() => setForm(null)}
          onDone={() => { setForm(null); setVersion((v) => v + 1); }}
        />
      )}
    </div>
  );
}
