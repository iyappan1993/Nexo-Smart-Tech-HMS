import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

const pad = (n) => String(n).padStart(2, '0');
const toIso = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;
const todayIso = () => {
  const t = new Date();
  return toIso(t.getFullYear(), t.getMonth(), t.getDate());
};

function parse(value) {
  const m = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(value || '');
  return m ? { y: Number(m[1]), m: Number(m[2]) - 1, d: m[3] ? Number(m[3]) : 1 } : null;
}

function display(value, mode) {
  const p = parse(value);
  if (!p) return '';
  return mode === 'month' ? `${MONTHS[p.m]} ${p.y}` : `${pad(p.d)}/${pad(p.m + 1)}/${p.y}`;
}

const CalendarIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="4.5" width="18" height="16.5" rx="2.5" />
    <line x1="3" y1="10" x2="21" y2="10" />
    <line x1="8" y1="2.5" x2="8" y2="6.5" />
    <line x1="16" y1="2.5" x2="16" y2="6.5" />
  </svg>
);

const Chevron = ({ dir }) => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <polyline points={dir === 'left' ? '15 6 9 12 15 18' : '9 6 15 12 9 18'} />
  </svg>
);

// Drop-in replacement for <input type="date"> / <input type="month">.
// `value` and `onChange` use YYYY-MM-DD (or YYYY-MM); onChange receives { target: { value } }.
export default function DatePicker({ value, onChange, min, max, required, disabled, placeholder, mode = 'date', style, className }) {
  const isMonth = mode === 'month';
  const [open, setOpen] = useState(false);
  const [view, setView] = useState('days'); // days | months | years
  const [cursor, setCursor] = useState({ y: 0, m: 0 });
  const [pos, setPos] = useState({ top: 0, left: 0 });
  const wrapRef = useRef(null);
  const popRef = useRef(null);
  const yearsRef = useRef(null);

  const sel = parse(value);
  const minP = parse(min);
  const maxP = parse(max);

  const openPicker = () => {
    if (disabled) return;
    const base = sel || parse(todayIso());
    setCursor({ y: base.y, m: base.m });
    setView(isMonth ? 'months' : 'days');
    setOpen(true);
  };

  const place = () => {
    const el = wrapRef.current;
    const pop = popRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const h = pop ? pop.offsetHeight : 340;
    const w = pop ? pop.offsetWidth : 310;
    let top = r.bottom + 6;
    if (top + h > window.innerHeight - 8) {
      // not enough room below: open above the field, else slide up so the whole calendar stays on screen
      top = r.top - h - 6 >= 8 ? r.top - h - 6 : Math.max(8, window.innerHeight - h - 8);
    }
    let left = r.left;
    if (left + w > window.innerWidth - 8) left = Math.max(8, window.innerWidth - w - 8);
    setPos({ top, left });
  };

  useLayoutEffect(() => { if (open) place(); }, [open, view, cursor]);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (wrapRef.current?.contains(e.target) || popRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    const onScroll = (e) => { if (!popRef.current?.contains(e.target)) place(); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [open]);

  const commit = (v) => {
    onChange?.({ target: { value: v } });
    setOpen(false);
  };

  const dayDisabled = (iso) => (min && iso < min) || (max && iso > max);
  const monthDisabled = (y, m) => {
    const key = `${y}-${pad(m + 1)}`;
    return (min && key < min.slice(0, 7)) || (max && key > max.slice(0, 7));
  };
  const yearDisabled = (y) => (minP && y < minP.y) || (maxP && y > maxP.y);

  const shiftMonth = (delta) => {
    const t = cursor.y * 12 + cursor.m + delta;
    setCursor({ y: Math.floor(t / 12), m: ((t % 12) + 12) % 12 });
  };

  const today = todayIso();

  const renderDays = () => {
    const first = new Date(cursor.y, cursor.m, 1).getDay();
    const count = new Date(cursor.y, cursor.m + 1, 0).getDate();
    const cells = [];
    for (let i = 0; i < first; i += 1) cells.push(<span key={`e${i}`} />);
    for (let d = 1; d <= count; d += 1) {
      const iso = toIso(cursor.y, cursor.m, d);
      const cls = ['dp-day', iso === value ? 'selected' : '', iso === today ? 'today' : ''].join(' ');
      cells.push(
        <button key={d} type="button" className={cls} disabled={dayDisabled(iso)} onClick={() => commit(iso)}>{d}</button>
      );
    }
    return (
      <>
        <div className="dp-weekdays">{WEEKDAYS.map((w) => <span key={w}>{w}</span>)}</div>
        <div className="dp-grid">{cells}</div>
        <div className="dp-footer">
          {!required && <button type="button" className="dp-link" onClick={() => commit('')}>Clear</button>}
          <button type="button" className="dp-link" disabled={dayDisabled(today)} onClick={() => commit(today)}>Today</button>
        </div>
      </>
    );
  };

  const renderMonths = () => (
    <div className="dp-grid dp-grid-3">
      {MONTHS.map((name, i) => {
        const key = `${cursor.y}-${pad(i + 1)}`;
        const isSel = isMonth ? key === value : sel && sel.y === cursor.y && sel.m === i;
        return (
          <button
            key={name}
            type="button"
            className={`dp-cell ${isSel ? 'selected' : ''}`}
            disabled={monthDisabled(cursor.y, i)}
            onClick={() => {
              if (isMonth) commit(key);
              else { setCursor({ y: cursor.y, m: i }); setView('days'); }
            }}
          >
            {name.slice(0, 3)}
          </button>
        );
      })}
    </div>
  );

  const YEAR_FROM = 1900;
  const YEAR_TO = new Date().getFullYear() + 50;
  const renderYears = () => (
    <div className="dp-years" ref={yearsRef}>
      {Array.from({ length: YEAR_TO - YEAR_FROM + 1 }, (_, i) => YEAR_FROM + i).map((y) => (
        <button
          key={y}
          type="button"
          data-year={y}
          className={`dp-year ${y === cursor.y ? 'selected' : ''}`}
          disabled={yearDisabled(y)}
          onClick={() => { setCursor({ y, m: cursor.m }); setView(isMonth ? 'months' : 'days'); }}
        >
          {y}
        </button>
      ))}
    </div>
  );

  const onPrev = () => (view === 'days' ? shiftMonth(-1) : setCursor({ ...cursor, y: cursor.y - 1 }));
  const onNext = () => (view === 'days' ? shiftMonth(1) : setCursor({ ...cursor, y: cursor.y + 1 }));
  const headDate = sel
    ? (isMonth ? `${MONTHS[sel.m].slice(0, 3)}` : new Date(sel.y, sel.m, sel.d).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }))
    : (isMonth ? MONTHS[cursor.m].slice(0, 3) : 'Select date');

  useLayoutEffect(() => {
    if (open && view === 'years') yearsRef.current?.querySelector('.selected')?.scrollIntoView({ block: 'center' });
  }, [open, view]);

  return (
    <div ref={wrapRef} className="dp-wrap" style={{ position: 'relative', display: 'inline-block', width: style?.width || '100%' }}>
      <input
        type="text"
        inputMode="none"
        autoComplete="off"
        className={className}
        required={required}
        disabled={disabled}
        value={display(value, mode)}
        placeholder={placeholder || (isMonth ? 'Select month' : 'DD/MM/YYYY')}
        onChange={() => {}}
        onClick={openPicker}
        onKeyDown={(e) => {
          if (e.key === 'Tab' || e.key === 'Escape' || e.ctrlKey || e.metaKey) return;
          e.preventDefault(); // display-only field; values come from the calendar (keeps native `required` validation working)
          if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown') openPicker();
        }}
        style={{ ...style, width: '100%', paddingRight: 38, cursor: disabled ? 'not-allowed' : 'pointer', boxSizing: 'border-box' }}
      />
      <span className="dp-icon"><CalendarIcon /></span>
      {open && createPortal(
        <div ref={popRef} className="dp-popover" style={{ top: pos.top, left: pos.left }} role="dialog" aria-label="Choose date">
          <div className="dp-head">
            <button type="button" className={`dp-head-year ${view === 'years' ? 'active' : ''}`} onClick={() => setView('years')}>{cursor.y}</button>
            <button type="button" className={`dp-head-date ${view !== 'years' ? 'active' : ''}`} onClick={() => setView(isMonth ? 'months' : 'days')}>{headDate}</button>
          </div>
          {view !== 'years' && (
            <div className="dp-header">
              <button type="button" className="dp-nav" onClick={onPrev} aria-label="Previous"><Chevron dir="left" /></button>
              <button
                type="button"
                className="dp-title"
                onClick={() => setView(view === 'days' ? 'months' : 'days')}
              >
                {view === 'days' ? `${MONTHS[cursor.m]} ${cursor.y}` : cursor.y}
              </button>
              <button type="button" className="dp-nav" onClick={onNext} aria-label="Next"><Chevron dir="right" /></button>
            </div>
          )}
          {view === 'days' && renderDays()}
          {view === 'months' && renderMonths()}
          {view === 'years' && renderYears()}
        </div>,
        document.body
      )}
    </div>
  );
}
