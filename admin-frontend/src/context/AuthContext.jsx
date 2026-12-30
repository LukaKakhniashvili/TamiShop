import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import api, { FORBIDDEN, SESSION_ENDED, TOKEN_KEY } from '../api/axios';

const AuthContext = createContext(null);

const REFRESH_MS = 15 * 1000;

/** თანამშრომლის სესია. can(უფლება) მხოლოდ იმას განსაზღვრავს, რა ჩანს — წვდომას სერვერი ამოწმებს */
export const AuthProvider = ({ children }) => {
  const [staff, setStaff] = useState(null);
  const [status, setStatus] = useState('loading'); // loading | ready | error

  const load = useCallback(() => {
    if (!localStorage.getItem(TOKEN_KEY)) return setStatus('ready');
    setStatus('loading');
    return api.get('/admin-auth-profile').then(
      ({ data }) => {
        setStaff(data);
        setStatus('ready');
      },
      // უარყოფილ სესიას SESSION_ENDED ასუფთავებს; ქსელის შეცდომისას სესია რჩება
      (err) => setStatus(err.response?.status === 401 ? 'ready' : 'error')
    );
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const end = () => {
      localStorage.removeItem(TOKEN_KEY);
      setStaff(null);
    };
    // სხვა ჩანართში გასვლა
    const onStorage = (e) => e.key === TOKEN_KEY && !e.newValue && setStaff(null);
    window.addEventListener(SESSION_ENDED, end);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(SESSION_ENDED, end);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  /** უფლებების ჩუმი განახლება: ეკრანი რჩება, შეცვლილი უფლება მაშინვე აისახება */
  const refreshedAt = useRef(0);
  const refresh = useCallback(async ({ force = false } = {}) => {
    if (!localStorage.getItem(TOKEN_KEY) || (!force && Date.now() - refreshedAt.current < REFRESH_MS)) return;
    refreshedAt.current = Date.now();
    // უარყოფილ სესიას SESSION_ENDED ასუფთავებს; ქსელის შეცდომისას ძველი მონაცემი რჩება
    const data = await api.get('/admin-auth-profile').then((r) => r.data, () => null);
    if (data && localStorage.getItem(TOKEN_KEY)) setStaff((prev) => (prev && JSON.stringify(prev) !== JSON.stringify(data) ? data : prev));
  }, []);
  useEffect(() => {
    const onForbidden = () => refresh({ force: true });
    const onFocus = () => document.visibilityState === 'visible' && refresh();
    window.addEventListener(FORBIDDEN, onForbidden);
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      window.removeEventListener(FORBIDDEN, onForbidden);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, [refresh]);

  /** სრული სესია. აბრუნებს false-ს, თუ მოწყობილობის დამახსოვრება მოითხოვეს, მაგრამ ბრაუზერმა cookie არ შეინახა */
  const startSession = useCallback(async ({ token, staff: account, trustedDeviceId }) => {
    localStorage.setItem(TOKEN_KEY, token);
    setStaff(account);
    if (!trustedDeviceId) return true;
    try {
      const { data } = await api.get('/admin-auth-device-list');
      if (data.devices.some((d) => d.current)) return true;
      await api.delete(`/admin-auth-device-revoke/${trustedDeviceId}`);
      return false;
    } catch {
      return true;
    }
  }, []);

  const value = useMemo(() => {
    const granted = new Set(staff?.permissions);
    const hasPermission = (permission) => granted.has(permission);
    return {
      staff,
      status,
      reload: load,
      refresh,
      hasPermission,
      hasAllPermissions: (list) => list.every(hasPermission),
      hasAnyPermission: (list) => list.some(hasPermission),
      can: (permission) => (Array.isArray(permission) ? permission.some(hasPermission) : hasPermission(permission)), // სია — რომელიმე მაინც
      // პაროლის ეტაპი
      login: async (email, password) => {
        localStorage.removeItem(TOKEN_KEY);
        const { data } = await api.post('/admin-auth-login', { email, password });
        if (data.token) startSession(data);
        return data.mfa; // მეორე ეტაპი (pages/Login.jsx); სანდო მოწყობილობაზე — undefined
      },
      startSession,
      changePassword: async (payload) => setStaff((await api.post('/admin-auth-password-change', payload)).data),
      logout: async ({ forgetDevice = false } = {}) => {
        await api.post('/admin-auth-logout', { forgetDevice }).catch(() => {});
        localStorage.removeItem(TOKEN_KEY);
        setStaff(null);
      },
    };
  }, [staff, status, load, refresh, startSession]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};
export const useAuth = () => useContext(AuthContext);
