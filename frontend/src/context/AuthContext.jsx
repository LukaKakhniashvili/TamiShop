import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import api, { isGateError } from '../api/axios';

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!localStorage.getItem('token')) {
      setLoading(false);
      return;
    }
    api
      .get('/auth-profile')
      .then(({ data }) => setUser(data))
      .catch((err) => {
        // ქსელის შეცდომისას სესია რჩება — მხოლოდ სერვერის უარი აუქმებს
        if ([401, 403].includes(err.response?.status) && !isGateError(err)) localStorage.removeItem('token');
      })
      .finally(() => setLoading(false));
  }, []);

  const authenticate = useCallback(async (path, payload) => {
    const { data } = await api.post(path, payload);
    localStorage.setItem('token', data.token);
    setUser(data.user);
    return data.user;
  }, []);

  /** მიმდინარე პროფილი სერვერიდან (მაგ. checkout-ის გახსნისას) */
  const refreshProfile = useCallback(async (signal) => {
    const { data } = await api.get('/auth-profile', { signal });
    setUser(data);
    return data;
  }, []);

  const updateProfile = useCallback(async (payload) => {
    const { data } = await api.put('/auth-profile-update', payload);
    setUser((u) => ({ ...u, ...data }));
    return data;
  }, []);

  const changePassword = useCallback(async (payload) => {
    const { data } = await api.put('/auth-password-change', payload);
    localStorage.setItem('token', data.token);
    setUser((u) => ({ ...u, hasPassword: true }));
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem('token');
    setUser(null);
  }, []);

  const value = useMemo(
    () => ({
      user,
      loading,
      loginWithGoogle: (credential) => authenticate('/auth-google-login', { credential }),
      login: (email, password) => authenticate('/auth-login', { email, password }),
      register: (data) => authenticate('/auth-register', data),
      resetPassword: (token, password) => authenticate('/auth-password-reset', { token, password }),
      changePassword,
      updateProfile,
      refreshProfile,
      logout,
      setUser,
    }),
    [user, loading, authenticate, changePassword, updateProfile, refreshProfile, logout]
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => useContext(AuthContext);
