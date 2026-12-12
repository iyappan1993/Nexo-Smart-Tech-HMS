import { useEffect, useState } from 'react';
import api from '../api/axios';
import Breadcrumb from '../components/Breadcrumb';
import Pagination from '../components/Pagination';
import SearchIcon from '../components/SearchIcon.jsx';
import LabResultList from '../components/LabResultList';
import { getPageSize, usePageSize } from '../utils/pagination';

const TABS = [['pending', 'Pending'], ['done', 'Completed'], ['', 'All']];

export default function LabResults() {
  const [status, setStatus] = useState('pending');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [result, setResult] = useState({ data: [], counts: { pending: 0, done: 0 }, total: 0, pages: 1 });
  const [error, setError] = useState('');
  const size = usePageSize();

  const load = () =>
    api.get('/lab-results', { params: { page, limit: getPageSize(), ...(status ? { status } : {}), ...(search.trim() ? { search: search.trim() } : {}) } })
      .then((res) => {
        setResult(res.data);
        setError('');
        // Saving the last pending result on a page can leave that page empty.
        if (page > res.data.pages) setPage(res.data.pages);
      })
      .catch((err) => setError(err.response?.data?.message || 'Lab results could not be loaded'));

  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [status, search, page, size]);

  const count = { pending: result.counts.pending, done: result.counts.done, '': result.counts.pending + result.counts.done };

  return (
    <div className="page">
      <Breadcrumb items={[{ label: 'Lab Results' }]} />
      <div className="page-header">
        <div>
          <h2 className="page-title">Lab Results</h2>
          <p className="page-subtitle">Tests ordered on OPD, IPD and emergency cases</p>
        </div>
      </div>

      <div className="mgmt-card">
        <div className="mgmt-toolbar">
          <div className="search-wrap">
            <input className="search-input" placeholder="Search By Patient, Test, Visit No..." value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
            <span className="search-icon"><SearchIcon /></span>
          </div>
        </div>
        <div className="detail-tabs">
          {TABS.map(([value, label]) => (
            <button key={label} type="button" className={'detail-tab' + (status === value ? ' active' : '')} onClick={() => { setStatus(value); setPage(1); }}>{label} ({count[value]})</button>
          ))}
        </div>

        {error && <div className="alert-error">{error}</div>}
        <div className="hms-form">
          <LabResultList rows={result.data} showPatient onSaved={load} />
          {!error && result.data.length === 0 && <div className="visit-empty">{status === 'pending' ? 'No results are pending' : 'No lab tests found'}</div>}
        </div>
        <Pagination page={page} pages={result.pages} total={result.total} onPageChange={setPage} />
      </div>
    </div>
  );
}
