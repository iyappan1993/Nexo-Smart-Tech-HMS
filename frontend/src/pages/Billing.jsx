import Select from '../components/Select.jsx';
import SearchIcon from '../components/SearchIcon.jsx';
import { useEffect, useState, useRef } from 'react';
import api from '../api/axios';
import { useToast } from '../context/ToastContext';
import { useAuth } from '../context/AuthContext';
import { formatDate } from '../utils/date';
import Pagination from '../components/Pagination';
import FilterDropdown from '../components/FilterDropdown';
import { getPageSize } from '../utils/pagination';
import Breadcrumb from '../components/Breadcrumb';
import HmsModal from '../components/HmsModal.jsx';
import { printPdf } from '../utils/printPdf';

const emptyItem = { description: '', amount: '', quantity: 1 };

// What an invoice item is charging for, read from its description.
const chargeType = (description = '') => {
  if (/^lab test/i.test(description)) return 'Lab Test';
  if (/^consultation/i.test(description)) return 'Doctor Consultation';
  if (/^bed /i.test(description)) return 'Bed Charges'; // before Medicine: bed lines also end in "x <number>"
  if (/^pharmacy/i.test(description) || / x \d+$/.test(description)) return 'Medicine';
  return 'Other Service';
};
const TYPE_BADGE = { 'Lab Test': 'badge-blue', 'Doctor Consultation': 'badge-green', Medicine: 'badge-yellow', 'Bed Charges': 'badge-gray', 'Other Service': 'badge-gray' };

function ChargeSummary({ invoice }) {
  const types = [...new Set(invoice.items.map((i) => chargeType(i.description)))];
  return (
    <>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 4 }}>
        {types.map((t) => <span key={t} className={`badge ${TYPE_BADGE[t]}`}>{t}</span>)}
      </div>
      <div className="visit-sub">{invoice.items.map((i) => i.description.replace(/^Lab Test - /i, '').replace(/Dr\. Dr\.\s*/g, 'Dr. ')).join(', ')}</div>
      {invoice.visitNo && <div className="visit-sub">{invoice.visitNo}{invoice.doctorName ? ` · Dr. ${invoice.doctorName.replace(/^Dr\.?\s*/i, '')}` : ''}</div>}
    </>
  );
}

// Money already in on a bill, from the insurer, the patient or their advance.
const receivedOn = (i) => (i.insurancePaid || 0) + (i.partPaid || 0) + (i.advanceUsed || 0);

// Discount or cancellation of an unpaid invoice; both need a reason.
function AdjustModal({ invoice, type, onClose, onDone }) {
  const toast = useToast();
  const [amount, setAmount] = useState(String(invoice.discount || ''));
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const discounting = type === 'discount';
  const gross = invoice.subtotal + (invoice.tax || 0);

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api.put(`/billing/${invoice.id}/${type}`, discounting ? { discount: Number(amount), reason } : { reason });
      toast(res.data.message);
      onDone();
    } catch (err) {
      toast(err.response?.data?.message || 'Something went wrong', 'error');
      setSaving(false);
    }
  };

  return (
    <HmsModal
      title={`${discounting ? 'Discount' : 'Cancel'} - ${invoice.invoiceNo}`}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-outline" onClick={onClose}>Back</button>
          <button type="submit" form="adjust-form" className={'btn ' + (discounting ? 'btn-primary' : 'btn-danger')} disabled={saving}>{discounting ? 'Apply discount' : 'Cancel invoice'}</button>
        </>
      }
    >
      <form id="adjust-form" className="hms-form" onSubmit={submit}>
        <p>{invoice.patientName} · <strong>₹{invoice.total.toFixed(2)}</strong></p>
        {receivedOn(invoice) > 0 && <p className="visit-sub">₹{receivedOn(invoice).toFixed(2)} has already been received, so that part cannot be discounted.</p>}
        {discounting && (
          <>
            <label>Discount (₹) on ₹{gross.toFixed(2)}</label>
            <input type="number" required min="0" max={Math.round((gross - receivedOn(invoice)) * 100) / 100} step="0.01" autoFocus value={amount} onChange={(e) => setAmount(e.target.value)} />
          </>
        )}
        <label style={{ marginTop: 10 }}>Reason</label>
        <input required={!discounting || Number(amount) > 0} maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} />
      </form>
    </HmsModal>
  );
}

// Pays part or all of a bill out of the advance the patient has already given.
function AdvanceModal({ invoice, onClose, onDone }) {
  const toast = useToast();
  const most = Math.min(invoice.advanceAvailable, invoice.payable);
  const [amount, setAmount] = useState(String(most));
  const [saving, setSaving] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api.post('/advances/apply', { patientId: invoice.patientId, invoiceId: invoice.id, amount: Number(amount) });
      toast(res.data.message);
      onDone();
    } catch (err) {
      toast(err.response?.data?.message || 'Something went wrong', 'error');
      setSaving(false);
    }
  };

  return (
    <HmsModal
      title={`Use advance - ${invoice.invoiceNo}`}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-outline" onClick={onClose}>Back</button>
          <button type="submit" form="advance-use-form" className="btn btn-primary" disabled={saving}>Use advance</button>
        </>
      }
    >
      <form id="advance-use-form" className="hms-form" onSubmit={submit}>
        <p>{invoice.patientName} · to pay <strong>₹{invoice.payable.toFixed(2)}</strong></p>
        <p className="visit-sub">Unused advance: ₹{invoice.advanceAvailable.toFixed(2)}. This cannot be undone.</p>
        <label>Amount (₹)</label>
        <input type="number" required min="0.01" max={most} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
      </form>
    </HmsModal>
  );
}

export default function Billing() {
  const toast = useToast();
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const [stats, setStats] = useState({ paid: 0, paidAmount: 0, unpaid: 0, unpaidAmount: 0 });
  const [adjust, setAdjust] = useState(null); // { invoice, type: 'discount' | 'cancel' }
  const [advancing, setAdvancing] = useState(null); // invoice being paid from the patient's advance
  const [invoices, setInvoices] = useState([]);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [patients, setPatients] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [patientId, setPatientId] = useState('');
  const [patientQuery, setPatientQuery] = useState('');
  const [items, setItems] = useState([{ ...emptyItem }]);
  const [discount, setDiscount] = useState('');
  const [tax, setTax] = useState('');
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const filterBtnRef = useRef(null);
  const formRef = useRef(null);
  const [paying, setPaying] = useState(null); // invoice awaiting a payment type
  const [savingPayment, setSavingPayment] = useState(false);

  const latest = useRef(0);
  const load = (q = search, p = page, status = filterStatus) => {
    const request = (latest.current += 1);
    api.get('/billing', {
      params: {
        ...(q ? { search: q } : {}),
        ...(status ? { status } : {}),
        page: p,
        limit: getPageSize()
      }
    }).then((res) => {
      if (request !== latest.current) return; // an older search answered late
      setInvoices(res.data.data || res.data);
      setPage(res.data.page || p);
      setPages(res.data.pages || 1);
      setTotal(res.data.total || 0);
      if (res.data.stats) setStats(res.data.stats);
    }).catch((err) => toast(err.response?.data?.message || 'Could not load the invoices', 'error'));
  };

  useEffect(() => {
    load();
    api.get('/patients').then((res) => {
      const patientList = res.data.data || res.data;
      setPatients(Array.isArray(patientList) ? patientList : []);
    });
  }, []);

  useEffect(() => {
    if (showForm) formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [showForm]);

  const updateItem = (idx, field, value) => {
    const next = [...items];
    next[idx][field] = value;
    setItems(next);
  };

  const patientOptions = (() => {
    const q = patientQuery.trim().toLowerCase();
    if (!q) return patients.slice(0, 50);
    return patients.filter((p) =>
      p.id === patientId ||
      p.name?.toLowerCase().includes(q) ||
      p.patientId?.toLowerCase().includes(q) ||
      p.primaryPhone?.includes(q)
    ).slice(0, 50);
  })();

  const addItem = () => setItems([...items, { ...emptyItem }]);
  const removeItem = (idx) => setItems(items.filter((_, i) => i !== idx));

  const subtotal = items.reduce((s, it) => s + (Number(it.amount || 0) * Number(it.quantity || 1)), 0);
  const taxAmount = Number(tax || 0);
  const discountAmount = Number(discount || 0);
  const invoiceTotal = Math.max(subtotal + taxAmount - discountAmount, 0);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!patientId) {
      setError('Please select a patient');
      return;
    }
    const itemsToSend = items.filter((it) => it.description.trim() || it.amount);
    // A half-filled row would otherwise be dropped from the bill without a word.
    if (itemsToSend.some((it) => !it.description.trim() || !(Number(it.amount) > 0))) {
      setError('Every item needs a description and an amount greater than zero');
      return;
    }
    if (discountAmount > subtotal + taxAmount) {
      setError('Discount cannot be more than the bill amount');
      return;
    }
    if (itemsToSend.length === 0) {
      setError('Please add at least one item');
      return;
    }
    try {
      await api.post('/billing', {
        patientId,
        items: itemsToSend.map((it) => ({
          description: it.description,
          amount: Number(it.amount) * Number(it.quantity || 1),
          quantity: Number(it.quantity || 1)
        })),
        discount: discountAmount,
        tax: taxAmount
      });
      setPatientId('');
      setPatientQuery('');
      setItems([{ ...emptyItem }]);
      setDiscount('');
      setTax('');
      setShowForm(false);
      load('', 1, '');
      toast('Invoice created successfully');
    } catch (err) {
      const message = err.response?.data?.message || 'Failed to create invoice';
      setError(message);
      toast(message, 'error');
    }
  };

  const markPaid = async (paymentMode) => {
    setSavingPayment(true);
    try {
      // With a claim still open only the patient's share is taken; the bill stays unpaid for the insurer's part.
      const share = !!paying.openClaimNo;
      await api.put(`/billing/${paying.id}/${share ? 'pay-share' : 'pay'}`, { paymentMode });
      setPaying(null);
      load(search, page, filterStatus);
      toast(share ? `Patient's share received (${paymentMode})` : `Invoice marked as paid (${paymentMode})`);
    } catch (err) {
      toast(err.response?.data?.message || 'Failed to update invoice', 'error');
    } finally {
      setSavingPayment(false);
    }
  };

  const printInvoice = (inv) => printPdf(`/billing/${inv.id}/pdf`)
    .catch((err) => toast(err.response?.data?.message || 'Failed to print invoice', 'error'));

  const handleSearch = (e) => {
    const q = e.target.value;
    setSearch(q);
    load(q, 1, filterStatus);
  };

  const applyFilters = () => load(search, 1, filterStatus);
  const clearFilters = () => {
    setFilterStatus('');
    load(search, 1, '');
  };


  return (
    <div className="page">
      <Breadcrumb items={[{ label: 'Billing' }]} />
      <div className="page-header">
        <div>
          <h2 className="page-title">Billing</h2>
          <p className="page-subtitle">Generate and track patient invoices</p>
        </div>
        <button className="btn btn-primary" onClick={() => setShowForm((s) => !s)}>
          {showForm ? 'Close' : '+ New Invoice'}
        </button>
      </div>

      {/* DASHBOARD STATS */}
      {!showForm && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '16px', marginBottom: '24px' }}>
          <div style={{ background: '#f0f9ff', padding: '16px', borderRadius: '8px', border: '1px solid #bae6fd' }}>
            <p style={{ fontSize: '12px', color: '#0369a1', fontWeight: '600', marginBottom: '4px' }}>Total Invoices</p>
            <p style={{ fontSize: '24px', fontWeight: 'bold', color: '#1e40af' }}>{total}</p>
          </div>
          <div style={{ background: '#dcfce7', padding: '16px', borderRadius: '8px', border: '1px solid #86efac' }}>
            <p style={{ fontSize: '12px', color: '#166534', fontWeight: '600', marginBottom: '4px' }}>Paid</p>
            <p style={{ fontSize: '24px', fontWeight: 'bold', color: '#15803d' }}>{stats.paid}</p>
          </div>
          <div style={{ background: '#fee2e2', padding: '16px', borderRadius: '8px', border: '1px solid #fca5a5' }}>
            <p style={{ fontSize: '12px', color: '#991b1b', fontWeight: '600', marginBottom: '4px' }}>Unpaid</p>
            <p style={{ fontSize: '24px', fontWeight: 'bold', color: '#dc2626' }}>{stats.unpaid}</p>
            <p className="visit-sub">₹{stats.unpaidAmount} due</p>
          </div>
          <div style={{ background: '#fef3c7', padding: '16px', borderRadius: '8px', border: '1px solid #fcd34d' }}>
            <p style={{ fontSize: '12px', color: '#92400e', fontWeight: '600', marginBottom: '4px' }}>Revenue (Paid)</p>
            <p style={{ fontSize: '24px', fontWeight: 'bold', color: '#b45309' }}>₹{stats.paidAmount}</p>
          </div>
        </div>
      )}

      {showForm && (
        <form ref={formRef} className="card-form" onSubmit={handleSubmit}>
          {error && <div className="alert-error">{error}</div>}

          <div className="form-grid">
            <div className="span-2">
              <label>Patient</label>
              <div style={{ position: 'relative' }}>
                <input
                  value={patientQuery}
                  onChange={(e) => setPatientQuery(e.target.value)}
                  placeholder="Search by name, mobile or patient ID..."
                  style={{ width: '100%', paddingRight: '34px' }}
                />
                <span style={{ position: 'absolute', right: '12px', top: '50%', transform: 'translateY(-50%)', color: '#9ca3af', pointerEvents: 'none' }}><SearchIcon /></span>
              </div>
              <Select required value={patientId} onChange={(e) => setPatientId(e.target.value)} style={{ marginTop: '8px' }}>
                <option value="">{patientQuery.trim() ? `Select patient (${patientOptions.length} found)` : 'Select patient'}</option>
                {patientOptions.map((p) => (
                  <option key={p.id} value={p.id}>{p.name} - {p.patientId}</option>
                ))}
              </Select>
            </div>
          </div>

          <label style={{ marginTop: '20px', marginBottom: '12px', fontWeight: 'bold' }}>Invoice Items</label>
          <div style={{ marginBottom: '16px', overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: '#f3f4f6', borderBottom: '1px solid #e5e7eb' }}>
                  <th style={{ padding: '8px', textAlign: 'left', fontSize: '13px', fontWeight: '600' }}>Description</th>
                  <th style={{ padding: '8px', textAlign: 'center', fontSize: '13px', fontWeight: '600', width: '80px' }}>Qty</th>
                  <th style={{ padding: '8px', textAlign: 'right', fontSize: '13px', fontWeight: '600', width: '100px' }}>Unit price</th>
                  <th style={{ padding: '8px', textAlign: 'right', fontSize: '13px', fontWeight: '600', width: '100px' }}>Total</th>
                  <th style={{ padding: '8px', textAlign: 'center', width: '40px' }}></th>
                </tr>
              </thead>
              <tbody>
                {items.map((it, idx) => (
                  <tr key={idx} style={{ borderBottom: '1px solid #e5e7eb' }}>
                    <td style={{ padding: '8px' }}><input placeholder="Description" value={it.description} onChange={(e) => updateItem(idx, 'description', e.target.value)} style={{ width: '100%', padding: '6px', border: '1px solid #d1d5db', borderRadius: '4px' }} /></td>
                    <td style={{ padding: '8px', textAlign: 'center' }}><input type="number" min="1" value={it.quantity} onChange={(e) => updateItem(idx, 'quantity', e.target.value)} style={{ width: '60px', padding: '6px', border: '1px solid #d1d5db', borderRadius: '4px', textAlign: 'center' }} /></td>
                    <td style={{ padding: '8px', textAlign: 'right' }}><input placeholder="0" type="number" min="0" step="0.01" value={it.amount} onChange={(e) => updateItem(idx, 'amount', e.target.value)} style={{ width: '90px', padding: '6px', border: '1px solid #d1d5db', borderRadius: '4px', textAlign: 'right' }} /></td>
                    <td style={{ padding: '8px', textAlign: 'right', fontWeight: '600' }}>₹{(Number(it.amount || 0) * Number(it.quantity || 1)).toFixed(2)}</td>
                    <td style={{ padding: '8px', textAlign: 'center' }}>{items.length > 1 && <button type="button" className="btn btn-danger-outline btn-sm" onClick={() => removeItem(idx)}>✕</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button type="button" className="btn btn-outline btn-sm" onClick={addItem} style={{ marginBottom: '20px' }}>+ Add Item</button>

          <div className="form-grid">
            <div>
              <label>Discount (₹)</label>
              <input type="number" min="0" step="0.01" value={discount} onChange={(e) => setDiscount(e.target.value)} />
            </div>
            <div>
              <label>Tax (₹)</label>
              <input type="number" min="0" step="0.01" value={tax} onChange={(e) => setTax(e.target.value)} />
            </div>
          </div>

          <div className="invoice-summary" style={{ marginTop: '20px', padding: '16px', background: '#f9fafb', borderRadius: '8px', border: '1px solid #e5e7eb' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
              <span>Subtotal:</span>
              <span style={{ fontWeight: '600' }}>₹{subtotal.toFixed(2)}</span>
            </div>
            {taxAmount > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
                <span>Tax:</span>
                <span style={{ fontWeight: '600' }}>₹{taxAmount.toFixed(2)}</span>
              </div>
            )}
            {discountAmount > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '12px' }}>
                <span>Discount:</span>
                <span style={{ fontWeight: '600' }}>-₹{discountAmount.toFixed(2)}</span>
              </div>
            )}
            <div className="invoice-total" style={{ display: 'flex', justifyContent: 'space-between', fontSize: '16px', fontWeight: 'bold', color: '#fff', background: '#1a4d7a', padding: '12px', borderRadius: '4px' }}>
              <span>Total:</span>
              <span>₹{invoiceTotal.toFixed(2)}</span>
            </div>
          </div>

          <button className="btn btn-primary" type="submit" style={{ marginTop: '20px' }}>Create Invoice</button>
        </form>
      )}

      {!showForm && (
        <>
          <div className="mgmt-toolbar">
            <div className="search-wrap">
              <input
                className="search-input"
                placeholder="Search by invoice no, patient, mobile or visit no..."
                value={search}
                onChange={handleSearch}
              />
              <span className="search-icon"><SearchIcon /></span>
            </div>
            <div className="mgmt-filter-wrap">
              <button ref={filterBtnRef} type="button" className={'mgmt-filter-btn' + (showFilters ? ' active' : '')} onClick={() => setShowFilters((s) => !s)}>
                ▼ Filter
              </button>
              <FilterDropdown open={showFilters} anchorRef={filterBtnRef} onClose={() => setShowFilters(false)} onReset={clearFilters} onApply={applyFilters}>
                <div className="mgmt-filter-field">
                  <label>Status</label>
                  <Select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)}>
                    <option value="">All Status</option>
                    <option>Paid</option>
                    <option>Unpaid</option>
                    <option>Pending</option>
                    <option>Overdue</option>
                    <option>Cancelled</option>
                  </Select>
                </div>
              </FilterDropdown>
            </div>
          </div>

          <table className="table">
            <thead>
              <tr>
                <th>Invoice No</th>
                <th>Patient / Charge For</th>
                <th>Subtotal</th>
                <th>Discount</th>
                <th>Total</th>
                <th>Status</th>
                <th>Date</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {invoices.map((inv) => (
                <tr key={inv.id}>
                  <td><strong>{inv.invoiceNo}</strong></td>
                  <td>{inv.patientName}<ChargeSummary invoice={inv} /></td>
                  <td>₹{inv.subtotal.toFixed(2)}</td>
                  <td>₹{inv.discount.toFixed(2)}</td>
                  <td style={{ fontWeight: 'bold', color: '#1a4d7a' }}>₹{inv.total.toFixed(2)}</td>
                  <td>
                    <span className={`badge ${inv.status === 'Paid' ? 'badge-green' : inv.status === 'Pending' ? 'badge-yellow' : inv.status === 'Overdue' ? 'badge-red' : inv.status === 'Cancelled' ? 'badge-gray' : 'badge-orange'}`}>
                      {inv.status}
                    </span>
                    {inv.paymentMode && <div className="visit-sub">{inv.paymentMode}{inv.paidByName ? ` · ${inv.paidByName}` : ''}</div>}
                    {inv.openClaimNo && <div className="visit-sub">Claim {inv.openClaimNo} in progress</div>}
                    {inv.partPaid > 0 && <div className="visit-sub">Patient paid ₹{inv.partPaid.toFixed(2)}</div>}
                    {inv.advanceUsed > 0 && <div className="visit-sub">From advance ₹{inv.advanceUsed.toFixed(2)}</div>}
                    {inv.insurancePaid > 0 && <div className="visit-sub">Insurance paid ₹{inv.insurancePaid.toFixed(2)}</div>}
                    {inv.awaitingInsurer > 0 && <div className="visit-sub">Awaiting insurer ₹{inv.awaitingInsurer.toFixed(2)}</div>}
                    {inv.balance > inv.awaitingInsurer && inv.balance < inv.total && <div className="visit-sub">Balance ₹{inv.balance.toFixed(2)}</div>}
                    {inv.discount > 0 && inv.discountReason && <div className="visit-sub">Discount: {inv.discountReason}</div>}
                    {inv.status === 'Cancelled' && inv.cancelReason && <div className="visit-sub">{inv.cancelReason}</div>}
                  </td>
                  <td>{formatDate(inv.createdAt)}</td>
                  <td className="action-cell">
                    {inv.status !== 'Paid' && inv.status !== 'Cancelled' && !inv.openClaimNo && (
                      <button className="btn btn-sm btn-primary" onClick={() => setPaying(inv)}>Mark Paid</button>
                    )}
                    {inv.awaitingInsurer > 0 && inv.patientDue > 0 && (
                      <button className="btn btn-sm btn-primary" onClick={() => setPaying(inv)}>Collect ₹{inv.patientDue.toFixed(2)}</button>
                    )}
                    {inv.payable > 0 && inv.advanceAvailable > 0 && (
                      <button className="btn btn-sm btn-outline" onClick={() => setAdvancing(inv)}>Use advance</button>
                    )}
                    {isAdmin && inv.status !== 'Paid' && inv.status !== 'Cancelled' && !inv.openClaimNo && (
                      <>
                        <button className="btn btn-sm btn-outline" onClick={() => setAdjust({ invoice: inv, type: 'discount' })}>Discount</button>
                        {!(receivedOn(inv) > 0) && <button className="btn btn-sm btn-danger-outline" onClick={() => setAdjust({ invoice: inv, type: 'cancel' })}>Cancel</button>}
                      </>
                    )}
                    <button className="btn btn-sm btn-outline" onClick={() => printInvoice(inv)}>Print</button>
                  </td>
                </tr>
              ))}
              {invoices.length === 0 && (
                <tr><td colSpan="8" className="empty-row">No invoices found</td></tr>
              )}
            </tbody>
          </table>

          {paying && (
            <HmsModal
              title={`${paying.openClaimNo ? "Patient's share" : 'Payment'} - ${paying.invoiceNo}`}
              onClose={() => setPaying(null)}
              footer={<button type="button" className="btn btn-outline" onClick={() => setPaying(null)}>Cancel</button>}
            >
              <p>{paying.patientName} · <strong>₹{paying.patientDue.toFixed(2)}</strong></p>
              {paying.patientDue < paying.total && (
                <p className="visit-sub">
                  Bill ₹{paying.total.toFixed(2)}
                  {paying.partPaid > 0 ? `, patient paid ₹${paying.partPaid.toFixed(2)}` : ''}
                  {paying.advanceUsed > 0 ? `, from advance ₹${paying.advanceUsed.toFixed(2)}` : ''}
                  {paying.insurancePaid > 0 ? `, insurance paid ₹${paying.insurancePaid.toFixed(2)}` : ''}
                  {paying.awaitingInsurer > 0 ? `, awaiting insurer ₹${paying.awaitingInsurer.toFixed(2)}` : ''}
                </p>
              )}
              {paying.advanceAvailable > 0 && <p className="visit-sub">This patient has ₹{paying.advanceAvailable.toFixed(2)} unused advance. Use it first if they do not want to pay again.</p>}
              <label>How was it paid?</label>
              <div style={{ display: 'flex', gap: 10, marginTop: 8 }}>
                {['Cash', 'Card', 'UPI'].map((mode) => (
                  <button type="button" key={mode} className="btn btn-primary" disabled={savingPayment} onClick={() => markPaid(mode)}>{mode}</button>
                ))}
              </div>
            </HmsModal>
          )}

          {advancing && (
            <AdvanceModal invoice={advancing} onClose={() => setAdvancing(null)} onDone={() => { setAdvancing(null); load(search, page, filterStatus); }} />
          )}

          {adjust && (
            <AdjustModal {...adjust} onClose={() => setAdjust(null)} onDone={() => { setAdjust(null); load(search, page, filterStatus); }} />
          )}

          <Pagination page={page} pages={pages} total={total} onPageChange={(p) => load(search, p, filterStatus)} />
        </>
      )}
    </div>
  );
}
