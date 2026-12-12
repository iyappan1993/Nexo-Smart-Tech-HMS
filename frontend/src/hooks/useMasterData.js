import { useEffect, useState } from 'react';
import api from '../api/axios';

const cache = {};

// Fetches a master-data list (languages/states/countries) once and reuses it
// across every component that asks for the same type during this session.
// An empty or failed answer is not cached, so the next screen asks again.
export function useMasterDataState(type) {
  const [state, setState] = useState({ items: cache[type] || [], loading: !cache[type], failed: false });

  useEffect(() => {
    if (cache[type]) {
      setState({ items: cache[type], loading: false, failed: false });
      return;
    }
    api.get(`/master-data/${type}`)
      .then((res) => {
        if (res.data.length) cache[type] = res.data;
        setState({ items: res.data, loading: false, failed: false });
      })
      .catch(() => setState({ items: [], loading: false, failed: true }));
  }, [type]);

  return state;
}

export default function useMasterData(type) {
  return useMasterDataState(type).items;
}
