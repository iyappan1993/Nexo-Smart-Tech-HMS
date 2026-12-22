import { useEffect, useState } from 'react';
import SearchIcon from '../components/SearchIcon.jsx';
import Select from '../components/Select.jsx';
import DatePicker from '../components/DatePicker.jsx';
import HmsModal from '../components/HmsModal.jsx';
import Pagination from '../components/Pagination';
import StatCards from '../components/StatCards';
import Breadcrumb from '../components/Breadcrumb';
import api from '../api/axios';
import { useToast } from '../context/ToastContext';
import { useConfirm } from '../context/ConfirmContext';
import { getPageSize } from '../utils/pagination';
import { formatDate, formatDateTime } from '../utils/date';

const TABS = ['Purchase Orders', 'Store Items', 'Suppliers'];
const CATEGORIES = ['Surgical', 'Consumable', 'Linen', 'Stationery', 'Housekeeping', 'Equipment', 'Other'];
const STATUS_BADGE = {
  Ordered: 'badge badge-yellow',
  'Partly Received': 'badge badge-blue',
  Received: 'badge badge-green',
  Closed: 'badge badge-gray',
  Cancelled: 'badge badge-gray'
};
const rupees = (n) => `₹${Number(n || 0).toFixed(2)}`;
const errorText = (err) => err.response?.data?.message || 'Something went wrong';
const todayStr = () => new Date().toLocaleDateString('en-CA');

// A dialog holding one form: shows the server's reason when saving is refused.
function FormModal({ title, wide, submitText = 'Save', onClose, onSubmit, children }) {
  const toast = useToast();
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await onSubmit();
    } catch (err) {
      setError(errorText(err));
      toast(errorText(err), 'error');
      setSaving(false);
    }
  };

  return (
    <HmsModal
      wide={wide}
      title={title}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-outline" type="button" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" type="submit" form="stores-form" disabled={saving}>{saving ? 'Saving...' : submitText}</button>
        </>
      }
    >
      <form id="stores-form" onSubmit={submit} className="hms-form">
        {error && <div className="alert-error">{error}</div>}
        {children}
      </form>
    </HmsModal>
  );
}

function SupplierForm({ supplier, onClose, onDone }) {
  const toast = useToast();
  const [form, setForm] = useState({ name: '', phone: '', email: '', gstNo: '', address: '', ...supplier });
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  const save = async () => {
    if (supplier) await api.put(`/stores/suppliers/${supplier.id}`, form);
    else await api.post('/stores/suppliers', form);
    toast('Supplier saved');
    onDone();
  };
  return (
    <FormModal title={supplier ? 'Edit Supplier' : 'Add Supplier'} onClose={onClose} onSubmit={save}>
      <div className="hms-grid">
        <div className="span-2"><label>Supplier Name</label><input required maxLength={100} value={form.name} onChange={set('name')} /></div>
        <div><label>Phone</label><input maxLength={20} value={form.phone} onChange={set('phone')} /></div>
        <div><label>Email</label><input type="email" maxLength={100} value={form.email} onChange={set('email')} /></div>
        <div><label>GST Number</label><input maxLength={20} value={form.gstNo} onChange={set('gstNo')} /></div>
        <div className="span-2"><label>Address</label><input maxLength={300} value={form.address} onChange={set('address')} /></div>
      </div>
    </FormModal>
  );
}

function ItemForm({ item, onClose, onDone }) {
  const toast = useToast();
  const [form, setForm] = useState({ name: item?.name || '', category: item?.category || 'Consumable', unit: item?.unit || 'pcs', reorderLevel: item?.reorderLevel ?? 10 });
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  const save = async () => {
    if (item) await api.put(`/stores/items/${item.id}`, form);
    else await api.post('/stores/items', form);
    toast('Item saved');
    onDone();
  };
  return (
    <FormModal title={item ? 'Edit Store Item' : 'Add Store Item'} onClose={onClose} onSubmit={save}>
      <div className="hms-grid">
        <div className="span-2"><label>Item Name</label><input required maxLength={100} value={form.name} onChange={set('name')} placeholder="e.g. Surgical gloves" /></div>
        <div>
          <label>Category</label>
          <Select value={form.category} onChange={set('category')}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</Select>
        </div>
        <div><label>Unit</label><input required maxLength={20} value={form.unit} onChange={set('unit')} placeholder="pcs, box, roll" /></div>
        <div><label>Reorder Level</label><input type="number" min="0" value={form.reorderLevel} onChange={set('reorderLevel')} /></div>
      </div>
      {!item && <p className="hms-hint">Stock starts at 0. It goes up when goods are received on a purchase order.</p>}
    </FormModal>
  );
}

function IssueForm({ item, onClose, onDone }) {
  const toast = useToast();
  const [quantity, setQuantity] = useState('');
  const [issuedTo, setIssuedTo] = useState('');
  const save = async () => {
    await api.post(`/stores/items/${item.id}/issue`, { quantity: Number(quantity), issuedTo });
    toast('Stock issued');
    onDone();
  };
  return (
    <FormModal title={`Issue - ${item.name}`} submitText="Issue" onClose={onClose} onSubmit={save}>
      <p className="hms-hint">In stock: {item.stock} {item.unit}</p>
      <div className="hms-grid">
        <div><label>Quantity</label><input type="number" required min="1" max={item.stock} step="1" autoFocus value={quantity} onChange={(e) => setQuantity(e.target.value)} /></div>
        <div><label>Issued To</label><input required maxLength={100} value={issuedTo} onChange={(e) => setIssuedTo(e.target.value)} placeholder="Ward, department or person" /></div>
      </div>
    </FormModal>
  );
}

const emptyLine = { kind: 'Medicine', refId: '', quantity: '', rate: '' };

function OrderForm({ suppliers, onClose, onDone }) {
  const toast = useToast();
  const [catalogue, setCatalogue] = useState({ medicines: [], items: [] });
  const [supplierId, setSupplierId] = useState('');
  const [lines, setLines] = useState([{ ...emptyLine }]);
  const [notes, setNotes] = useState('');

  useEffect(() => {
    api.get('/stores/catalogue').then((res) => setCatalogue(res.data)).catch((err) => toast(errorText(err), 'error'));
  }, []);

  const setLine = (index, changes) => setLines(lines.map((l, i) => (i === index ? { ...l, ...changes } : l)));
  const total = lines.reduce((sum, l) => sum + Number(l.quantity || 0) * Number(l.rate || 0), 0);
  const save = async () => {
    const res = await api.post('/stores/orders', { supplierId, items: lines, notes });
    toast(`Order ${res.data.poNo} created`);
    onDone();
  };

  return (
    <FormModal wide title="New Purchase Order" submitText="Create Order" onClose={onClose} onSubmit={save}>
      <label>Supplier</label>
      <Select required value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
        <option value="">{suppliers.length ? 'Select supplier' : 'Add a supplier first'}</option>
        {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
      </Select>

      <div style={{ overflowX: 'auto', marginTop: 12 }}>
        <table className="table">
          <thead><tr><th>Type</th><th>Item</th><th>Quantity</th><th>Rate ({'₹'})</th><th></th></tr></thead>
          <tbody>
            {lines.map((l, i) => (
              <tr key={i}>
                <td style={{ minWidth: 120 }}>
                  <Select value={l.kind} onChange={(e) => setLine(i, { kind: e.target.value, refId: '' })}>
                    <option value="Medicine">Medicine</option>
                    <option value="Item">Store item</option>
                  </Select>
                </td>
                <td style={{ minWidth: 200 }}>
                  <Select required value={l.refId} onChange={(e) => setLine(i, { refId: e.target.value })}>
                    <option value="">Select</option>
                    {(l.kind === 'Medicine' ? catalogue.medicines : catalogue.items).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </Select>
                </td>
                <td><input type="number" required min="1" step="1" style={{ width: 90 }} value={l.quantity} onChange={(e) => setLine(i, { quantity: e.target.value })} /></td>
                <td><input type="number" required min="0" step="0.01" style={{ width: 100 }} value={l.rate} onChange={(e) => setLine(i, { rate: e.target.value })} /></td>
                <td>{lines.length > 1 && <button type="button" className="btn btn-danger-outline btn-sm" onClick={() => setLines(lines.filter((_, n) => n !== i))} aria-label="Remove line">✕</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button type="button" className="btn btn-outline btn-sm" onClick={() => setLines([...lines, { ...emptyLine }])}>+ Add line</button>
      <p style={{ textAlign: 'right' }}><strong>Order total: {rupees(total)}</strong></p>
      <label>Notes</label>
      <input maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} />
      <p className="hms-hint">A new medicine or item must be added to the Medicine page or Store Items before it can be ordered.</p>
    </FormModal>
  );
}

// An order, with the goods-received form while something is still to come.
function OrderDetail({ orderId, onClose, onChanged }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [order, setOrder] = useState(null);
  const [received, setReceived] = useState({});
  const [billNo, setBillNo] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.get(`/stores/orders/${orderId}`).then((res) => setOrder(res.data)).catch(() => {
      toast('Could not load this order', 'error');
      onClose();
    });
  }, [orderId]);
  if (!order) return null;

  const open = order.status === 'Ordered' || order.status === 'Partly Received';
  const set = (lineId, key) => (e) => setReceived({ ...received, [lineId]: { ...received[lineId], [key]: e.target.value } });

  const run = async (request, success) => {
    setBusy(true);
    setError('');
    try {
      const res = await request();
      setOrder(res.data);
      setReceived({});
      setBillNo('');
      toast(success);
      onChanged();
    } catch (err) {
      setError(errorText(err));
      toast(errorText(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const receive = () => run(
    () => api.post(`/stores/orders/${order.id}/receive`, { billNo, lines: Object.entries(received).map(([lineId, v]) => ({ lineId, ...v })) }),
    'Goods received into stock'
  );

  const cancel = async () => {
    const closing = order.status === 'Partly Received';
    const message = closing ? 'Close this order? The goods not yet received will not be expected.' : `Cancel ${order.poNo}?`;
    if (!(await confirm({ title: closing ? 'Close Order' : 'Cancel Order', message, confirmText: closing ? 'Close order' : 'Cancel order' }))) return;
    run(() => api.post(`/stores/orders/${order.id}/cancel`), closing ? 'Order closed' : 'Order cancelled');
  };

  return (
    <HmsModal
      drawer
      title={`Purchase Order · ${order.poNo}`}
      badge={<span className={STATUS_BADGE[order.status]}>{order.status}</span>}
      onClose={onClose}
      footer={
        <>
          {open && <button className="btn btn-danger-outline" disabled={busy} onClick={cancel} style={{ marginRight: 'auto' }}>{order.status === 'Ordered' ? 'Cancel Order' : 'Close Order'}</button>}
          <button className="btn btn-outline" onClick={onClose}>Close</button>
          {open && <button className="btn btn-primary" disabled={busy} onClick={receive}>Receive Goods</button>}
        </>
      }
    >
      <div className="hms-form">
        {error && <div className="alert-error">{error}</div>}
        <p><strong>{order.supplierName}</strong> · {formatDate(order.createdAt)} · {rupees(order.total)}{order.createdByName ? ` · by ${order.createdByName}` : ''}</p>
        {order.notes && <p className="visit-sub">{order.notes}</p>}

        {order.items.map((l) => {
          const left = l.quantity - l.received;
          return (
            <div className="appt-detail-section" key={l.id}>
              <div className="appt-detail-section-header">{l.name}</div>
              <div className="visit-section-body">
                <p className="visit-sub">{l.kind === 'Medicine' ? 'Medicine' : 'Store item'} · ordered {l.quantity} at {rupees(l.rate)} · received {l.received}</p>
                {open && left > 0 && (
                  <div className="hms-grid">
                    <div>
                      <label>Received now (up to {left})</label>
                      <input type="number" min="0" max={left} step="1" value={received[l.id]?.quantity || ''} onChange={set(l.id, 'quantity')} />
                    </div>
                    {l.kind === 'Medicine' && (
                      <>
                        <div><label>Batch No</label><input maxLength={30} value={received[l.id]?.batchNo || ''} onChange={set(l.id, 'batchNo')} /></div>
                        <div><label>Expiry Date</label><DatePicker min={todayStr()} value={received[l.id]?.expiryDate || ''} onChange={set(l.id, 'expiryDate')} /></div>
                        <div><label>Selling Price (optional)</label><input type="number" min="0" step="0.01" placeholder="Same as before" value={received[l.id]?.sellingPrice || ''} onChange={set(l.id, 'sellingPrice')} /></div>
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {open && (
          <>
            <label>Supplier Bill Number</label>
            <input maxLength={50} value={billNo} onChange={(e) => setBillNo(e.target.value)} />
          </>
        )}

        {order.receipts.length > 0 && (
          <div className="appt-detail-section" style={{ marginTop: 14 }}>
            <div className="appt-detail-section-header">Deliveries</div>
            <div className="visit-section-body">
              {order.receipts.map((r, i) => (
                <div key={i} style={{ marginBottom: 8 }}>
                  <strong>{formatDateTime(r.at)}</strong>{r.billNo ? ` · Bill ${r.billNo}` : ''}{r.byName ? ` · ${r.byName}` : ''}
                  {r.lines.map((x, n) => (
                    <div key={n} className="visit-sub">{x.name}: {x.quantity}{x.batchNo ? ` · batch ${x.batchNo}` : ''}{x.expiryDate ? ` · expiry ${formatDate(x.expiryDate)}` : ''}</div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </HmsModal>
  );
}

export default function Stores() {
  const toast = useToast();
  const [tab, setTab] = useState(TABS[0]);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [orders, setOrders] = useState({ data: [], pages: 1, total: 0 });
  const [items, setItems] = useState([]);
  const [movements, setMovements] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [summary, setSummary] = useState({});
  const [dialog, setDialog] = useState(null); // { type, record? }
  const [openId, setOpenId] = useState(null);
  const [version, setVersion] = useState(0);
  const reload = () => setVersion((v) => v + 1);

  useEffect(() => {
    let current = true; // an older search can answer late
    const t = setTimeout(() => {
      Promise.all([
        api.get('/stores/orders', { params: { page, limit: getPageSize(), ...(tab === TABS[0] && search.trim() ? { search: search.trim() } : {}) } }),
        api.get('/stores/items'),
        api.get('/stores/movements'),
        api.get('/stores/suppliers'),
        api.get('/stores/summary')
      ]).then(([o, i, m, s, sum]) => {
        if (!current) return;
        setOrders(o.data);
        setItems(i.data);
        setMovements(m.data);
        setSuppliers(s.data);
        setSummary(sum.data);
      }).catch((err) => toast(errorText(err), 'error'));
    }, 250);
    return () => { current = false; clearTimeout(t); };
  }, [page, tab, search, version]);

  const done = () => {
    setDialog(null);
    reload();
  };
  const open = (type, record) => setDialog({ type, record });
  const matches = (name) => !search.trim() || name.toLowerCase().includes(search.trim().toLowerCase());

  const cards = [
    { label: 'Open Orders', value: summary.openOrders ?? 0, color: '#ca8a04', icon: '\u{1F4E6}' },
    { label: 'Suppliers', value: summary.suppliers ?? 0, color: '#2a78d6', icon: '\u{1F69A}' },
    { label: 'Store Items', value: summary.items ?? 0, color: '#16a34a', icon: '\u{1F9F0}' },
    { label: 'Items To Reorder', value: summary.lowStock ?? 0, color: '#dc2626', icon: '\u{26A0}\u{FE0F}' }
  ];
  const addButton = {
    'Purchase Orders': ['+ New Order', 'order'],
    'Store Items': ['+ Add Item', 'item'],
    Suppliers: ['+ Add Supplier', 'supplier']
  }[tab];

  return (
    <div className="page">
      <Breadcrumb items={[{ label: 'Purchase & Stores' }]} />
      <div className="page-header">
        <div>
          <h2 className="page-title">Purchase &amp; Stores</h2>
          <p className="page-subtitle">Suppliers, purchase orders, goods received and store stock. Medicine stock is on the Medicine page.</p>
        </div>
        <button className="btn btn-primary" onClick={() => open(addButton[1])}>{addButton[0]}</button>
      </div>

      <StatCards cards={cards} />

      <div className="mgmt-card">
        <div className="mgmt-toolbar">
          <div className="search-wrap">
            <input className="search-input" placeholder={tab === TABS[0] ? 'Search by order no, supplier, item or bill no...' : 'Search by name...'} value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
            <span className="search-icon"><SearchIcon /></span>
          </div>
        </div>

        <div className="mgmt-tabs">
          {TABS.map((t) => (
            <button key={t} type="button" className={tab === t ? 'mgmt-tab active' : 'mgmt-tab'} onClick={() => { setTab(t); setSearch(''); setPage(1); }}>{t}</button>
          ))}
        </div>

        {tab === 'Purchase Orders' && (
          <>
            <table className="table mgmt-table">
              <thead><tr><th>Order</th><th>Date</th><th>Supplier</th><th>Items</th><th>Total</th><th>Status</th><th>Actions</th></tr></thead>
              <tbody>
                {orders.data.map((o) => (
                  <tr key={o.id}>
                    <td>{o.poNo}</td>
                    <td>{formatDate(o.createdAt)}</td>
                    <td>{o.supplierName}</td>
                    <td>{o.items.map((l) => `${l.name} × ${l.quantity}`).join(', ')}</td>
                    <td>{rupees(o.total)}</td>
                    <td><span className={STATUS_BADGE[o.status]}>{o.status}</span></td>
                    <td className="action-cell"><button className="btn btn-sm btn-outline" onClick={() => setOpenId(o.id)}>{o.status === 'Ordered' || o.status === 'Partly Received' ? 'Receive' : 'View'}</button></td>
                  </tr>
                ))}
                {orders.data.length === 0 && <tr><td colSpan="7" className="empty-row">No Data</td></tr>}
              </tbody>
            </table>
            <Pagination page={page} pages={orders.pages} total={orders.total} onPageChange={setPage} />
          </>
        )}

        {tab === 'Store Items' && (
          <>
            <table className="table mgmt-table">
              <thead><tr><th>Item</th><th>Category</th><th>Stock</th><th>Reorder At</th><th>Status</th><th>Actions</th></tr></thead>
              <tbody>
                {items.filter((i) => matches(i.name)).map((i) => (
                  <tr key={i.id}>
                    <td>{i.name}</td>
                    <td>{i.category}</td>
                    <td>{i.stock} {i.unit}</td>
                    <td>{i.reorderLevel}</td>
                    <td><span className={i.stock === 0 ? 'badge badge-red' : i.lowStock ? 'badge badge-yellow' : 'badge badge-green'}>{i.stock === 0 ? 'Out of stock' : i.lowStock ? 'Low' : 'In stock'}</span></td>
                    <td className="action-cell">
                      {i.stock > 0 && <button className="btn btn-sm btn-primary" onClick={() => open('issue', i)}>Issue</button>}
                      <button className="btn btn-sm btn-outline" onClick={() => open('item', i)}>Edit</button>
                    </td>
                  </tr>
                ))}
                {items.length === 0 && <tr><td colSpan="6" className="empty-row">No Data</td></tr>}
              </tbody>
            </table>
            {movements.length > 0 && (
              <>
                <h3 style={{ margin: '18px 16px 8px' }}>Latest movements</h3>
                <table className="table mgmt-table">
                  <thead><tr><th>Date</th><th>Item</th><th>Type</th><th>Quantity</th><th>Order / Issued To</th><th>By</th></tr></thead>
                  <tbody>
                    {movements.map((m) => (
                      <tr key={m.id}><td>{formatDateTime(m.at)}</td><td>{m.item}</td><td>{m.type}</td><td>{m.quantity} {m.unit}</td><td>{m.detail}</td><td>{m.byName}</td></tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}
          </>
        )}

        {tab === 'Suppliers' && (
          <table className="table mgmt-table">
            <thead><tr><th>Supplier</th><th>Phone</th><th>Email</th><th>GST Number</th><th>Address</th><th>Actions</th></tr></thead>
            <tbody>
              {suppliers.filter((s) => matches(s.name)).map((s) => (
                <tr key={s.id}>
                  <td>{s.name}</td><td>{s.phone || '-'}</td><td>{s.email || '-'}</td><td>{s.gstNo || '-'}</td><td>{s.address || '-'}</td>
                  <td className="action-cell"><button className="btn btn-sm btn-outline" onClick={() => open('supplier', s)}>Edit</button></td>
                </tr>
              ))}
              {suppliers.length === 0 && <tr><td colSpan="6" className="empty-row">No Data</td></tr>}
            </tbody>
          </table>
        )}
      </div>

      {dialog?.type === 'order' && <OrderForm suppliers={suppliers} onClose={() => setDialog(null)} onDone={done} />}
      {dialog?.type === 'item' && <ItemForm item={dialog.record} onClose={() => setDialog(null)} onDone={done} />}
      {dialog?.type === 'issue' && <IssueForm item={dialog.record} onClose={() => setDialog(null)} onDone={done} />}
      {dialog?.type === 'supplier' && <SupplierForm supplier={dialog.record} onClose={() => setDialog(null)} onDone={done} />}
      {openId && <OrderDetail orderId={openId} onClose={() => setOpenId(null)} onChanged={reload} />}
    </div>
  );
}
