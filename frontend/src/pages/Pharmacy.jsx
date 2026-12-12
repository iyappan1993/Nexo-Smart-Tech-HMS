import AllergyBanner from '../components/AllergyBanner';
import { useConfirm } from '../context/ConfirmContext';
import { postWithAllergyCheck } from '../utils/allergyCheck';
import { useEffect, useMemo, useState } from 'react';
import Select from '../components/Select.jsx';
import SearchIcon from '../components/SearchIcon.jsx';
import HmsModal from '../components/HmsModal.jsx';
import DatePicker from '../components/DatePicker.jsx';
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

const BILLING_BADGE = { Visit: 'badge badge-blue', Emergency: 'badge badge-blue', Invoice: 'badge badge-yellow', Cash: 'badge badge-green' };
const BILLING_LABEL = { Visit: 'Billed to visit', Emergency: 'Added to emergency bill', Invoice: 'Invoice raised', Cash: 'Walk-in sale' };
const PAYMENT_MODES = ['Cash', 'Card', 'UPI'];
const TABS = [
  { label: 'All', billing: '' },
  { label: 'Visit', billing: 'Visit' },
  { label: 'Invoice', billing: 'Invoice' },
  { label: 'Emergency', billing: 'Emergency' },
  { label: 'Walk-in', billing: 'Cash' }
];

// `prescription` (from a doctor's visit) pre-fills the patient and medicines.
const schedule = (i) => [i.dose, i.frequency, i.days && `${i.days} days`, i.dosage].filter(Boolean).join(' · ');

function SaleModal({ prescription, onClose, onDone }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [medicines, setMedicines] = useState([]);
  const [mode, setMode] = useState(prescription && !prescription.patientId ? 'walkin' : 'patient'); // patient | walkin
  const [patientId, setPatientId] = useState(prescription?.patientId || '');
  const [customerName, setCustomerName] = useState(prescription?.patientName || '');
  const [openVisits, setOpenVisits] = useState([]);
  const [visitId, setVisitId] = useState('');
  const [rows, setRows] = useState(() => prescription
    ? prescription.items.map((i) => ({ medicineId: i.medicineId, quantity: i.quantity, prescribed: i }))
    : [{ medicineId: '', quantity: 1 }]);
  const [notes, setNotes] = useState('');
  const [paymentMode, setPaymentMode] = useState('Cash');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api.get('/medicines/available').then((res) => {
      setMedicines(res.data);
      // The prescribed batch may have run out since: switch to another batch of the same medicine, else leave the row blank.
      setRows((current) => current.map((r) => {
        if (!r.prescribed || res.data.some((m) => m.id === r.medicineId)) return r;
        const other = res.data.find((m) => `${m.name}${m.strength ? ` ${m.strength}` : ''}` === r.prescribed.name);
        return { ...r, medicineId: other?.id || '' };
      }));
    });
  }, []);

  // Offer the patient's open OPD/IPD visits so the medicines can go on the same bill.
  useEffect(() => {
    setVisitId('');
    setOpenVisits([]);
    if (mode !== 'patient' || !patientId) return;
    api.get('/visits', { params: { patientId, status: 'open', limit: 20 } }).then((res) => {
      setOpenVisits(res.data.data);
    });
  }, [patientId, mode]);

  const byId = useMemo(() => new Map(medicines.map((m) => [m.id, m])), [medicines]);
  const lines = rows.map((r) => {
    const m = byId.get(r.medicineId);
    const qty = Number(r.quantity) || 0;
    return { ...r, medicine: m, qty, amount: m ? m.price * qty : 0, tooMany: m ? qty > m.stock : false };
  });
  const total = lines.reduce((sum, l) => sum + l.amount, 0);
  const hasError = lines.some((l) => l.tooMany);
  // Paid at the counter. An open emergency case takes the medicines on its own bill instead.
  const paidHere = mode === 'walkin' && !(prescription && prescription.open);

  const setRow = (i, patch) => setRows(rows.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const body = {
        items: rows.map((r) => ({ medicineId: r.medicineId, quantity: Number(r.quantity), ...(r.prescribed ? { prescriptionId: r.prescribed.id } : {}) })),
        notes,
        ...(prescription ? { prescription: { visitId: prescription.visitId, type: prescription.type, ids: rows.filter((r) => r.prescribed).map((r) => r.prescribed.id) } } : {}),
        // For a prescription the server decides the billing from the visit.
        ...(mode === 'patient' ? { patientId, ...(visitId && !prescription ? { visitId } : {}) } : { customerName }),
        ...(paidHere ? { paymentMode } : {})
      };
      const res = await postWithAllergyCheck(confirm, '/pharmacy/sales', body, 'Dispense anyway');
      if (res.data.warning) toast(res.data.warning, 'error');
      else toast(`Dispensed - ${res.data.saleNo}`);
      onDone();
    } catch (err) {
      const message = err.response?.data?.message || 'Something went wrong';
      setError(message);
      toast(message, 'error');
      setSaving(false);
    }
  };

  return (
    <HmsModal
      wide
      title={prescription ? `Dispense - ${prescription.visitNo}` : 'New Pharmacy Sale'}
      onClose={onClose}
      footer={
        <>
          <span style={{ marginRight: 'auto', fontWeight: 700 }}>Total: {'₹'}{total}</span>
          <button className="btn btn-outline" type="button" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" type="submit" form="sale-form" disabled={saving || hasError}>{saving ? 'Dispensing...' : paidHere ? `Collect ₹${total} & Dispense` : 'Dispense'}</button>
        </>
      }
    >
      <form id="sale-form" onSubmit={submit} className="hms-form">
        {error && <div className="alert-error">{error}</div>}
        <div className="hms-grid">
          {!prescription && (
            <div className="span-2">
              <label>Customer</label>
              <Select value={mode} onChange={(e) => setMode(e.target.value)}>
                <option value="patient">Registered patient</option>
                <option value="walkin">Walk-in customer (cash sale)</option>
              </Select>
            </div>
          )}
          {mode === 'patient' ? (
            <>
              <div className="span-2">
                <label>Patient</label>
                {prescription
                  ? <div className="detail-field-value">{prescription.patientName}{prescription.patientCode ? ` (${prescription.patientCode})` : ''}</div>
                  : <PatientSelect required value={patientId} onChange={setPatientId} />}
              </div>
              {patientId && <div className="span-2"><AllergyBanner patientId={patientId} /></div>}
              {prescription && (
                <div className="span-2">
                  <label>Billing</label>
                  <div className="detail-field-value">
                    {prescription.type === 'OPD'
                      ? 'OPD - separate unpaid invoice; collect the payment in Billing'
                      : prescription.type === 'ER'
                        ? prescription.open ? 'Emergency - added to the case bill' : prescription.patientId ? 'Emergency (closed) - separate unpaid invoice' : 'Emergency (closed, unregistered) - cash sale'
                        : prescription.open ? 'IPD - added to the admission bill' : 'IPD (discharged) - separate unpaid invoice'}
                  </div>
                </div>
              )}
              {patientId && !prescription && (
                <div className="span-2">
                  <label>Bill to</label>
                  <Select value={visitId} onChange={(e) => setVisitId(e.target.value)}>
                    <option value="">Separate invoice</option>
                    {openVisits.map((v) => <option key={v.id} value={v.id}>Add to {v.type} visit {v.visitNo} ({v.status === 'Registered' ? 'Waiting' : v.status})</option>)}
                  </Select>
                </div>
              )}
            </>
          ) : (
            <div className="span-2">
              <label>Customer name</label>
              {prescription
                ? <div className="detail-field-value">{customerName} (not registered) - {prescription.open ? 'added to the emergency case bill' : 'cash sale'}</div>
                : <input required maxLength={80} value={customerName} onChange={(e) => setCustomerName(e.target.value)} />}
            </div>
          )}
        </div>

        <table className="table" style={{ marginTop: 14 }}>
          <thead>
            <tr><th>Medicine</th><th style={{ width: 90 }}>Qty</th><th style={{ width: 100 }}>Amount</th><th style={{ width: 40 }} /></tr>
          </thead>
          <tbody>
            {lines.map((l, i) => (
              <tr key={i}>
                <td>
                  <Select required value={l.medicineId} onChange={(e) => setRow(i, { medicineId: e.target.value })}>
                    <option value="">Select medicine</option>
                    {medicines.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}{m.strength ? ` ${m.strength}` : ''}{m.batchNo ? ` [${m.batchNo}]` : ''} - {'₹'}{m.price} ({m.stock} in stock)
                      </option>
                    ))}
                  </Select>
                  {l.prescribed && <div className="visit-sub">Prescribed: {l.prescribed.name} × {l.prescribed.quantity} · {schedule(l.prescribed)}</div>}
                  {l.tooMany && <div className="alert-error" style={{ marginTop: 4 }}>Only {l.medicine.stock} in stock</div>}
                </td>
                <td><input required type="number" min="1" step="1" value={l.quantity} onChange={(e) => setRow(i, { quantity: e.target.value })} /></td>
                <td>{'₹'}{l.amount}</td>
                <td>{rows.length > 1 && <button type="button" className="btn btn-danger-outline btn-sm" onClick={() => setRows(rows.filter((_, idx) => idx !== i))} aria-label="Remove row">&times;</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <button type="button" className="btn btn-outline btn-sm" style={{ marginTop: 8 }} onClick={() => setRows([...rows, { medicineId: '', quantity: 1 }])}>+ Add medicine</button>

        {paidHere && (
          <>
            <label style={{ marginTop: 14 }}>Payment type</label>
            <Select value={paymentMode} onChange={(e) => setPaymentMode(e.target.value)}>
              {PAYMENT_MODES.map((m) => <option key={m}>{m}</option>)}
            </Select>
          </>
        )}

        <label style={{ marginTop: 14 }}>Notes</label>
        <input maxLength={300} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional (e.g. prescribing doctor, instructions)" />
        {mode === 'walkin' && !prescription && <p className="hms-hint" style={{ marginTop: 10 }}>Walk-in sales are collected at the counter. Open the sale afterwards to print a receipt.</p>}
      </form>
    </HmsModal>
  );
}

function SaleDetail({ saleId, onClose, onChanged }) {
  const { user } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const [sale, setSale] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = () => api.get(`/pharmacy/sales/${saleId}`).then((res) => setSale(res.data)).catch(onClose);
  useEffect(() => { load(); }, [saleId]);
  if (!sale) return null;

  const receipt = () => printPdf(`/pharmacy/sales/${saleId}/receipt`).catch(() => toast('Could not print the receipt', 'error'));

  // Walk-in and already-paid sales need a refund, which the app doesn't do.
  const canReturn = ['admin', 'receptionist'].includes(user?.role) && sale.billing !== 'Cash' && sale.invoiceStatus !== 'Paid';
  const takeBack = async (item) => {
    if (!(await confirm({
      title: 'Return medicine',
      message: `Return ${item.name} × ${item.quantity} to stock and take it off the bill? Only do this if the patient has not taken it.`,
      confirmText: 'Return',
      focusCancel: true
    }))) return;
    setBusy(true);
    try {
      const res = await api.post(`/pharmacy/sales/${saleId}/return`, { medicineId: item.medicine });
      toast(res.data.message);
      await load();
      onChanged?.();
    } catch (err) {
      toast(err.response?.data?.message || 'Could not return the medicine', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <HmsModal
      title={`Sale ${sale.saleNo}`}
      badge={<span className={BILLING_BADGE[sale.billing]}>{BILLING_LABEL[sale.billing]}</span>}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-outline" onClick={onClose}>Close</button>
          {sale.billing === 'Cash' && ['admin', 'receptionist'].includes(user?.role) && <button className="btn btn-primary" onClick={receipt}>Print receipt</button>}
        </>
      }
    >
      <div className="hms-form">
        <div className="hms-grid">
          <div><label>Customer</label><div className="detail-field-value">{sale.patientName}{sale.patientCode ? ` (${sale.patientCode})` : ''}</div></div>
          <div><label>Dispensed</label><div className="detail-field-value">{formatDateTime(sale.createdAt)}{sale.dispensedByName ? ` · ${sale.dispensedByName}` : ''}</div></div>
          {sale.billing === 'Cash' && <div><label>Paid by</label><div className="detail-field-value">{sale.paymentMode || 'Cash'}</div></div>}
          {sale.visitNo && <div><label>Visit</label><div className="detail-field-value">{sale.visitNo}</div></div>}
          {sale.invoiceNo && <div><label>Invoice</label><div className="detail-field-value">{sale.invoiceNo} · {sale.invoiceStatus}</div></div>}
        </div>
        <table className="table" style={{ marginTop: 14 }}>
          <thead><tr><th>Medicine</th><th>Qty</th><th>Price</th><th>Amount</th>{canReturn && <th />}</tr></thead>
          <tbody>
            {sale.items.map((i) => (
              <tr key={i.medicine}>
                <td>{i.name}{i.returned > 0 && <div className="visit-sub">Returned to stock</div>}</td>
                <td>{i.quantity}</td>
                <td>{'₹'}{i.price}</td>
                <td>{i.returned > 0 ? <s>{'₹'}{i.amount}</s> : <>{'₹'}{i.amount}</>}</td>
                {canReturn && <td>{!i.returned && <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => takeBack(i)}>Return</button>}</td>}
              </tr>
            ))}
            <tr className="visit-total-row"><td colSpan="3">Total</td><td>{'₹'}{sale.total}</td>{canReturn && <td />}</tr>
          </tbody>
        </table>
        {sale.notes && <p className="hms-hint" style={{ marginTop: 10 }}>Notes: {sale.notes}</p>}
      </div>
    </HmsModal>
  );
}

export default function Pharmacy() {
  const { user } = useAuth();
  const canDispense = ['admin', 'receptionist'].includes(user?.role);

  const [sales, setSales] = useState([]);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [summary, setSummary] = useState({});
  const [stock, setStock] = useState({});
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState('All');
  const [newSale, setNewSale] = useState(false);
  const [openId, setOpenId] = useState(null);
  const [pending, setPending] = useState([]);
  const [dispense, setDispense] = useState(null);
  const [rxFilter, setRxFilter] = useState({ status: 'pending', type: '', date: '', search: '' });
  const setFilter = (key) => (e) => setRxFilter({ ...rxFilter, [key]: e.target.value });

  const billing = TABS.find((t) => t.label === tab)?.billing || '';
  const load = () =>
    Promise.all([
      api.get('/pharmacy/sales', { params: { page, limit: getPageSize(), ...(search.trim() ? { search: search.trim() } : {}), ...(billing ? { billing } : {}) } }),
      api.get('/pharmacy/summary'),
      api.get('/medicines/summary')
    ]).then(([list, sum, med]) => {
      setSales(list.data.data);
      setPages(list.data.pages);
      setTotal(list.data.total);
      setSummary(sum.data);
      setStock(med.data);
    });

  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [page, tab, search]);

  const loadPrescriptions = () => {
    const { status, type, date } = rxFilter;
    return api.get('/pharmacy/prescriptions', { params: { status, ...(type ? { type } : {}), ...(date ? { date } : {}) } }).then((res) => setPending(res.data));
  };
  useEffect(() => { loadPrescriptions(); }, [rxFilter.status, rxFilter.type, rxFilter.date]);

  const dispensedTab = rxFilter.status === 'dispensed';
  const term = rxFilter.search.trim().toLowerCase();
  const shownRx = pending.filter((v) => !term || [v.patientName, v.patientCode, v.patientMobile, v.doctorName, v.visitNo].some((t) => t?.toLowerCase().includes(term)));

  const change = (setter) => (value) => {
    setter(value);
    setPage(1);
  };

  const cards = [
    { label: "Today's Sales", value: summary.salesToday ?? 0, color: '#2a78d6', icon: '\u{1F9FE}' },
    { label: "Today's Sales Value", value: `₹${summary.revenueToday ?? 0}`, color: '#16a34a', icon: '\u{1F4B0}' },
    { label: 'Low / Out of Stock', value: (stock.low ?? 0) + (stock.out ?? 0), color: '#ca8a04', icon: '\u{26A0}\u{FE0F}' },
    { label: 'Expired Batches', value: stock.expired ?? 0, color: '#dc2626', icon: '\u{1F5D1}\u{FE0F}' }
  ];

  return (
    <div className="page">
      <Breadcrumb items={[{ label: 'Pharmacy' }]} />
      <div className="page-header">
        <div>
          <h2 className="page-title">Pharmacy</h2>
          <p className="page-subtitle">Dispense medicines to patients and bill them to a visit, an invoice or cash</p>
        </div>
        {canDispense && <button className="btn btn-primary" onClick={() => setNewSale(true)}>+ New Sale</button>}
      </div>

      <StatCards cards={cards} />

      <div className="mgmt-card" style={{ marginBottom: 16 }}>
        <h3 style={{ margin: '0 0 10px', fontSize: 15 }}>Doctor Prescriptions ({shownRx.length})</h3>
        <div className="hms-form">
          <div className="hms-grid-4">
            <div>
              <label>Status</label>
              <Select value={rxFilter.status} onChange={setFilter('status')}>
                <option value="pending">Pending</option>
                <option value="dispensed">Dispensed / Billed</option>
              </Select>
            </div>
            <div>
              <label>OPD / IPD / ER</label>
              <Select value={rxFilter.type} onChange={setFilter('type')}>
                <option value="">All</option>
                <option>OPD</option>
                <option>IPD</option>
                <option value="ER">Emergency</option>
              </Select>
            </div>
            <div>
              <label>Date</label>
              <DatePicker value={rxFilter.date} onChange={setFilter('date')} />
            </div>
            <div>
              <label>Patient / Doctor</label>
              <input placeholder="Name, mobile, patient ID..." value={rxFilter.search} onChange={setFilter('search')} />
            </div>
          </div>
        </div>
        <table className="table mgmt-table" style={{ marginTop: 12 }}>
          <thead>
            <tr><th>Visit No</th><th>Patient</th><th>Doctor</th><th>Medicines</th><th>Status</th>{canDispense && !dispensedTab && <th>Actions</th>}</tr>
          </thead>
          <tbody>
            {shownRx.map((v) => (
              <tr key={v.visitId}>
                <td>{v.visitNo}<div className="visit-sub">{formatDateTime(v.items[0]?.at)}</div></td>
                <td>{v.patientName}<div className="visit-sub">{v.patientCode}</div></td>
                <td>{v.doctorName || '-'}</td>
                <td>{v.items.map((i) => <div key={i.id}>{i.name} × {i.quantity}<div className="visit-sub">{schedule(i)}</div></div>)}</td>
                <td>
                  {dispensedTab
                    ? v.items.map((i) => (
                      <div key={i.id}>
                        <span className={i.returned ? 'badge badge-yellow' : 'badge badge-green'}>{i.returned ? 'Returned' : 'Dispensed'}</span>
                        {i.givenQuantity && (i.givenQuantity !== i.quantity || i.givenName !== i.name) && <div className="visit-sub">Given: {i.givenName} × {i.givenQuantity}</div>}
                        <div className="visit-sub">{i.saleNo} · {i.billing === 'Visit' ? 'Added to IPD bill' : i.billing === 'Emergency' ? 'Added to emergency bill' : `${i.invoiceNo} ${i.invoiceStatus}`}</div>
                      </div>
                    ))
                    : <span className="badge badge-yellow">Pending</span>}
                </td>
                {canDispense && !dispensedTab && <td className="action-cell"><button className="btn btn-sm btn-primary" onClick={() => setDispense(v)}>Dispense</button></td>}
              </tr>
            ))}
            {shownRx.length === 0 && <tr><td colSpan="6" className="empty-row">No prescriptions found</td></tr>}
          </tbody>
        </table>
      </div>

      <div className="mgmt-card">
        <div className="mgmt-toolbar">
          <div className="search-wrap">
            <input className="search-input" placeholder="Search By Patient, Sale No, Customer..." value={search} onChange={(e) => change(setSearch)(e.target.value)} />
            <span className="search-icon"><SearchIcon /></span>
          </div>
        </div>

        <div className="mgmt-tabs">
          {TABS.map((t) => (
            <button key={t.label} type="button" className={tab === t.label ? 'mgmt-tab active' : 'mgmt-tab'} onClick={() => change(setTab)(t.label)}>{t.label}</button>
          ))}
        </div>

        <table className="table mgmt-table">
          <thead>
            <tr><th>Sale No</th><th>Customer</th><th>Items</th><th>Total</th><th>Billing</th><th>Date</th><th>Actions</th></tr>
          </thead>
          <tbody>
            {sales.map((s) => (
              <tr key={s.id}>
                <td>{s.saleNo}</td>
                <td>{s.patientName}<div className="visit-sub">{s.patientCode}</div></td>
                <td>{s.items.length}</td>
                <td>{'₹'}{s.total}</td>
                <td><span className={BILLING_BADGE[s.billing]}>{BILLING_LABEL[s.billing]}</span>{s.billing === 'Cash' && <div className="visit-sub">{s.paymentMode || 'Cash'}</div>}</td>
                <td>{formatDateTime(s.createdAt)}</td>
                <td className="action-cell"><button className="btn btn-sm btn-outline" onClick={() => setOpenId(s.id)}>View</button></td>
              </tr>
            ))}
            {sales.length === 0 && <tr><td colSpan="7" className="empty-row">No Data</td></tr>}
          </tbody>
        </table>
        <Pagination page={page} pages={pages} total={total} onPageChange={setPage} />
      </div>

      {newSale && <SaleModal onClose={() => setNewSale(false)} onDone={() => { setNewSale(false); load(); }} />}
      {dispense && <SaleModal prescription={dispense} onClose={() => setDispense(null)} onDone={() => { setDispense(null); load(); loadPrescriptions(); }} />}
      {openId && <SaleDetail saleId={openId} onClose={() => setOpenId(null)} onChanged={load} />}
    </div>
  );
}
