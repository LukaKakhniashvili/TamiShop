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

  const value = useMemo(
    () => ({
      staff,
      status,
      reload: load,
      can: (permission) => Boolean(staff?.permissions.includes(permission)),
      login: async (email, password) => {
        localStorage.removeItem(TOKEN_KEY);
        const { data } = await api.post('/admin-auth-login', { email, password });
        localStorage.setItem(TOKEN_KEY, data.token);
        setStaff(data.staff);
      },
      changePassword: async (payload) => setStaff((await api.post('/admin-auth-password-change', payload)).data),
      logout: async () => {
        await api.post('/admin-auth-logout').catch(() => {});
        localStorage.removeItem(TOKEN_KEY);
        setStaff(null);
      },
    }),
    [staff, status, load]
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};
export const useAuth = () => useContext(AuthContext);
