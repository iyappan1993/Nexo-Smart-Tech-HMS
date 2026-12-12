import { useEffect, useState } from 'react';
import Breadcrumb from '../components/Breadcrumb';
import StatCards from '../components/StatCards';
import Select from '../components/Select.jsx';
import api from '../api/axios';
import { useToast } from '../context/ToastContext';
import { formatDate } from '../utils/date';

const TABS = ['Monthly Summary', 'Accounts', 'Laboratory', 'Pharmacy', 'Patient List'];
const money = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const monthName = (key) => new Date(`${key}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
const today = () => new Date().toLocaleDateString('en-CA');

function Table({ head, rows }) {
  return (
    <table className="table">
      <thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
      <tbody>
        {rows.map(({ key, cells }) => <tr key={key}>{cells.map((c, i) => <td key={head[i]}>{c}</td>)}</tr>)}
        {rows.length === 0 && <tr><td colSpan={head.length} className="empty-row">No Data</td></tr>}
      </tbody>
    </table>
  );
}

export default function Reports() {
  const toast = useToast();
  const [doctors, setDoctors] = useState([]);
  const [filter, setFilter] = useState({ from: `${today().slice(0, 4)}-01-01`, to: today(), doctorId: '' });
  const [report, setReport] = useState(null);
  const [tab, setTab] = useState(TABS[0]);

  useEffect(() => { api.get('/doctors').then((res) => setDoctors(res.data)); }, []);

  useEffect(() => {
    if (!filter.from || !filter.to) return undefined;
    let stale = false; // an older request must not overwrite a newer filter's result
    api.get('/reports', { params: filter })
      .then((res) => { if (!stale) setReport(res.data); })
      .catch((err) => { if (!stale) { setReport(null); toast(err.response?.data?.message || 'Could not load the report', 'error'); } });
    return () => { stale = true; };
  }, [filter]);

  const set = (key) => (e) => setFilter({ ...filter, [key]: e.target.value });
  const s = report?.summary;

  const content = () => {
    if (tab === 'Accounts') {
      return <Table head={['Invoice No', 'Date', 'Patient', 'Amount', 'Status', 'Payment Type']} rows={report.accounts.map((a) => ({
        key: a.id,
        cells: [a.invoiceNo, formatDate(a.date), a.patientName, money(a.total), <span className={a.status === 'Paid' ? 'badge badge-green' : 'badge badge-orange'}>{a.status}</span>, a.paymentMode || '-']
      }))} />;
    }
    if (tab === 'Laboratory') {
      return <Table head={['Lab Test', 'Times Ordered', 'Amount']} rows={report.labTests.map((t) => ({ key: t.name, cells: [t.name, t.count, money(t.amount)] }))} />;
    }
    if (tab === 'Pharmacy') {
      return <Table head={['Medicine', 'Quantity Sold', 'Amount']} rows={report.medicines.map((m) => ({ key: m.name, cells: [m.name, m.count, money(m.amount)] }))} />;
    }
    if (tab === 'Patient List') {
      return <Table head={['Patient ID', 'Name', 'Age / Gender', 'Mobile', 'Visits', 'Type', 'Doctor', 'Last Visit']} rows={report.patients.map((p) => ({
        key: p.id,
        cells: [p.patientId || 'Not registered', p.name, [p.age, p.gender].filter(Boolean).join(' / '), p.phone, p.visits, p.types, p.doctors || '-', formatDate(p.lastVisit)]
      }))} />;
    }
    return (
      <>
        <Table head={['Month', 'Billed', 'Collected', 'Lab Tests', 'Lab Amount', 'Pharmacy Sales', 'Pharmacy Amount']} rows={report.monthly.map((m) => ({
          key: m.month,
          cells: [monthName(m.month), money(m.billed), money(m.collected), m.labTests, money(m.labAmount), m.pharmacySales, money(m.pharmacyAmount)]
        }))} />
        <h3 style={{ margin: '18px 0 8px' }}>Revenue by charge type</h3>
        <Table head={['Charge Type', 'Amount Billed']} rows={report.revenueByCategory.map((c) => ({ key: c.name, cells: [c.name, money(c.amount)] }))} />
      </>
    );
  };

  return (
    <div className="page report-page">
      <Breadcrumb items={[{ label: 'Reports & Analytics' }]} />
      <div className="page-header">
        <div>
          <h1>Reports &amp; Analytics</h1>
          <p>Accounts, revenue, laboratory and pharmacy activity, and patient lists</p>
        </div>
        <button type="button" className="btn btn-outline" onClick={() => window.print()} disabled={!report}>Print</button>
      </div>

      <div className="mgmt-card hms-form" style={{ marginBottom: 16, padding: 16 }}>
        <div className="hms-grid">
          <div>
            <label>Start Date</label>
            <input type="date" value={filter.from} max={filter.to} onChange={set('from')} />
          </div>
          <div>
            <label>End Date</label>
            <input type="date" value={filter.to} min={filter.from} onChange={set('to')} />
          </div>
          <div className="span-2">
            <label>Doctor</label>
            <Select value={filter.doctorId} onChange={set('doctorId')}>
              <option value="">All doctors</option>
              {doctors.map((d) => <option key={d.id} value={d.id}>{d.name} - {d.department}</option>)}
            </Select>
          </div>
        </div>
      </div>

      {report && (
        <>
          <StatCards cards={[
            { label: 'Total Billed', value: money(s.billed), color: '#2563eb', icon: '₹' },
            { label: 'Collected', value: money(s.collected), color: '#16a34a', icon: '✓' },
            { label: 'Outstanding', value: money(s.outstanding), color: '#dc2626', icon: '!' },
            { label: `Lab Tests · ${money(s.labAmount)}`, value: s.labTests, color: '#7c3aed', icon: 'L' },
            { label: `Pharmacy Sales · ${money(s.pharmacyAmount)}`, value: s.pharmacySales, color: '#059669', icon: 'P' },
            { label: 'Patients', value: s.patients, color: '#ea580c', icon: '#' }
          ]} />

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '16px 0' }}>
            {TABS.map((t) => (
              <button type="button" key={t} className={`btn btn-sm ${tab === t ? 'btn-primary' : 'btn-outline'}`} onClick={() => setTab(t)}>{t}</button>
            ))}
          </div>

          <div className="mgmt-card" style={{ overflowX: 'auto' }}>{content()}</div>
        </>
      )}
    </div>
  );
}
