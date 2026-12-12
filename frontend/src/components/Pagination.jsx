import Select from './Select.jsx';
import { PAGE_SIZE_OPTIONS, setPageSize, usePageSize } from '../utils/pagination';

const WINDOW = 6;

const Chevron = ({ dir, double }) => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {dir === 'left'
      ? <>{double && <polyline points="18 6 12 12 18 18" />}<polyline points={double ? '11 6 5 12 11 18' : '15 6 9 12 15 18'} /></>
      : <>{double && <polyline points="6 6 12 12 6 18" />}<polyline points={double ? '13 6 19 12 13 18' : '9 6 15 12 9 18'} /></>}
  </svg>
);

// `pageSize` / `showSizes` let a list with its own fixed page size (e.g. the bed card grid) opt out of the shared selector.
export default function Pagination({ page, pages, total, onPageChange, pageSize, showSizes = true }) {
  const sharedSize = usePageSize();
  const size = pageSize || sharedSize;
  if (!total) return null;

  const start = (page - 1) * size + 1;
  const end = Math.min(page * size, total);
  const first = Math.max(1, Math.min(page - Math.floor(WINDOW / 2) + 1, pages - WINDOW + 1));
  const numbers = Array.from({ length: Math.min(WINDOW, pages) }, (_, i) => first + i);
  const go = (p) => { if (p >= 1 && p <= pages && p !== page) onPageChange(p); };

  return (
    <div className="pg">
      <div className="pg-left">
        {showSizes && (
          <>
            <span>Showing</span>
            <Select
              className="pg-size"
              value={String(size)}
              onChange={(e) => { setPageSize(Number(e.target.value)); onPageChange(1); }}
            >
              {PAGE_SIZE_OPTIONS.map((n) => <option key={n} value={n}>{n}</option>)}
            </Select>
          </>
        )}
        <span className="pg-range">{start}-{end} of {total}</span>
      </div>

      {pages > 1 && (
        <div className="pg-right">
          <button type="button" className="pg-btn pg-icon" aria-label="First page" disabled={page <= 1} onClick={() => go(1)}><Chevron dir="left" double /></button>
          <button type="button" className="pg-btn" disabled={page <= 1} onClick={() => go(page - 1)}><Chevron dir="left" /> Prev</button>
          {numbers.map((n) => (
            <button key={n} type="button" className={`pg-num${n === page ? ' active' : ''}`} onClick={() => go(n)}>{n}</button>
          ))}
          <button type="button" className="pg-btn" disabled={page >= pages} onClick={() => go(page + 1)}>Next <Chevron dir="right" /></button>
          <button type="button" className="pg-btn pg-icon" aria-label="Last page" disabled={page >= pages} onClick={() => go(pages)}><Chevron dir="right" double /></button>
        </div>
      )}
    </div>
  );
}
