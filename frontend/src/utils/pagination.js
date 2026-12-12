import { useSyncExternalStore } from 'react';

// Single source of truth for list pagination: every list screen shares one "rows per page" choice.
export const PAGE_SIZE_OPTIONS = [5, 10, 15, 20, 25, 30];
export const DEFAULT_PAGE_SIZE = 10;
const KEY = 'hms.pageSize';

const readStored = () => {
  try {
    const n = Number(localStorage.getItem(KEY));
    return PAGE_SIZE_OPTIONS.includes(n) ? n : DEFAULT_PAGE_SIZE;
  } catch {
    return DEFAULT_PAGE_SIZE;
  }
};

let current = readStored();
const listeners = new Set();

export const getPageSize = () => current;

export function setPageSize(n) {
  if (!PAGE_SIZE_OPTIONS.includes(n) || n === current) return;
  current = n;
  try { localStorage.setItem(KEY, String(n)); } catch { /* storage unavailable */ }
  listeners.forEach((l) => l());
}

// Subscribe a component to the shared page size so it re-renders when it changes.
export function usePageSize() {
  return useSyncExternalStore(
    (cb) => { listeners.add(cb); return () => listeners.delete(cb); },
    getPageSize
  );
}

// Client-side pagination for lists the API returns in full. `page` is clamped so
// deleting the last row of the last page doesn't leave an empty page.
export function paginate(items, page) {
  const size = getPageSize();
  const total = items.length;
  const pages = Math.max(1, Math.ceil(total / size));
  const current = Math.min(Math.max(1, page), pages);
  return {
    items: items.slice((current - 1) * size, current * size),
    page: current,
    pages,
    total
  };
}
