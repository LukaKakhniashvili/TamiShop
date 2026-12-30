import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import api from '../api/axios';
import { useAuth } from './AuthContext';
import { useStore } from './StoreContext';

const NotificationsContext = createContext(null);
const POLL_MS = 60 * 1000;

/** წაუკითხავი შეტყობინებების რაოდენობა ზარისთვის; ფონურ ჩანართში სერვერს არ ეკითხება */
export const NotificationsProvider = ({ children }) => {
  const { user } = useAuth();
  const { settings } = useStore();
  const [unread, setUnread] = useState(0);
  const enabled = Boolean(user) && settings.features.notifications;
  const userId = user?._id;
  useEffect(() => {
    setUnread(0);
    if (!enabled) return undefined;
    const load = () => document.visibilityState === 'visible' && api.get('/notification-count').then(({ data }) => setUnread(data.unread), () => {});
    load();
    const timer = setInterval(load, POLL_MS);
    document.addEventListener('visibilitychange', load);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', load);
    };
  }, [enabled, userId]);
  const value = useMemo(() => ({ enabled, unread, setUnread }), [enabled, unread]);
  return <NotificationsContext.Provider value={value}>{children}</NotificationsContext.Provider>;
};
export const useNotifications = () => useContext(NotificationsContext);
