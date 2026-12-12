const MAX_ALLERGIES = 20;
const MAX_LENGTH = 60;

// Checks a list sent by the client. Returns { allergies } (trimmed, no repeats) or { error }.
function cleanAllergies(input) {
  if (!Array.isArray(input)) return { error: 'Allergies must be a list' };
  const unique = new Map();
  for (const value of input) {
    const text = String(value || '').trim().replace(/\s+/g, ' ');
    if (!text) continue;
    if (text.length < 3) return { error: `"${text}" is too short - enter the full name of the allergy` };
    if (text.length > MAX_LENGTH) return { error: `An allergy cannot exceed ${MAX_LENGTH} characters` };
    unique.set(text.toLowerCase(), text);
  }
  if (unique.size > MAX_ALLERGIES) return { error: `You can record up to ${MAX_ALLERGIES} allergies` };
  return { allergies: [...unique.values()] };
}

// Name matching only: the recorded allergy against the medicine's brand and generic names. It does not know
// drug families (a "Penicillin" allergy will not flag "Amoxicillin"), so it backs up, not replaces, the clinician.
function findAllergyConflicts(allergies = [], medicines = []) {
  const conflicts = [];
  for (const medicine of medicines) {
    const names = [medicine.name, medicine.genericName].map((n) => String(n || '').trim().toLowerCase()).filter((n) => n.length >= 3);
    const allergy = allergies.find((a) => {
      const term = String(a).trim().toLowerCase();
      return term.length >= 3 && names.some((n) => n.includes(term) || term.includes(n));
    });
    if (allergy) conflicts.push({ medicine: medicine.name, allergy });
  }
  return conflicts;
}

module.exports = { cleanAllergies, findAllergyConflicts };
