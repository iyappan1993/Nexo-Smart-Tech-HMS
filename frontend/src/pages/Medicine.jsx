import { useEffect, useState } from 'react';
import Select from '../components/Select.jsx';
import SearchIcon from '../components/SearchIcon.jsx';
import DatePicker from '../components/DatePicker.jsx';
import HmsModal from '../components/HmsModal.jsx';
import Pagination from '../components/Pagination';
import StatCards from '../components/StatCards';
import Breadcrumb from '../components/Breadcrumb';
import api from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useConfirm } from '../context/ConfirmContext';
import { getPageSize } from '../utils/pagination';
import { formatDate } from '../utils/date';

const FORMS = ['Tablet', 'Capsule', 'Syrup', 'Injection', 'Ointment', 'Drops', 'Inhaler', 'Infusion', 'Other'];
const TABS = [
  { label: 'All', filter: '' },
  { label: 'Low Stock', filter: 'low' },
  { label: 'Out of Stock', filter: 'out' },
  { label: 'Expiring Soon', filter: 'expiring' },
  { label: 'Expired', filter: 'expired' }
];
const EMPTY = { name: '', genericName: '', form: 'Tablet', strength: '', manufacturer: '', batchNo: '', expiryDate: '', price: '', stock: '', reorderLevel: '' };

function MedicineModal({ medicine, onClose, onDone }) {
  const toast = useToast();
  const [form, setForm] = useState(medicine ? { ...EMPTY, ...medicine } : EMPTY);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      if (medicine) {
        // Stock is sent only when corrected here, so saving a price can't undo a sale made meanwhile.
        const { stock, ...rest } = form;
        const corrected = String(stock) !== String(medicine.stock);
        await api.put(`/medicines/${medicine.id}`, corrected ? { ...rest, stock, stockWas: medicine.stock } : rest);
      } else await api.post('/medicines', form);
      toast(medicine ? 'Medicine updated' : 'Medicine added');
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
      title={medicine ? 'Edit Medicine' : 'Add Medicine'}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-outline" type="button" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" type="submit" form="medicine-form" disabled={saving}>{saving ? 'Saving...' : 'Save'}</button>
        </>
      }
    >
      <form id="medicine-form" onSubmit={submit} className="hms-form">
        {error && <div className="alert-error">{error}</div>}
        <div className="hms-grid">
          <div>
            <label>Medicine Name</label>
            <input required maxLength={100} value={form.name} onChange={set('name')} placeholder="e.g. Paracetamol" />
          </div>
          <div>
            <label>Generic Name</label>
            <input maxLength={100} value={form.genericName} onChange={set('genericName')} />
          </div>
          <div>
            <label>Form</label>
            <Select value={form.form} onChange={set('form')}>
              {FORMS.map((f) => <option key={f}>{f}</option>)}
            </Select>
          </div>
          <div>
            <label>Strength</label>
            <input maxLength={30} value={form.strength} onChange={set('strength')} placeholder="e.g. 500mg" />
          </div>
          <div>
            <label>Manufacturer</label>
            <input maxLength={100} value={form.manufacturer} onChange={set('manufacturer')} />
          </div>
          <div>
            <label>Batch No</label>
            <input maxLength={30} value={form.batchNo} onChange={set('batchNo')} />
          </div>
          <div>
            <label>Expiry Date</label>
            <DatePicker value={form.expiryDate} onChange={set('expiryDate')} />
          </div>
          <div>
            <label>Unit Price ({'₹'})</label>
            <input required type="number" min="0" step="0.01" value={form.price} onChange={set('price')} />
          </div>
          <div>
            <label>{medicine ? 'Stock (correct after a count)' : 'Opening Stock'}</label>
            <input required={Boolean(medicine)} type="number" min="0" step="1" value={form.stock} onChange={set('stock')} placeholder="0" />
          </div>
          <div>
            <label>Reorder Level</label>
            <input type="number" min="0" step="1" value={form.reorderLevel} onChange={set('reorderLevel')} placeholder="10" />
          </div>
        </div>
      </form>
    </HmsModal>
  );
}

function RestockModal({ medicine, onClose, onDone }) {
  const toast = useToast();
  const [quantity, setQuantity] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await api.post(`/medicines/${medicine.id}/restock`, { quantity: Number(quantity) });
      toast('Stock updated');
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
      title={`Restock - ${medicine.name}`}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-outline" type="button" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" type="submit" form="restock-form" disabled={saving}>{saving ? 'Saving...' : 'Add Stock'}</button>
        </>
      }
    >
      <form id="restock-form" onSubmit={submit} className="hms-form">
        {error && <div className="alert-error">{error}</div>}
        <p className="hms-hint">Current stock: {medicine.stock}{medicine.batchNo ? ` (batch ${medicine.batchNo})` : ''}. For a new batch or expiry date, add it as a new medicine entry.</p>
        <label>Quantity received</label>
        <input required autoFocus type="number" min="1" step="1" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
      </form>
    </HmsModal>
  );
}

export default function Medicine() {
  const { user } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const canManage = ['admin', 'receptionist'].includes(user?.role);
  const isAdmin = user?.role === 'admin';

  const [rows, setRows] = useState([]);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [summary, setSummary] = useState({});
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState('All');
  const [editing, setEditing] = useState(null); // null | 'new' | medicine
  const [restock, setRestock] = useState(null);

  const filter = TABS.find((t) => t.label === tab)?.filter || '';
  const load = () =>
    Promise.all([
      api.get('/medicines', { params: { page, limit: getPageSize(), ...(search.trim() ? { search: search.trim() } : {}), ...(filter ? { filter } : {}) } }),
      api.get('/medicines/summary')
    ]).then(([list, sum]) => {
      setRows(list.data.data);
      setPages(list.data.pages);
      setTotal(list.data.total);
      setSummary(sum.data);
    });

  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [page, tab, search]);

  const change = (setter) => (value) => {
    setter(value);
    setPage(1);
  };

  const remove = async (m) => {
    if (!(await confirm({ title: 'Remove Medicine', message: `Remove ${m.name}${m.batchNo ? ` (batch ${m.batchNo})` : ''} from the catalogue?`, confirmText: 'Remove' }))) return;
    try {
      await api.delete(`/medicines/${m.id}`);
      toast('Medicine removed');
      load();
    } catch (err) {
      toast(err.response?.data?.message || 'Something went wrong', 'error');
    }
  };

  const cards = [
    { label: 'Medicines', value: summary.total ?? 0, color: '#2a78d6', icon: '\u{1F48A}' },
    { label: 'Low Stock', value: summary.low ?? 0, color: '#ca8a04', icon: '\u{26A0}\u{FE0F}' },
    { label: 'Out of Stock', value: summary.out ?? 0, color: '#dc2626', icon: '\u{1F6AB}' },
    { label: `Expiring in ${summary.expiryWindowDays || 30} days`, value: summary.expiring ?? 0, color: '#f97316', icon: '\u{23F3}' },
    { label: 'Expired', value: summary.expired ?? 0, color: '#7c3aed', icon: '\u{1F5D1}\u{FE0F}' }
  ];

  const stockBadge = (m) => {
    if (m.expired) return <span className="badge badge-red">Expired</span>;
    if (m.stock === 0) return <span className="badge badge-red">Out of stock</span>;
    if (m.lowStock) return <span className="badge badge-yellow">Low</span>;
    return <span className="badge badge-green">In stock</span>;
  };

  return (
    <div className="page">
      <Breadcrumb items={[{ label: 'Medicine' }]} />
      <div className="page-header">
        <div>
          <h2 className="page-title">Medicine</h2>
          <p className="page-subtitle">Medicine catalogue, batches, prices and stock levels</p>
        </div>
        {canManage && <button className="btn btn-primary" onClick={() => setEditing('new')}>+ Add Medicine</button>}
      </div>

      <StatCards cards={cards} />

      <div className="mgmt-card">
        <div className="mgmt-toolbar">
          <div className="search-wrap">
            <input className="search-input" placeholder="Search By Name, Generic, Batch, Manufacturer..." value={search} onChange={(e) => change(setSearch)(e.target.value)} />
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
            <tr><th>Medicine</th><th>Form</th><th>Batch</th><th>Expiry</th><th>Price</th><th>Stock</th><th>Status</th>{canManage && <th>Actions</th>}</tr>
          </thead>
          <tbody>
            {rows.map((m) => (
              <tr key={m.id}>
                <td>{m.name}{m.strength ? ` ${m.strength}` : ''}<div className="visit-sub">{[m.genericName, m.manufacturer].filter(Boolean).join(' · ')}</div></td>
                <td>{m.form}</td>
                <td>{m.batchNo || '-'}</td>
                <td>{m.expiryDate ? formatDate(m.expiryDate) : '-'}</td>
                <td>{'₹'}{m.price}</td>
                <td><strong>{m.stock}</strong><div className="visit-sub">Reorder at {m.reorderLevel}</div></td>
                <td>{stockBadge(m)}</td>
                {canManage && (
                  <td className="action-cell">
                    {!m.expired && <button className="btn btn-sm btn-outline" onClick={() => setRestock(m)}>Restock</button>}
                    <button className="btn btn-sm btn-outline" onClick={() => setEditing(m)}>Edit</button>
                    {isAdmin && <button className="btn btn-sm btn-danger-outline" onClick={() => remove(m)}>Remove</button>}
                  </td>
                )}
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={canManage ? 8 : 7} className="empty-row">No Data</td></tr>}
          </tbody>
        </table>
        <Pagination page={page} pages={pages} total={total} onPageChange={setPage} />
      </div>

      {editing && (
        <MedicineModal
          medicine={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onDone={() => { setEditing(null); load(); }}
        />
      )}
      {restock && <RestockModal medicine={restock} onClose={() => setRestock(null)} onDone={() => { setRestock(null); load(); }} />}
    </div>
  );
}
