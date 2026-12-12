import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

const PANEL_WIDTH = 280;

export default function FilterDropdown({ open, onClose, onReset, onApply, anchorRef, children }) {
  const panelRef = useRef(null);
  const [pos, setPos] = useState(null);

  useLayoutEffect(() => {
    if (!open || !anchorRef?.current) return;
    const updatePosition = () => {
      const rect = anchorRef.current.getBoundingClientRect();
      setPos({
        top: rect.bottom + 8,
        left: Math.max(8, Math.min(rect.right - PANEL_WIDTH, window.innerWidth - PANEL_WIDTH - 8))
      });
    };
    updatePosition();
    window.addEventListener('scroll', updatePosition, true);
    window.addEventListener('resize', updatePosition);
    return () => {
      window.removeEventListener('scroll', updatePosition, true);
      window.removeEventListener('resize', updatePosition);
    };
  }, [open, anchorRef]);

  useEffect(() => {
    if (!open) return;
    const handleClick = (e) => {
      if (
        panelRef.current && !panelRef.current.contains(e.target) &&
        !(anchorRef?.current && anchorRef.current.contains(e.target)) &&
        !e.target.closest?.('.dp-popover, .sel-popover') // calendar popover is portaled outside the panel
      ) {
        onClose();
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [open, onClose, anchorRef]);

  if (!open || !pos) return null;

  return createPortal(
    <div
      className="mgmt-filter-panel"
      ref={panelRef}
      style={{ position: 'fixed', top: pos.top, left: pos.left, width: PANEL_WIDTH }}
    >
      {children}
      <div className="mgmt-filter-actions">
        <button type="button" className="mgmt-filter-reset" onClick={onReset}>Reset filter</button>
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="btn btn-outline btn-sm" onClick={onClose}>Cancel</button>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => { onApply(); onClose(); }}>Apply</button>
        </div>
      </div>
    </div>,
    document.body
  );
}
