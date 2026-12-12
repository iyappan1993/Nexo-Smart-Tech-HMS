import api from '../api/axios';

// Posts a prescription or sale. If the server reports a recorded allergy, asks before sending it again;
// cancelling leaves the original error for the caller to show.
export async function postWithAllergyCheck(confirm, url, body, confirmText) {
  try {
    return await api.post(url, body);
  } catch (err) {
    if (err.response?.data?.code !== 'ALLERGY') throw err;
    if (!(await confirm({ title: 'Allergy warning', message: err.response.data.message, confirmText, focusCancel: true }))) throw err;
    return api.post(url, { ...body, confirmAllergy: true });
  }
}
