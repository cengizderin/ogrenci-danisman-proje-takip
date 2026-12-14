import { useCallback, useEffect, useState } from 'react';
import { apiGet } from './api.js';

// GET isteğini yükleniyor / hata / veri durumlarıyla yönetir; reload() ile yeniden yükler.
// path null ise istek yapılmaz.
export function useApi(path) {
  const [state, setState] = useState({ loading: Boolean(path), error: null, data: null });
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!path) {
      setState({ loading: false, error: null, data: null });
      return undefined;
    }
    let active = true;
    setState((s) => ({ ...s, loading: s.data === null, error: null }));
    apiGet(path)
      .then((data) => active && setState({ loading: false, error: null, data }))
      .catch((error) => active && setState({ loading: false, error, data: null }));
    return () => {
      active = false;
    };
  }, [path, version]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);
  return { ...state, reload };
}

// Form gönderimi: meşgul durumu, hata ve başarı mesajı
export function useAction() {
  const [state, setState] = useState({ busy: false, error: null, success: null });
  const run = useCallback(async (fn, successMessage) => {
    setState({ busy: true, error: null, success: null });
    try {
      const result = await fn();
      setState({ busy: false, error: null, success: successMessage || null });
      return result;
    } catch (error) {
      setState({ busy: false, error: error.message, success: null });
      return undefined;
    }
  }, []);
  const reset = useCallback(() => setState({ busy: false, error: null, success: null }), []);
  return { ...state, run, reset };
}
