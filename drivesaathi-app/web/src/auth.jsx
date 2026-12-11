import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { get, post, getToken, setToken, setUnauthorizedHandler } from './api.js';

const AuthCtx = createContext(null);
const ConfigCtx = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);
  const [notice, setNotice] = useState(null);
  const [config, setConfig] = useState(null);

  const refresh = useCallback(async () => {
    if (!getToken()) { setUser(null); return null; }
    try {
      const { user: u } = await get('/auth/me');
      setUser(u);
      return u;
    } catch (e) {
      if (e.status === 401 || e.status === 403) { setToken(null); setUser(null); }
      return null;
    }
  }, []);

  useEffect(() => {
    setUnauthorizedHandler((msg) => { setToken(null); setUser(null); if (msg) setNotice(msg); });
    Promise.all([refresh(), get('/public/config').then(setConfig).catch(() => setConfig({ districts: [], popularTrips: [], pricing: null }))])
      .finally(() => setReady(true));
  }, [refresh]);

  const signIn = useCallback((token, u) => { setToken(token); setUser(u); }, []);
  const signOut = useCallback(async () => {
    try { await post('/auth/logout'); } catch { /* ignore */ }
    setToken(null); setUser(null);
  }, []);

  const value = useMemo(() => ({ user, ready, refresh, signIn, signOut, notice, setNotice, setUser }), [user, ready, refresh, signIn, signOut, notice]);
  return (
    <ConfigCtx.Provider value={config}>
      <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>
    </ConfigCtx.Provider>
  );
}

export const useAuth = () => useContext(AuthCtx);
export const useConfig = () => useContext(ConfigCtx);
