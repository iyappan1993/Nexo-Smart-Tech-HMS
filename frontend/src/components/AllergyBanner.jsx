import { useEffect, useState } from 'react';
import api from '../api/axios';
import { useToast } from '../context/ToastContext';

// Shows a patient's recorded allergies and lets staff change them. Used wherever medicines are chosen.
export default function AllergyBanner({ patientId }) {
  const toast = useToast();
  const [allergies, setAllergies] = useState(null); // null until loaded
  const [failed, setFailed] = useState(false);
  const [draft, setDraft] = useState(null); // text being edited, or null
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let current = true;
    setAllergies(null);
    setFailed(false);
    setDraft(null);
    if (patientId) {
      api.get(`/patients/${patientId}`)
        .then((res) => current && setAllergies(res.data.allergies || []))
        .catch(() => current && setFailed(true));
    }
    return () => { current = false; };
  }, [patientId]);

  if (!patientId) return null;
  // Never read a failed load as "no allergies".
  if (failed) return <div className="allergy-banner allergy-banner-alert">Allergies could not be loaded. Check with the patient before giving medicine.</div>;
  if (allergies === null) return null;

  // Not a <form>: the banner also sits inside the pharmacy sale form.
  const save = async () => {
    setSaving(true);
    try {
      const res = await api.put(`/patients/${patientId}/allergies`, { allergies: draft.split(',') });
      setAllergies(res.data.allergies);
      setDraft(null);
      toast('Allergies saved');
    } catch (err) {
      toast(err.response?.data?.message || 'Could not save allergies', 'error');
    } finally {
      setSaving(false);
    }
  };
  const onKeyDown = (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    save();
  };

  return (
    <div className={'allergy-banner' + (allergies.length ? ' allergy-banner-alert' : '')}>
      {draft === null ? (
        <>
          <span><strong>Allergies:</strong> {allergies.length ? allergies.join(', ') : 'none recorded'}</span>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => setDraft(allergies.join(', '))}>{allergies.length ? 'Edit' : 'Add'}</button>
        </>
      ) : (
        <>
          <input autoFocus aria-label="Allergies, separated by commas" placeholder="e.g. Penicillin, Aspirin" value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={onKeyDown} />
          <button type="button" className="btn btn-primary btn-sm" disabled={saving} onClick={save}>Save</button>
          <button type="button" className="btn btn-outline btn-sm" disabled={saving} onClick={() => setDraft(null)}>Cancel</button>
        </>
      )}
    </div>
  );
}
