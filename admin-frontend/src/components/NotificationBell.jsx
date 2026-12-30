import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import api from '../api/axios';
import { shortDateTime } from '../utils/date';
import { localized, useTr } from '../utils/i18n';
import Icon from './Icon';
import { useDismiss } from './Overlay';

const POLL_MS = 60 * 1000;
/** ბმული პანელის შესაბამის გვერდზე; გახსნას იმ გვერდის საკუთარი უფლება სჭირდება */
const TARGETS = { order: '/orders?open=', return: '/returns?open=', transaction: '/transactions?open=', refund: '/returns?tab=refunds&open=', inventory: '/inventory', delivery: '/notification-history?status=failed' };
export const staffLink = (link) => {
  const base = TARGETS[link?.type];
  return base?.endsWith('=') ? `${base}${link.id}` : base;
};
export const NOTIFICATIONS_CHANGED = 'arigato-admin:notifications';

const NotificationBell = () => {
  const { tr } = useTr();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const [data, setData] = useState({ items: [], unread: 0 });
  const ref = useRef(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(ref, open, close);
  useEffect(close, [pathname, close]);
  const load = useCallback(() => {
    if (document.visibilityState !== 'visible') return;
    api.get('/admin-notification-list', { params: { limit: 6 } }).then((r) => setData(r.data), () => {});
  }, []);
  useEffect(() => {
    load();
    const timer = setInterval(load, POLL_MS);
    window.addEventListener(NOTIFICATIONS_CHANGED, load);
    document.addEventListener('visibilitychange', load);
    return () => {
      clearInterval(timer);
      window.removeEventListener(NOTIFICATIONS_CHANGED, load);
      document.removeEventListener('visibilitychange', load);
    };
  }, [load]);
  const read = (id) => api.post('/admin-notification-read', id ? { id } : {}).then(() => window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED)), () => {});
  const label = data.unread ? tr(`შეტყობინებები, წაუკითხავი: ${data.unread}`, `Notifications, ${data.unread} unread`) : tr('შეტყობინებები', 'Notifications');
  return (
    <div className="user-menu" ref={ref}>
      <button type="button" className="icon-btn bell" aria-label={label} title={label} aria-expanded={open} aria-controls="staff-notifications" onClick={() => setOpen(!open)}>
        <Icon name="bell" size={19} />
        {data.unread > 0 && <span className="bell-count" aria-hidden="true">{data.unread > 99 ? '99+' : data.unread}</span>}
      </button>
      {open && (
        <div className="dropdown bell-panel" id="staff-notifications">
          <div className="dropdown-head bell-head">
            <strong>{tr('შეტყობინებები', 'Notifications')}</strong>
            {data.unread > 0 && <button type="button" className="link" onClick={() => read()}>{tr('ყველას წაკითხვა', 'Mark all as read')}</button>}
          </div>
          <ul className="notice-list">
            {data.items.map((n) => (
              <li key={n._id} className={n.read ? '' : 'unread'}>
                <Link to={staffLink(n.link) || '/notifications'} onClick={() => !n.read && read(n._id)}>
                  <strong>{localized(n, 'title')}</strong>
                  <small>{shortDateTime(n.createdAt)}</small>
                </Link>
              </li>
            ))}
            {!data.items.length && <li className="empty">{tr('შეტყობინება ჯერ არ არის', 'No notifications yet')}</li>}
          </ul>
          <Link to="/notifications" className="dropdown-item">{tr('ყველა შეტყობინება', 'All notifications')}</Link>
        </div>
      )}
    </div>
  );
};
export default NotificationBell;
