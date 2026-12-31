import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api, { errorText } from '../../api/axios';
import Icon from '../../components/Icon';
import { EmptyState, Loader, Pagination } from '../../components/ui';
import { useNotifications } from '../../context/NotificationsContext';
import { useToast } from '../../context/UIContext';
import { useRequest } from '../../hooks/useRequest';
import { t } from '../../i18n';
import { longDateTime } from '../../utils/date';
import LoadError from '../LoadError';

const LINKS = { order: (id) => `/order/${id}`, return: (id) => `/profile?tab=returns&id=${id}`, account: () => '/profile', product: (id) => `/product/${id}`, cart: () => '/cart', offer: () => '/profile?tab=offers', page: (id) => (/^\/(?!\/)/.test(id || '') ? id : null) };

const Notifications = () => {
  const { setUnread } = useNotifications();
  const navigate = useNavigate();
  const toast = useToast();
  const [page, setPage] = useState(1);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [archive, setArchive] = useState(false);
  const { data, error, reload, setData } = useRequest(
    (signal) => api.get('/notification-list', { params: { page, unread: (!archive && unreadOnly) || undefined, archive: archive || undefined }, signal }).then((r) => { setUnread(r.data.unread); return r.data; }),
    `${page}:${unreadOnly}:${archive}`,
    { keep: true }
  );
  if (error) return <LoadError error={error} reload={reload} />;
  if (!data) return <Loader />;
  const mark = (unread, change) => {
    setUnread(unread);
    setData({ ...data, unread, items: data.items.map(change) });
  };
  const open = async (n) => {
    if (!n.readAt && !archive) {
      try {
        const { data: result } = await api.post(`/notification-read/${n._id}`);
        mark(result.unread, (x) => (x._id === n._id ? { ...x, readAt: new Date().toISOString() } : x));
      } catch (err) {
        toast({ type: 'error', title: errorText(err) });
      }
    }
    const to = LINKS[n.link?.type]?.(n.link.id);
    if (to) navigate(to);
  };
  const readAll = async () => {
    try {
      await api.post('/notification-read-all');
      mark(0, (x) => ({ ...x, readAt: x.readAt || new Date().toISOString() }));
    } catch (err) {
      toast({ type: 'error', title: errorText(err) });
    }
  };
  return (
    <>
      <div className="chips">
        {archive ? <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setArchive(false); setPage(1); }}><Icon name="arrowLeft" size={15} /> {t('ახალი შეტყობინებები')}</button> : <label className="check">
          <input type="checkbox" checked={unreadOnly} onChange={(e) => { setUnreadOnly(e.target.checked); setPage(1); }} />
          <span>{t('მხოლოდ წაუკითხავი')}</span>
        </label>}
        {!archive && data.archived > 0 && <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setArchive(true); setPage(1); }}>{t('ძველი შეტყობინებები ({n})', { n: data.archived })}</button>}
        {!archive && data.unread > 0 && <button type="button" className="btn btn-ghost btn-sm" onClick={readAll}><Icon name="check" size={15} /> {t('ყველას წაკითხულად მონიშვნა')}</button>}
      </div>
      {data.items.length ? (
        <ul className="card notification-list">
          {data.items.map((n) => (
            <li key={n._id}>
              <button type="button" className={n.readAt || archive ? '' : 'unread'} onClick={() => open(n)}>
                <span className="notification-dot" aria-hidden="true" />
                <span>
                  <strong>{n.title}{!n.readAt && <span className="sr-only"> ({t('წაუკითხავი')})</span>}</strong>
                  <span>{n.body}</span>
                  <time dateTime={n.createdAt}>{longDateTime(n.createdAt)}</time>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState icon="bell" title={unreadOnly ? t('წაუკითხავი შეტყობინება არ არის') : t('შეტყობინებები ჯერ არ არის')} />
      )}
      <Pagination page={data.page} totalPages={data.pages} onChange={setPage} />
    </>
  );
};
export default Notifications;
