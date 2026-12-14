import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { apiGet, apiPost, tokenStore } from './api.js';

// Oturum durumu: loading | anonymous | authenticated
const AuthContext = createContext(null);

const anonymous = (notice = null) => ({ status: 'anonymous', user: null, groupId: null, isLeader: false, notice });

export function AuthProvider({ children }) {
  const [session, setSession] = useState(() => (tokenStore.get() ? { ...anonymous(), status: 'loading' } : anonymous()));

  const apply = useCallback((data) => {
    setSession({ status: 'authenticated', user: data.user, groupId: data.groupId, isLeader: data.isLeader, notice: null });
    return data;
  }, []);

  const refresh = useCallback(() => apiGet('/auth/me').then(apply), [apply]);

  useEffect(() => {
    if (!tokenStore.get()) return;
    refresh().catch((err) => {
      tokenStore.clear();
      setSession(anonymous(err.status === 401 ? err.message : null));
    });
  }, [refresh]);

  useEffect(() => {
    const onExpired = (e) => setSession(anonymous(e.detail));
    window.addEventListener('oturum-bitti', onExpired);
    return () => window.removeEventListener('oturum-bitti', onExpired);
  }, []);

  const value = useMemo(() => ({
    ...session,
    refresh,
    async login(email, password) {
      const data = await apiPost('/auth/login', { email, password });
      tokenStore.set(data.token);
      return apply(data);
    },
    async register(fullName, email, password) {
      const data = await apiPost('/auth/register', { fullName, email, password });
      tokenStore.set(data.token);
      return apply(data);
    },
    logout() {
      tokenStore.clear();
      setSession(anonymous());
    },
  }), [session, refresh, apply]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);

// FR-01: role göre yönlendirilecek ana panel
export const homePath = (user) => (user?.role === 'ADVISOR' ? '/danisman' : '/ogrenci');
