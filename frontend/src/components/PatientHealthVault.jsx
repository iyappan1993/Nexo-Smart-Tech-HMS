import Select from './Select.jsx';
import { useEffect, useRef, useState } from 'react';
import api from '../api/axios';
import { useToast } from '../context/ToastContext';
import { useConfirm } from '../context/ConfirmContext';
import { ViewButton, DeleteButton } from './ActionIcons';

const CATEGORIES = ['Prescription', 'Lab Report', 'Scan / X-Ray', 'Discharge Summary', 'Other'];
const ACCEPT = '.pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp';
const ALLOWED_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
const MAX_BYTES = 10 * 1024 * 1024;
const emptyForm = { title: '', category: 'Prescription', file: null };

function formatSize(bytes) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const readAsBase64 = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
    reader.onerror = () => reject(new Error('Could not read the selected file'));
    reader.readAsDataURL(file);
  });

export default function PatientHealthVault({ patientId }) {
  const toast = useToast();
  const confirm = useConfirm();
  const fileInput = useRef(null);
  const [docs, setDocs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);

  const load = () =>
    api.get(`/patients/${patientId}/documents`).then((res) => setDocs(res.data)).finally(() => setLoading(false));

  useEffect(() => {
    load();
  }, [patientId]);

  const closeForm = () => {
    setShowForm(false);
    setForm(emptyForm);
    if (fileInput.current) fileInput.current.value = '';
  };

  const handleFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!ALLOWED_TYPES.includes(file.type)) {
      toast('Only PDF, JPG, PNG or WEBP files are allowed', 'error');
      e.target.value = '';
      return;
    }
    if (file.size > MAX_BYTES) {
      toast('File size must be 10 MB or less', 'error');
      e.target.value = '';
      return;
    }
    setForm((f) => ({ ...f, file, title: f.title || file.name.replace(/\.[^.]+$/, '') }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.file) {
      toast('Please choose a file to upload', 'error');
      return;
    }
    setSaving(true);
    try {
      await api.post(`/patients/${patientId}/documents`, {
        title: form.title,
        category: form.category,
        fileName: form.file.name,
        mimeType: form.file.type,
        data: await readAsBase64(form.file)
      });
      toast('Document uploaded successfully');
      closeForm();
      load();
    } catch (err) {
      toast(err.response?.data?.message || err.message || 'Failed to upload document', 'error');
    } finally {
      setSaving(false);
    }
  };

  // Files sit behind the login, so fetch them with the auth header and open as a blob.
  const fetchBlobUrl = async (doc) => {
    const res = await api.get(`/patients/${patientId}/documents/${doc.id}/file`, { responseType: 'blob' });
    return URL.createObjectURL(res.data);
  };

  const handleView = async (doc) => {
    const tab = window.open('', '_blank');
    try {
      const url = await fetchBlobUrl(doc);
      if (tab) tab.location.href = url;
      else window.open(url, '_blank');
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (err) {
      tab?.close();
      toast('Failed to open document', 'error');
    }
  };

  const handleDownload = async (doc) => {
    try {
      const url = await fetchBlobUrl(doc);
      const a = document.createElement('a');
      a.href = url;
      a.download = doc.fileName;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch (err) {
      toast('Failed to download document', 'error');
    }
  };

  const handleDelete = async (doc) => {
    if (!(await confirm({ title: 'Delete Document', message: `"${doc.title}" will be removed from the patient's Health Vault. This action cannot be undone.`, confirmText: 'Delete' }))) return;
    try {
      await api.delete(`/patients/${patientId}/documents/${doc.id}`);
      toast('Document deleted');
      load();
    } catch (err) {
      toast(err.response?.data?.message || 'Failed to delete document', 'error');
    }
  };

  return (
    <div className="notes-section">
      <div className="notes-header">
        <div>
          <h3 className="notes-title">Health Vault</h3>
          <p className="notes-hint">Upload and keep patient documents such as prescriptions, lab reports and scans (PDF or image, up to 10 MB).</p>
        </div>
        {!showForm && docs.length > 0 && (
          <button type="button" className="btn btn-primary" onClick={() => setShowForm(true)}>+ Upload Document</button>
        )}
      </div>

      {showForm && (
        <form className="card-form notes-form" onSubmit={handleSubmit}>
          <div className="form-grid">
            <div>
              <label>Document Title</label>
              <input required maxLength={150} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. Prescription - Dr. Kumar" />
            </div>
            <div>
              <label>Category</label>
              <Select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </Select>
            </div>
          </div>
          <label>File (PDF, JPG, PNG, WEBP)</label>
          <input ref={fileInput} type="file" accept={ACCEPT} onChange={handleFile} />
          {form.file && <div className="notes-count" style={{ textAlign: 'left' }}>{form.file.name} · {formatSize(form.file.size)}</div>}
          <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
            <button className="btn btn-primary" type="submit" disabled={saving}>{saving ? 'Uploading...' : 'Upload'}</button>
            <button className="btn btn-outline" type="button" onClick={closeForm} disabled={saving}>Cancel</button>
          </div>
        </form>
      )}

      {!loading && !showForm && docs.length === 0 && (
        <div className="notes-empty">
          <div className="notes-empty-icon">&#128193;</div>
          <p>No documents yet. Upload a prescription, report or scan.</p>
          <button type="button" className="btn btn-primary" onClick={() => setShowForm(true)}>+ Upload Document</button>
        </div>
      )}

      {docs.map((doc) => (
        <div className="note-card vault-card" key={doc.id}>
          <div className="vault-icon">{doc.mimeType === 'application/pdf' ? '\u{1F4C4}' : '\u{1F5BC}\u{FE0F}'}</div>
          <div className="vault-info">
            <div className="note-card-title">{doc.title}</div>
            <div className="note-card-meta">
              {doc.category} · {doc.fileName} · {formatSize(doc.size)}
            </div>
            <div className="note-card-meta">
              {doc.uploadedByName ? `${doc.uploadedByName} · ` : ''}{new Date(doc.createdAt).toLocaleString()}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <ViewButton onClick={() => handleView(doc)} />
            <button type="button" className="btn btn-outline btn-sm" onClick={() => handleDownload(doc)}>Download</button>
            <DeleteButton onClick={() => handleDelete(doc)} />
          </div>
        </div>
      ))}
    </div>
  );
}
