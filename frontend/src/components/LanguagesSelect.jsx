import { useMasterDataState } from '../hooks/useMasterData';

// Renders the master-data language list as checkboxes; value/onChange work
// with the same comma-separated string the backend stores (e.g. "Tamil, English").
export default function LanguagesSelect({ value, onChange }) {
  const { items: languages, loading, failed } = useMasterDataState('languages');
  const selected = (value || '').split(',').map((s) => s.trim()).filter(Boolean);

  const toggle = (lang) => {
    const next = selected.includes(lang) ? selected.filter((l) => l !== lang) : [...selected, lang];
    onChange(next.join(', '));
  };

  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 14px', padding: '9px 0' }}>
      {languages.map((lang) => (
        <label key={lang} style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 13, fontWeight: 400, color: '#374151', cursor: 'pointer' }}>
          <input type="checkbox" checked={selected.includes(lang)} onChange={() => toggle(lang)} />
          {lang}
        </label>
      ))}
      {languages.length === 0 && (
        <span style={{ fontSize: 12, color: '#9ca3af' }}>
          {loading ? 'Loading languages...' : failed ? 'Could not load languages. Reload the page to try again.' : 'No languages are set up yet.'}
        </span>
      )}
    </div>
  );
}
