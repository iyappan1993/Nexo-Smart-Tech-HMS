import { useEffect, useState } from 'react';
import api from '../api/axios';
import { useToast } from '../context/ToastContext';
import { useConfirm } from '../context/ConfirmContext';
import { EditButton, DeleteButton } from './ActionIcons';

const emptyNote = { content: '' };

export default function PatientNotes({ patientId }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [notes, setNotes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(emptyNote);
  const [saving, setSaving] = useState(false);

  const load = () =>
    api.get(`/patients/${patientId}/notes`).then((res) => setNotes(res.data)).finally(() => setLoading(false));

  useEffect(() => {
    load();
  }, [patientId]);

  const openCreate = () => {
    setEditingId(null);
    setForm(emptyNote);
    setShowForm(true);
  };

  const openEdit = (note) => {
    setEditingId(note.id);
    setForm({ content: note.content });
    setShowForm(true);
  };

  const closeForm = () => {
    setShowForm(false);
    setEditingId(null);
    setForm(emptyNote);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.content.trim()) {
      toast('Note details are required', 'error');
      return;
    }
    setSaving(true);
    try {
      if (editingId) {
        await api.put(`/patients/${patientId}/notes/${editingId}`, form);
        toast('Note updated successfully');
      } else {
        await api.post(`/patients/${patientId}/notes`, form);
        toast('Note created successfully');
      }
      closeForm();
      load();
    } catch (err) {
      toast(err.response?.data?.message || 'Failed to save note', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (note) => {
    if (!(await confirm({ title: 'Delete Note', message: 'This note will be permanently removed from the patient record. This action cannot be undone.', confirmText: 'Delete' }))) return;
    try {
      await api.delete(`/patients/${patientId}/notes/${note.id}`);
      toast('Note deleted');
      load();
    } catch (err) {
      toast(err.response?.data?.message || 'Failed to delete note', 'error');
    }
  };

  return (
    <div className="notes-section">
      <div className="notes-header">
        <div>
          <h3 className="notes-title">Notes</h3>
          <p className="notes-hint">Record patient-related details such as medical history, diabetes, allergies or treatment remarks.</p>
        </div>
        {!showForm && notes.length > 0 && (
          <button type="button" className="btn btn-primary" onClick={openCreate}>+ Create New Notes</button>
        )}
      </div>

      {showForm && (
        <form className="card-form notes-form" onSubmit={handleSubmit}>
          <label>Note Details</label>
          <textarea
            required
            rows={10}
            maxLength={10000}
            placeholder="Enter detailed patient notes..."
            value={form.content}
            onChange={(e) => setForm({ ...form, content: e.target.value })}
          />
          <div className="notes-count">{form.content.length}/10000</div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn btn-primary" type="submit" disabled={saving}>{saving ? 'Saving...' : editingId ? 'Update Note' : 'Save Note'}</button>
            <button className="btn btn-outline" type="button" onClick={closeForm}>Cancel</button>
          </div>
        </form>
      )}

      {!loading && !showForm && notes.length === 0 && (
        <div className="notes-empty">
          <div className="notes-empty-icon">&#128196;</div>
          <p>Click on the button below to add New Note</p>
          <button type="button" className="btn btn-primary" onClick={openCreate}>+ Create New Notes</button>
        </div>
      )}

      {notes.map((note) => (
        <div className="note-card" key={note.id}>
          <div className="note-card-head">
            <div>
              <div className="note-card-meta">
                {note.createdByName ? `${note.createdByName} · ` : ''}{new Date(note.createdAt).toLocaleString()}
              </div>
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <EditButton onClick={() => openEdit(note)} />
              <DeleteButton onClick={() => handleDelete(note)} />
            </div>
          </div>
          <div className="note-card-body">{note.content}</div>
        </div>
      ))}
    </div>
  );
}
