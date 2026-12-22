import { useEffect, useState } from 'react';
import SearchIcon from '../components/SearchIcon.jsx';
import Select from '../components/Select.jsx';
import HmsModal from '../components/HmsModal.jsx';
import Pagination from '../components/Pagination';
import PatientSelect from '../components/PatientSelect';
import StatCards from '../components/StatCards';
import Breadcrumb from '../components/Breadcrumb';
import api from '../api/axios';
import { useToast } from '../context/ToastContext';
import { useConfirm } from '../context/ConfirmContext';
import { getPageSize } from '../utils/pagination';
import { formatDate, formatDateTime } from '../utils/date';

const TABS = ['All', 'Pre-Authorisation', 'Submitted', 'Approved', 'Rejected', 'Settled'];
const STATUS_BADGE = {
  'Pre-Authorisation': 'badge badge-yellow',
  Submitted: 'badge badge-blue',
  Approved: 'badge badge-green',
  Rejected: 'badge badge-red',
  Settled: 'badge badge-gray'
};

const rupees = (n) => (n === null || n === undefined ? '-' : `₹${n.toFixed(2)}`);
const errorText = (err) => err.response?.data?.message || 'Something went wrong';

// Raises a new claim, or corrects one that has not been submitted yet.
function ClaimForm({ claim, onClose, onDone }) {
  const toast = useToast();
  const [patientId, setPatientId] = useState(claim?.patientId || '');
  const [invoices, setInvoices] = useState([]);
  const [invoiceId, setInvoiceId] = useState(claim?.invoiceId || '');
  const [form, setForm] = useState({
    insurer: claim?.insurer || '',
    tpa: claim?.tpa || '',
    policyNo: claim?.policyNo || '',
    preAuthNo: claim?.preAuthNo || '',
    claimedAmount: claim?.claimedAmount ?? '',
    notes: claim?.notes || ''
  });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  useEffect(() => {
    if (claim || !patientId) return undefined;
    let current = true; // the patient may be changed again before this answers
    api.get('/claims/invoices', { params: { patientId } })
      .then((res) => { if (current) setInvoices(res.data); })
      .catch((err) => toast(errorText(err), 'error'));
    return () => { current = false; };
  }, [patientId]);

  const invoice = invoices.find((i) => i.id === invoiceId);
  const limit = claim ? claim.invoiceBalance : invoice?.balance;

  const choosePatient = (id) => {
    setPatientId(id);
    setInvoices([]);
    setInvoiceId('');
    setForm((f) => ({ ...f, claimedAmount: '' }));
  };
  const chooseInvoice = (e) => {
    setInvoiceId(e.target.value);
    const picked = invoices.find((i) => i.id === e.target.value);
    setForm((f) => ({ ...f, claimedAmount: picked ? picked.balance : '' }));
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!form.insurer.trim() && !form.tpa.trim()) {
      setError('Enter the insurer or the TPA');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const body = { ...form, claimedAmount: Number(form.claimedAmount) };
      if (claim) await api.put(`/claims/${claim.id}`, body);
      else await api.post('/claims', { ...body, patientId, invoiceId });
      toast(claim ? 'Claim updated' : 'Claim created');
      onDone();
    } catch (err) {
      setError(errorText(err));
      toast(errorText(err), 'error');
      setSaving(false);
    }
  };

  return (
    <HmsModal
      wide
      title={claim ? `Edit Claim - ${claim.claimNo}` : 'New Insurance Claim'}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-outline" type="button" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" type="submit" form="claim-form" disabled={saving}>{saving ? 'Saving...' : 'Save'}</button>
        </>
      }
    >
      <form id="claim-form" onSubmit={submit} className="hms-form">
        {error && <div className="alert-error">{error}</div>}
        <div className="hms-grid">
          <div className="span-2">
            <label>Patient</label>
            {claim
              ? <input disabled readOnly value={`${claim.patientName} (${claim.patientCode})`} />
              : <PatientSelect required value={patientId} onChange={choosePatient} />}
          </div>
          <div className="span-2">
            <label>Invoice</label>
            {claim ? (
              <input disabled readOnly value={`${claim.invoiceNo} · ${rupees(claim.invoiceTotal)}`} />
            ) : (
              <Select required value={invoiceId} onChange={chooseInvoice} disabled={!patientId}>
                <option value="">{patientId ? `Select invoice (${invoices.length} unpaid)` : 'Select a patient first'}</option>
                {invoices.map((i) => (
                  <option key={i.id} value={i.id}>{`${i.invoiceNo} · ${rupees(i.balance)} · ${formatDate(i.createdAt)}`}</option>
                ))}
              </Select>
            )}
            {invoice && <p className="hms-hint" style={{ margin: '6px 0 0' }}>{invoice.what}</p>}
          </div>
          <div>
            <label>Insurer</label>
            <input maxLength={100} value={form.insurer} onChange={set('insurer')} placeholder="Insurance company" />
          </div>
          <div>
            <label>TPA</label>
            <input maxLength={100} value={form.tpa} onChange={set('tpa')} placeholder="Third party administrator" />
          </div>
          <div>
            <label>Policy Number</label>
            <input required maxLength={50} value={form.policyNo} onChange={set('policyNo')} />
          </div>
          <div>
            <label>Pre-Authorisation Number</label>
            <input maxLength={50} value={form.preAuthNo} onChange={set('preAuthNo')} placeholder="If already given" />
          </div>
          <div>
            <label>Claimed Amount ({'₹'})</label>
            <input type="number" required min="0.01" max={limit} step="0.01" value={form.claimedAmount} onChange={set('claimedAmount')} />
          </div>
          <div className="span-2">
            <label>Notes</label>
            <textarea rows={3} maxLength={1000} value={form.notes} onChange={set('notes')} />
          </div>
        </div>
      </form>
    </HmsModal>
  );
}

function ClaimDetail({ claimId, onClose, onChanged, onEdit }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [c, setC] = useState(null);
  const [approved, setApproved] = useState('');
  const [settled, setSettled] = useState('');
  const [reference, setReference] = useState('');
  const [preAuthNo, setPreAuthNo] = useState('');
  const [reason, setReason] = useState('');
  const [mode, setMode] = useState('Cash');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const show = (data) => {
    setC(data);
    setPreAuthNo(data.preAuthNo || '');
    setApproved(data.claimedAmount);
    setSettled(data.approvedAmount ?? '');
  };

  useEffect(() => {
    api.get(`/claims/${claimId}`).then((res) => show(res.data)).catch(() => {
      toast('Could not load this claim', 'error');
      onClose();
    });
  }, [claimId]);
  if (!c) return null;

  const active = ['Pre-Authorisation', 'Submitted', 'Approved'].includes(c.status);

  const act = async (action, body, success) => {
    setBusy(true);
    setError('');
    try {
      const res = await api.post(`/claims/${c.id}/${action}`, body);
      show(res.data);
      toast(success);
      onChanged();
    } catch (err) {
      setError(errorText(err));
      toast(errorText(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  // The patient pays their share as soon as the insurer approves; the bill is closed when the insurer pays.
  const share = c.status === 'Approved' ? c.patientDue : 0;
  const collect = async () => {
    const message = `Record ${rupees(share)} received from ${c.patientName} by ${mode}? This cannot be undone.`;
    if (!(await confirm({ title: "Collect Patient's Share", message, confirmText: 'Record', variant: 'primary' }))) return;
    setBusy(true);
    setError('');
    try {
      await api.put(`/billing/${c.invoiceId}/pay-share`, { paymentMode: mode });
      show((await api.get(`/claims/${c.id}`)).data);
      toast("Patient's share received");
      onChanged();
    } catch (err) {
      setError(errorText(err));
      toast(errorText(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const reject = () => {
    if (!reason.trim()) {
      setError('Please give the rejection reason');
      return;
    }
    act('reject', { reason }, 'Claim rejected');
  };

  const settle = async () => {
    const amount = Number(settled);
    if (!(amount > 0)) {
      setError('Settled amount must be greater than zero');
      return;
    }
    const rest = Math.round((c.invoiceBalance - amount) * 100) / 100;
    const message = rest > 0
      ? `Record ${rupees(amount)} received? The patient will still owe ${rupees(rest)} on ${c.invoiceNo}. This cannot be undone.`
      : `Record ${rupees(amount)} received? ${c.invoiceNo} will be marked Paid. This cannot be undone.`;
    if (!(await confirm({ title: 'Record Settlement', message, confirmText: 'Record', variant: 'primary' }))) return;
    act('settle', { settledAmount: amount, settlementRef: reference }, 'Settlement recorded');
  };

  const footer = (
    <>
      {active && <button className="btn btn-danger-outline" disabled={busy} onClick={reject} style={{ marginRight: 'auto' }}>Reject Claim</button>}
      <button className="btn btn-outline" onClick={onClose}>Close</button>
      {c.status === 'Pre-Authorisation' && (
        <>
          <button className="btn btn-outline" onClick={() => onEdit(c)}>Edit</button>
          <button className="btn btn-primary" disabled={busy} onClick={() => act('submit', { preAuthNo }, 'Claim submitted')}>Mark Submitted</button>
        </>
      )}
      {c.status === 'Submitted' && (
        <button className="btn btn-primary" disabled={busy} onClick={() => act('approve', { approvedAmount: Number(approved) }, 'Claim approved')}>Approve</button>
      )}
      {c.status === 'Approved' && <button className="btn btn-primary" disabled={busy} onClick={settle}>Record Settlement</button>}
    </>
  );

  return (
    <HmsModal
      drawer
      title={`Claim · ${c.claimNo}`}
      badge={<span className={STATUS_BADGE[c.status]}>{c.status}</span>}
      onClose={onClose}
      footer={footer}
    >
      <div className="appt-detail-body" style={{ padding: 0 }}>
        <div className="appt-detail-sidebar">
          <div className="appt-detail-name">{c.patientName}</div>
          <div className="appt-detail-field"><label>Patient ID</label><span>{c.patientCode || '-'}</span></div>
          <div className="appt-detail-field"><label>Phone Number</label><span>{c.patientMobile || '-'}</span></div>
          <div className="appt-detail-field"><label>Insurer</label><span>{c.insurer || '-'}</span></div>
          <div className="appt-detail-field"><label>TPA</label><span>{c.tpa || '-'}</span></div>
          <div className="appt-detail-field"><label>Policy Number</label><span>{c.policyNo}</span></div>
          <div className="appt-detail-field"><label>Pre-Auth Number</label><span>{c.preAuthNo || '-'}</span></div>
          <div className="appt-detail-field"><label>Invoice</label><span>{c.invoiceNo} · {c.invoiceStatus}</span></div>
          <div className="appt-detail-field"><label>Raised On</label><span>{formatDate(c.createdAt)}</span></div>
        </div>

        <div className="appt-detail-main">
          {error && <div className="alert-error">{error}</div>}

          <div className="appt-detail-section">
            <div className="appt-detail-section-header">Amounts</div>
            <div className="visit-section-body hms-form">
              <div className="hms-grid">
                <div><label>Invoice Total</label><input disabled readOnly value={rupees(c.invoiceTotal)} /></div>
                <div><label>Patient Still Owes</label><input disabled readOnly value={rupees(c.patientDue)} /></div>
                <div><label>Patient Has Paid</label><input disabled readOnly value={rupees(c.patientPaid)} /></div>
                <div><label>Claimed</label><input disabled readOnly value={rupees(c.claimedAmount)} /></div>
                <div><label>Approved</label><input disabled readOnly value={rupees(c.approvedAmount)} /></div>
                <div><label>Settled</label><input disabled readOnly value={rupees(c.settledAmount)} /></div>
                <div><label>Payment Reference</label><input disabled readOnly value={c.settlementRef || '-'} /></div>
              </div>
            </div>
          </div>

          {share > 0 && (
            <div className="appt-detail-section">
              <div className="appt-detail-section-header">Patient's Share</div>
              <div className="visit-section-body hms-form">
                <div className="hms-grid">
                  <div>
                    <label>Payment Type</label>
                    <Select value={mode} onChange={(e) => setMode(e.target.value)}>
                      {['Cash', 'Card', 'UPI'].map((m) => <option key={m}>{m}</option>)}
                    </Select>
                  </div>
                  <div>
                    <label>Amount</label>
                    <button type="button" className="btn btn-primary" disabled={busy} onClick={collect}>Collect {rupees(share)}</button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {active && (
            <div className="appt-detail-section">
              <div className="appt-detail-section-header">Next Step</div>
              <div className="visit-section-body hms-form">
                <div className="hms-grid">
                  {c.status === 'Pre-Authorisation' && (
                    <div>
                      <label>Pre-Authorisation Number</label>
                      <input maxLength={50} value={preAuthNo} onChange={(e) => setPreAuthNo(e.target.value)} />
                    </div>
                  )}
                  {c.status === 'Submitted' && (
                    <div>
                      <label>Approved Amount ({'₹'})</label>
                      <input type="number" min="0.01" max={c.claimedAmount} step="0.01" value={approved} onChange={(e) => setApproved(e.target.value)} />
                    </div>
                  )}
                  {c.status === 'Approved' && (
                    <>
                      <div>
                        <label>Settled Amount ({'₹'})</label>
                        <input type="number" min="0.01" max={c.approvedAmount} step="0.01" value={settled} onChange={(e) => setSettled(e.target.value)} />
                      </div>
                      <div>
                        <label>Payment Reference (UTR / cheque no)</label>
                        <input maxLength={60} value={reference} onChange={(e) => setReference(e.target.value)} />
                      </div>
                    </>
                  )}
                  <div className="span-2">
                    <label>Rejection Reason (only if rejecting)</label>
                    <input maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. policy lapsed, or patient is paying the bill" />
                  </div>
                </div>
              </div>
            </div>
          )}

          {(c.rejectionReason || c.notes) && (
            <div className="appt-detail-section">
              <div className="appt-detail-section-header">Remarks</div>
              <div className="visit-section-body">
                {c.rejectionReason && <p><strong>Rejected:</strong> {c.rejectionReason}</p>}
                {c.notes && <p>{c.notes}</p>}
              </div>
            </div>
          )}

          <div className="appt-detail-section">
            <div className="appt-detail-section-header">History</div>
            <div className="visit-section-body">
              {c.history.map((h) => (
                <div key={h.status}>
                  <strong>{h.status}</strong>
                  <div className="visit-sub">{formatDateTime(h.at)}{h.byName ? ` · ${h.byName}` : ''}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </HmsModal>
  );
}

export default function Claims() {
  const toast = useToast();
  const [claims, setClaims] = useState([]);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [summary, setSummary] = useState({});
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState('All');
  const [openId, setOpenId] = useState(null);
  const [editing, setEditing] = useState(null); // null | 'new' | claim
  const [version, setVersion] = useState(0); // bumped after a change so the list and counts reload

  useEffect(() => {
    let current = true; // an older search can answer late
    const t = setTimeout(() => {
      Promise.all([
        api.get('/claims', {
          params: {
            page,
            limit: getPageSize(),
            ...(search.trim() ? { search: search.trim() } : {}),
            ...(tab !== 'All' ? { status: tab } : {})
          }
        }),
        api.get('/claims/summary')
      ]).then(([list, sum]) => {
        if (!current) return;
        setClaims(list.data.data);
        setPages(list.data.pages);
        setTotal(list.data.total);
        setSummary(sum.data);
      }).catch((err) => toast(errorText(err), 'error'));
    }, 250);
    return () => { current = false; clearTimeout(t); };
  }, [page, tab, search, version]);

  const reload = () => setVersion((v) => v + 1);
  const change = (setter) => (value) => {
    setter(value);
    setPage(1);
  };

  const count = (status) => summary.byStatus?.[status]?.count ?? 0;
  const cards = [
    { label: 'Pre-Authorisation', value: count('Pre-Authorisation'), color: '#ca8a04', icon: '\u{1F4DD}' },
    { label: 'Submitted', value: count('Submitted'), color: '#2a78d6', icon: '\u{1F4E4}' },
    { label: 'Awaiting Payment', value: count('Approved'), color: '#16a34a', icon: '\u{23F3}' },
    { label: 'Rejected', value: count('Rejected'), color: '#dc2626', icon: '\u{26D4}' },
    { label: 'Settled', value: count('Settled'), color: '#7c3aed', icon: '\u{2705}' }
  ];

  return (
    <div className="page">
      <Breadcrumb items={[{ label: 'Insurance Claims' }]} />
      <div className="page-header">
        <div>
          <h2 className="page-title">Insurance Claims</h2>
          <p className="page-subtitle">Insurer and TPA claims against patient invoices</p>
        </div>
        <button className="btn btn-primary" onClick={() => setEditing('new')}>+ New Claim</button>
      </div>

      <StatCards cards={cards} />

      <div className="mgmt-card">
        <div className="mgmt-toolbar">
          <div className="search-wrap">
            <input className="search-input" placeholder="Search by patient, claim no, invoice no, policy, insurer..." value={search} onChange={(e) => change(setSearch)(e.target.value)} />
            <span className="search-icon"><SearchIcon /></span>
          </div>
        </div>

        <div className="mgmt-tabs">
          {TABS.map((t) => (
            <button key={t} type="button" className={tab === t ? 'mgmt-tab active' : 'mgmt-tab'} onClick={() => change(setTab)(t)}>{t}</button>
          ))}
        </div>

        <table className="table mgmt-table">
          <thead>
            <tr><th>Claim</th><th>Patient</th><th>Insurer / TPA</th><th>Invoice</th><th>Claimed</th><th>Approved</th><th>Settled</th><th>Status</th><th>Actions</th></tr>
          </thead>
          <tbody>
            {claims.map((c) => (
              <tr key={c.id}>
                <td>{c.claimNo}<div className="visit-sub">{formatDate(c.createdAt)}</div></td>
                <td>{c.patientName}<div className="visit-sub">{c.patientCode}</div></td>
                <td>{c.insurer || c.tpa}<div className="visit-sub">{c.insurer && c.tpa ? `${c.tpa} · ` : ''}{c.policyNo}</div></td>
                <td>{c.invoiceNo}<div className="visit-sub">{rupees(c.invoiceTotal)}</div></td>
                <td>{rupees(c.claimedAmount)}</td>
                <td>{rupees(c.approvedAmount)}</td>
                <td>{rupees(c.settledAmount)}</td>
                <td><span className={STATUS_BADGE[c.status]}>{c.status}</span></td>
                <td className="action-cell">
                  <button className="btn btn-sm btn-outline" onClick={() => setOpenId(c.id)}>{c.status === 'Rejected' || c.status === 'Settled' ? 'View' : 'Open'}</button>
                </td>
              </tr>
            ))}
            {claims.length === 0 && <tr><td colSpan="9" className="empty-row">No Data</td></tr>}
          </tbody>
        </table>
        <Pagination page={page} pages={pages} total={total} onPageChange={setPage} />
      </div>

      {editing && (
        <ClaimForm
          claim={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onDone={() => { setEditing(null); reload(); }}
        />
      )}
      {openId && !editing && (
        <ClaimDetail claimId={openId} onClose={() => setOpenId(null)} onChanged={reload} onEdit={setEditing} />
      )}
    </div>
  );
}
