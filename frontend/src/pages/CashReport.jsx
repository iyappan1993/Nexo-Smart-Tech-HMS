import { useEffect, useState } from 'react';
import Select from '../components/Select.jsx';
import DatePicker from '../components/DatePicker.jsx';
import StatCards from '../components/StatCards';
import Breadcrumb from '../components/Breadcrumb';
import api from '../api/axios';
import { useToast } from '../context/ToastContext';
import { formatDate, formatDateTime } from '../utils/date';

const MODES = ['Cash', 'Card', 'UPI'];
const todayStr = () => new Date().toLocaleDateString('en-CA');
const rupees = (n) => `${n < 0 ? '-' : ''}₹${Math.abs(n).toFixed(2)}`;

export default function CashReport() {
  const toast = useToast();
  const [date, setDate] = useState(todayStr());
  const [cashier, setCashier] = useState('');
  const [report, setReport] = useState(null);

  useEffect(() => {
    if (!date) return undefined;
    let current = true; // the date may be changed again before this answers
    setReport(null);
    api.get('/cash-report', {
      params: { from: new Date(`${date}T00:00:00`).toISOString(), to: new Date(`${date}T23:59:59.999`).toISOString() }
    }).then((res) => {
      if (!current) return;
      setReport(res.data);
      setCashier((c) => (res.data.cashiers.some((r) => r.name === c) ? c : ''));
    }).catch((err) => toast(err.response?.data?.message || 'Could not load the report', 'error'));
    return () => { current = false; };
  }, [date]);

  const rows = report ? report.cashiers.filter((r) => !cashier || r.name === cashier) : [];
  const entries = report ? report.entries.filter((e) => !cashier || e.byName === cashier) : [];
  const sum = (key) => Math.round(rows.reduce((t, r) => t + r[key], 0) * 100) / 100;

  return (
    <div className="page report-page">
      <Breadcrumb items={[{ label: 'Day-end Cash' }]} />
      <div className="page-header">
        <div>
          <h2 className="page-title">Day-end Cash Report</h2>
          <p className="page-subtitle">{formatDate(date)}{cashier ? ` · ${cashier}` : ' · All cashiers'}</p>
        </div>
        <button type="button" className="btn btn-outline" onClick={() => window.print()} disabled={!report}>Print</button>
      </div>

      <div className="mgmt-card hms-form" style={{ marginBottom: 16, padding: 16 }}>
        <div className="hms-grid">
          <div>
            <label>Date</label>
            <DatePicker required value={date} max={todayStr()} onChange={(e) => setDate(e.target.value)} />
          </div>
          <div>
            <label>Cashier</label>
            <Select value={cashier} onChange={(e) => setCashier(e.target.value)}>
              <option value="">All cashiers</option>
              {report?.cashiers.map((r) => <option key={r.name}>{r.name}</option>)}
            </Select>
          </div>
        </div>
      </div>

      {report && (
        <>
          <StatCards cards={[
            { label: 'Cash', value: rupees(sum('Cash')), color: '#16a34a', icon: '₹' },
            { label: 'Card', value: rupees(sum('Card')), color: '#2563eb', icon: '\u{1F4B3}' },
            { label: 'UPI', value: rupees(sum('UPI')), color: '#7c3aed', icon: '\u{1F4F1}' },
            { label: 'Total Collected', value: rupees(sum('total')), color: '#ea580c', icon: 'Σ' }
          ]} />

          <div className="mgmt-card" style={{ overflowX: 'auto', marginBottom: 16 }}>
            <h3 style={{ margin: '12px 16px' }}>By cashier</h3>
            <table className="table mgmt-table">
              <thead><tr><th>Cashier</th>{MODES.map((m) => <th key={m}>{m}</th>)}<th>Total</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.name}><td>{r.name}</td>{MODES.map((m) => <td key={m}>{rupees(r[m])}</td>)}<td><strong>{rupees(r.total)}</strong></td></tr>
                ))}
                {rows.length === 0 && <tr><td colSpan="5" className="empty-row">No money collected on this day</td></tr>}
              </tbody>
            </table>
          </div>

          <div className="mgmt-card" style={{ overflowX: 'auto', marginBottom: 16 }}>
            <h3 style={{ margin: '12px 16px' }}>Entries</h3>
            <table className="table mgmt-table">
              <thead><tr><th>Time</th><th>Type</th><th>Number</th><th>Patient</th><th>Mode</th><th>Amount</th><th>Cashier</th></tr></thead>
              <tbody>
                {entries.map((e, i) => (
                  <tr key={i}>
                    <td>{formatDateTime(e.at)}</td><td>{e.type}</td><td>{e.ref}</td><td>{e.patient}</td>
                    <td>{e.mode}</td><td>{rupees(e.amount)}</td><td>{e.byName}</td>
                  </tr>
                ))}
                {entries.length === 0 && <tr><td colSpan="7" className="empty-row">No Data</td></tr>}
              </tbody>
            </table>
          </div>

          {report.insurer.entries.length > 0 && !cashier && (
            <div className="mgmt-card" style={{ overflowX: 'auto' }}>
              <h3 style={{ margin: '12px 16px' }}>Received from insurers: {rupees(report.insurer.total)} (not part of the cash totals)</h3>
              <table className="table mgmt-table">
                <thead><tr><th>Claim</th><th>Invoice</th><th>Patient</th><th>Insurer / TPA</th><th>Reference</th><th>Amount</th></tr></thead>
                <tbody>
                  {report.insurer.entries.map((r) => (
                    <tr key={r.ref}><td>{r.ref}</td><td>{r.invoiceNo}</td><td>{r.patient}</td><td>{r.insurer}</td><td>{r.reference || '-'}</td><td>{rupees(r.amount)}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
