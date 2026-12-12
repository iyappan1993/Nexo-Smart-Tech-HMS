import { useEffect, useState } from 'react';
import SearchIcon from '../components/SearchIcon.jsx';
import HmsModal from '../components/HmsModal.jsx';
import Pagination from '../components/Pagination';
import Breadcrumb from '../components/Breadcrumb';
import api from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useConfirm } from '../context/ConfirmContext';
import { getPageSize } from '../utils/pagination';

const EMPTY = { name: '', category: '', sampleType: '', price: '' };

function LabTestModal({ test, onClose, onDone }) {
  const toast = useToast();
  const [form, setForm] = useState(test ? { ...EMPTY, ...test } : EMPTY);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      if (test) await api.put(`/lab-tests/${test.id}`, form);
      else await api.post('/lab-tests', form);
      toast(test ? 'Lab test updated' : 'Lab test added');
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
      title={test ? 'Edit Lab Test' : 'Add Lab Test'}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-outline" type="button" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" type="submit" form="labtest-form" disabled={saving}>{saving ? 'Saving...' : 'Save'}</button>
        </>
      }
    >
      <form id="labtest-form" onSubmit={submit} className="hms-form">
        {error && <div className="alert-error">{error}</div>}
        <div className="hms-grid">
          <div>
            <label>Test Name</label>
            <input required maxLength={100} value={form.name} onChange={set('name')} placeholder="e.g. Complete Blood Count (CBC)" />
          </div>
          <div>
            <label>Category</label>
            <input maxLength={60} value={form.category} onChange={set('category')} placeholder="e.g. Haematology" />
          </div>
          <div>
            <label>Sample Type</label>
            <input maxLength={60} value={form.sampleType} onChange={set('sampleType')} placeholder="e.g. Blood" />
          </div>
          <div>
            <label>Price ({'₹'})</label>
            <input required type="number" min="1" step="0.01" value={form.price} onChange={set('price')} />
          </div>
        </div>
      </form>
    </HmsModal>
  );
}

export default function LabTests() {
  const { user } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const canManage = ['admin', 'receptionist'].includes(user?.role);
  const isAdmin = user?.role === 'admin';

  const [rows, setRows] = useState([]);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState(null); // null | 'new' | test

  const load = () =>
    api.get('/lab-tests', { params: { page, limit: getPageSize(), ...(search.trim() ? { search: search.trim() } : {}) } }).then((res) => {
      setRows(res.data.data);
      setPages(res.data.pages);
      setTotal(res.data.total);
    });

  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [page, search]);

  const remove = async (t) => {
    if (!(await confirm({ title: 'Remove Lab Test', message: `Remove ${t.name} from the master list?`, confirmText: 'Remove' }))) return;
    try {
      await api.delete(`/lab-tests/${t.id}`);
      toast('Lab test removed');
      load();
    } catch (err) {
      toast(err.response?.data?.message || 'Something went wrong', 'error');
    }
  };

  return (
    <div className="page">
      <Breadcrumb items={[{ label: 'Lab Test Master' }]} />
      <div className="page-header">
        <div>
          <h2 className="page-title">Lab Test Master</h2>
          <p className="page-subtitle">Test names and prices available on OPD and IPD visits</p>
        </div>
        {canManage && <button className="btn btn-primary" onClick={() => setEditing('new')}>+ Add Lab Test</button>}
      </div>

      <div className="mgmt-card">
        <div className="mgmt-toolbar">
          <div className="search-wrap">
            <input className="search-input" placeholder="Search By Test Name, Category, Sample..." value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
            <span className="search-icon"><SearchIcon /></span>
          </div>
        </div>

        <table className="table mgmt-table">
          <thead>
            <tr><th>Test Name</th><th>Category</th><th>Sample Type</th><th>Price</th>{canManage && <th>Actions</th>}</tr>
          </thead>
          <tbody>
            {rows.map((t) => (
              <tr key={t.id}>
                <td>{t.name}</td>
                <td>{t.category || '-'}</td>
                <td>{t.sampleType || '-'}</td>
                <td>{'₹'}{t.price}</td>
                {canManage && (
                  <td className="action-cell">
                    <button className="btn btn-sm btn-outline" onClick={() => setEditing(t)}>Edit</button>
                    {isAdmin && <button className="btn btn-sm btn-danger-outline" onClick={() => remove(t)}>Remove</button>}
                  </td>
                )}
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={canManage ? 5 : 4} className="empty-row">No Data</td></tr>}
          </tbody>
        </table>
        <Pagination page={page} pages={pages} total={total} onPageChange={setPage} />
      </div>

      {editing && (
        <LabTestModal
          test={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onDone={() => { setEditing(null); load(); }}
        />
      )}
    </div>
  );
}
