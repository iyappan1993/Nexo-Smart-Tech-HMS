import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

const MAX_HEIGHT = 280;
const GAP = 4;

// Drop-in replacement for <select>. The real <select> stays rendered (styling, `required`
// validation and form behaviour are unchanged) but its native popup is replaced by a list that
// always opens below the field (above only when there is clearly no room) and scrolls when long.
export default function Select({ children, onChange, onMouseDown, onKeyDown, ...props }) {
  const selRef = useRef(null);
  const popRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  const [active, setActive] = useState(-1);
  const [pos, setPos] = useState(null);

  const openList = () => {
    const el = selRef.current;
    if (!el || el.disabled) return;
    const opts = Array.from(el.options).map((o) => ({ value: o.value, label: o.text, disabled: o.disabled }));
    setItems(opts);
    setActive(opts.findIndex((o) => o.value === el.value));
    setOpen(true);
  };

  const place = () => {
    const el = selRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const below = window.innerHeight - r.bottom - GAP - 8;
    const above = r.top - GAP - 8;
    const contentH = popRef.current ? popRef.current.scrollHeight : MAX_HEIGHT;
    const wantH = Math.min(contentH, MAX_HEIGHT);
    const up = below < wantH && above > below;
    const maxHeight = Math.max(80, Math.min(MAX_HEIGHT, up ? above : below));
    const width = Math.max(r.width, 120);
    const left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8));
    setPos(up
      ? { bottom: window.innerHeight - r.top + GAP, left, width, maxHeight }
      : { top: r.bottom + GAP, left, width, maxHeight });
  };

  useLayoutEffect(() => { if (open) place(); }, [open, items]);

  useLayoutEffect(() => {
    if (open && pos) popRef.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [open, active, !!pos]);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (selRef.current?.contains(e.target) || popRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    const onScroll = (e) => { if (!popRef.current?.contains(e.target)) place(); };
    document.addEventListener('mousedown', onDown);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [open]);

  const choose = (item) => {
    if (item.disabled) return;
    setOpen(false);
    if (item.value !== selRef.current.value) onChange?.({ target: { value: item.value, name: props.name } });
    selRef.current.focus();
  };

  const step = (dir) => {
    let i = active;
    for (let n = 0; n < items.length; n += 1) {
      i = (i + dir + items.length) % items.length;
      if (!items[i].disabled) { setActive(i); return; }
    }
  };

  const handleKeyDown = (e) => {
    onKeyDown?.(e);
    if (e.defaultPrevented || e.key === 'Tab') return;
    if (!open) {
      if (['Enter', ' ', 'ArrowDown', 'ArrowUp'].includes(e.key)) { e.preventDefault(); openList(); }
      return;
    }
    if (e.key === 'Escape') { e.preventDefault(); setOpen(false); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); step(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); step(-1); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (items[active]) choose(items[active]); }
    else if (e.key.length === 1) {
      const k = e.key.toLowerCase();
      const i = items.findIndex((o, idx) => idx > active && !o.disabled && o.label.toLowerCase().startsWith(k));
      const j = i >= 0 ? i : items.findIndex((o) => !o.disabled && o.label.toLowerCase().startsWith(k));
      if (j >= 0) setActive(j);
    }
  };

  return (
    <>
      <select
        {...props}
        ref={selRef}
        onChange={onChange}
        onMouseDown={(e) => {
          onMouseDown?.(e);
          if (e.defaultPrevented) return;
          e.preventDefault(); // suppress the native popup
          if (props.disabled) return;
          selRef.current.focus();
          if (open) setOpen(false); else openList();
        }}
        onKeyDown={handleKeyDown}
      >
        {children}
      </select>
      {open && createPortal(
        <div
          ref={popRef}
          className="sel-popover"
          role="listbox"
          style={{ ...(pos || { top: -9999, left: -9999 }), visibility: pos ? 'visible' : 'hidden' }}
        >
          {items.map((o, i) => (
            <div
              key={`${o.value}-${i}`}
              role="option"
              aria-selected={o.value === selRef.current?.value}
              data-active={i === active}
              className={`sel-option${o.value === selRef.current?.value ? ' selected' : ''}${i === active ? ' active' : ''}${o.disabled ? ' disabled' : ''}`}
              onMouseEnter={() => !o.disabled && setActive(i)}
              onClick={() => choose(o)}
            >
              {o.label || ' '}
            </div>
          ))}
        </div>,
        document.body
      )}
    </>
  );
}
