import { useEffect, useState } from 'react';
import api from '../api/axios';

const cache = {};

// Fetches a master-data list (languages/states/countries) once and reuses it
// across every component that asks for the same type during this session.
export default function useMasterData(type) {
  const [items, setItems] = useState(cache[type] || []);

  useEffect(() => {
    if (cache[type]) {
      setItems(cache[type]);
      return;
    }
    api.get(`/master-data/${type}`).then((res) => {
      cache[type] = res.data;
      setItems(res.data);
    });
  }, [type]);

  return items;
}
