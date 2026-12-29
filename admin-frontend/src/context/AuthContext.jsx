import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import api, { SESSION_ENDED, TOKEN_KEY } from '../api/axios';

const AuthContext = createContext(null);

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

  const value = useMemo(
    () => ({
      staff,
      status,
      reload: load,
      can: (permission) => Boolean(staff?.permissions.includes(permission)),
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
    }),
    [staff, status, load, startSession]
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};
export const useAuth = () => useContext(AuthContext);
