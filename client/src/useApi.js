import { useEffect, useState } from 'react';
import { apiGet } from './api.js';

// GET isteğini yükleniyor / hata / veri durumlarıyla yönetir.
export function useApi(path) {
  const [state, setState] = useState({ loading: true, error: null, data: null });

  useEffect(() => {
    let active = true;
    setState({ loading: true, error: null, data: null });
    apiGet(path)
      .then((data) => active && setState({ loading: false, error: null, data }))
      .catch((error) => active && setState({ loading: false, error, data: null }));
    return () => {
      active = false;
    };
  }, [path]);

  return state;
}
