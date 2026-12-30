import { useState } from 'react';
import api, { errorText } from '../api/axios';
import Icon from '../components/Icon';
import StoreLink from '../components/StoreLink';
import { EmptyState, Loader, Pagination, Stars, Tabs } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useConfirmAction, useToast } from '../context/UIContext';
import { useRequest } from '../hooks/useRequest';
import LoadError from '../components/LoadError';
import { bilingual, tr } from '../utils/i18n';

const STATUS = bilingual({ pending: ['მოსამოწმებელი', 'To review'], approved: ['გამოქვეყნებული', 'Published'], rejected: ['უარყოფილი', 'Rejected'] });

const AdminReviews = () => {
  const { can } = useAuth();
  const toast = useToast();
  const confirmAction = useConfirmAction();
  const [status, setStatus] = useState('pending');
  const [page, setPage] = useState(1);
  const { data, error, reload } = useRequest((signal) => api.get('/review-admin-list', { params: { status, page }, signal }).then((r) => r.data), `${status}:${page}`);
  if (error) return <LoadError error={error} reload={reload} />;
  const run = async (request, title) => {
    try {
      await request();
      toast({ title });
      reload();
    } catch (err) {
      toast({ type: 'error', title: errorText(err) });
    }
  };
  const moderate = (r, next) => run(() => api.put(`/review-moderate/${r._id}`, { status: next }), next === 'approved' ? tr('გამოქვეყნდა', 'Published') : tr('უარყოფილია', 'Rejected'));
  const remove = async (r) => {
    const done = await confirmAction(() => api.delete(`/review-delete/${r._id}`), { title: tr('შეფასების წაშლა', 'Delete review'), message: tr(`შეფასება სამუდამოდ წაიშლება: „${(r.text || '').slice(0, 80) || `${r.rating} ★`}"`, `The review will be permanently deleted: "${(r.text || '').slice(0, 80) || `${r.rating} ★`}"`), confirmText: tr('წაშლა', 'Delete') });
    if (!done) return;
    toast({ title: tr('წაიშალა', 'Deleted') });
    reload();
  };
  return (
    <div>
      <div className="admin-head">
        <div>
          <h1>{tr('შეფასებები', 'Reviews')}</h1>
          <p>{tr('საიტზე ჩანს მხოლოდ გამოქვეყნებული შეფასებები', 'Only published reviews are shown in the store')}</p>
        </div>
      </div>
      <Tabs
        active={status}
        onChange={(s) => {
          setStatus(s);
          setPage(1);
        }}
        tabs={Object.entries(STATUS).map(([id, label]) => ({ id, label, count: id === 'pending' ? data?.pending : undefined }))}
      />
      {!data ? (
        <Loader />
      ) : !data.items.length ? (
        <EmptyState icon="star" title={tr('შეფასება არ არის', 'No reviews')} />
      ) : (
        <ul className="form-stack">
          {data.items.map((r) => (
            <li key={r._id} className="card card-pad admin-review">
              <div>
                <strong>{r.displayName}</strong> <span className="muted">{r.user?.email}</span>
                {r.isVerifiedPurchase && <span className="pill pill-success">{tr('შეძენილი', 'Purchased')}</span>}
              </div>
              {r.product && <StoreLink slug={r.product.slug} className="link">{r.product.name}</StoreLink>}
              <Stars value={r.rating} />
              {r.text && <p>{r.text}</p>}
              <div className="form-actions">
                {r.status !== 'approved' && can('reviews.approve') && (
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => moderate(r, 'approved')}>
                    <Icon name="check" size={16} />{tr(' გამოქვეყნება', ' Publish')}
                  </button>
                )}
                {r.status !== 'rejected' && can('reviews.reject') && (
                  <button type="button" className="btn btn-sm" onClick={() => moderate(r, 'rejected')}>
                    {tr('უარყოფა', 'Reject')}
                  </button>
                )}
                {can('reviews.delete') && (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => remove(r)}>
                    <Icon name="trash" size={16} />{tr(' წაშლა', ' Delete')}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {data && <Pagination page={page} totalPages={data.pages} onChange={setPage} />}
    </div>
  );
};
export default AdminReviews;
