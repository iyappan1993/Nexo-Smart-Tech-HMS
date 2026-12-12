import { useRef, useState } from 'react';
import { fileToResizedDataUrl } from '../utils/image';

export default function AvatarUpload({ value, onChange, name, size = 72 }) {
  const inputRef = useRef(null);
  const [error, setError] = useState('');

  const initials = (name || '?')
    .split(' ')
    .map((w) => w[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase();

  const handleFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    try {
      const dataUrl = await fileToResizedDataUrl(file, 256);
      onChange(dataUrl);
    } catch (err) {
      setError(err.message || 'Failed to load image');
    }
  };

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
      <div
        className="doctor-avatar"
        style={{ width: size, height: size, fontSize: size / 2.6, margin: 0, overflow: 'hidden' }}
      >
        {value ? (
          <img src={value} alt="Profile" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
        ) : (
          initials
        )}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => inputRef.current?.click()}>
            {value ? 'Change Photo' : 'Upload Photo'}
          </button>
          {value && (
            <button type="button" className="btn btn-danger-outline btn-sm" onClick={() => onChange('')}>
              Remove
            </button>
          )}
        </div>
        {error && <span style={{ fontSize: 11, color: '#dc2626' }}>{error}</span>}
        <input ref={inputRef} type="file" accept="image/*" hidden onChange={handleFile} />
      </div>
    </div>
  );
}
