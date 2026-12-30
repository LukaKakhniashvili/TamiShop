import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import api, { errorText } from '../api/axios';
import LoadError from '../components/LoadError';
import { Filters, PageHead } from '../components/list';
import { NOTIFICATIONS_CHANGED, staffLink } from '../components/NotificationBell';
import { EmptyState, Loader, Pagination } from '../components/ui';
import { useToast } from '../context/UIContext';
import { useList } from '../hooks/useList';
import { longDateTime } from '../utils/date';
import { localized, useTr } from '../utils/i18n';

/** მხოლოდ ის მოვლენები, რომელთა ნახვის უფლებაც თანამშრომელს აქვს — სიას სერვერი არჩევს */
const Notifications = () => {
  const { tr } = useTr();
  const toast = useToast();
  const list = useList('/admin-notification-list', { unread: '' });
  const { reload } = list;
  useEffect(() => {
    window.addEventListener(NOTIFICATIONS_CHANGED, reload);
    return () => window.removeEventListener(NOTIFICATIONS_CHANGED, reload);
  }, [reload]);
  const read = (id) => api.post('/admin-notification-read', id ? { id } : {}).then(() => window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED)), (err) => toast({ type: 'error', title: tr('ვერ შესრულდა', 'Action failed'), description: errorText(err) }));
  return (
    <div>
      <PageHead title={tr('შეტყობინებები', 'Notifications')} text={tr('შეკვეთები, გადახდები, დაბრუნება და მარაგი', 'Orders, payments, returns and stock')}>
        {list.data?.unread > 0 && <button type="button" className="btn btn-sm" onClick={() => read()}>{tr('ყველას წაკითხულად მონიშვნა', 'Mark all as read')}</button>}
      </PageHead>
      <Filters list={list} fields={[{ name: 'unread', label: tr('ჩვენება', 'Show'), type: 'select', options: { true: tr('მხოლოდ წაუკითხავი', 'Unread only') } }]} />
      {list.error ? <LoadError error={list.error} reload={reload} /> : !list.data ? <Loader /> : !list.data.items.length ? <EmptyState icon="bell" title={list.active ? tr('წაუკითხავი არ არის', 'Nothing unread') : tr('შეტყობინება ჯერ არ არის', 'No notifications yet')} /> : (
        <ul className="notice-list card">
          {list.data.items.map((n) => {
            const to = staffLink(n.link);
            return (
              <li key={n._id} className={`${n.read ? '' : 'unread'} ${n.severity}`}>
                <div>
                  {to ? <Link to={to} onClick={() => !n.read && read(n._id)}><strong>{localized(n, 'title')}</strong></Link> : <strong>{localized(n, 'title')}</strong>}
                  <small>{longDateTime(n.createdAt)}</small>
                </div>
                {!n.read && <button type="button" className="btn btn-ghost btn-sm" onClick={() => read(n._id)}>{tr('წაკითხულია', 'Mark as read')}</button>}
              </li>
            );
          })}
        </ul>
      )}
      {list.data && <Pagination page={list.page} totalPages={list.data.pages} onChange={list.setPage} />}
    </div>
  );
};
export default Notifications;
