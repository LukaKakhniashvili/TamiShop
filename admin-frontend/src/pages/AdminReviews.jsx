import { useState } from 'react';
import api, { errorText } from '../api/axios';
import Icon from '../components/Icon';
import StoreLink from '../components/StoreLink';
import { EmptyState, Loader, Pagination, Stars, Tabs } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useConfirmAction, useToast } from '../context/UIContext';
import { useRequest } from '../hooks/useRequest';
import LoadError from '../components/LoadError';

const STATUS = { pending: 'მოსამოწმებელი', approved: 'გამოქვეყნებული', rejected: 'უარყოფილი' };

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
  const moderate = (r, next) => run(() => api.put(`/review-moderate/${r._id}`, { status: next }), next === 'approved' ? 'გამოქვეყნდა' : 'უარყოფილია');
  const remove = async (r) => {
    const done = await confirmAction(() => api.delete(`/review-delete/${r._id}`), { title: 'შეფასების წაშლა', message: `შეფასება სამუდამოდ წაიშლება: „${(r.text || '').slice(0, 80) || `${r.rating} ★`}"`, confirmText: 'წაშლა' });
    if (!done) return;
    toast({ title: 'წაიშალა' });
    reload();
  };
  return (
    <div>
      <div className="admin-head">
        <div>
          <h1>შეფასებები</h1>
          <p>საიტზე ჩანს მხოლოდ გამოქვეყნებული შეფასებები</p>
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
        <EmptyState icon="star" title="შეფასება არ არის" />
      ) : (
        <ul className="form-stack">
          {data.items.map((r) => (
            <li key={r._id} className="card card-pad admin-review">
              <div>
                <strong>{r.displayName}</strong> <span className="muted">{r.user?.email}</span>
                {r.isVerifiedPurchase && <span className="pill pill-success">შეძენილი</span>}
              </div>
              {r.product && <StoreLink slug={r.product.slug} className="link">{r.product.name}</StoreLink>}
              <Stars value={r.rating} />
              {r.text && <p>{r.text}</p>}
              <div className="form-actions">
                {r.status !== 'approved' && can('reviews.approve') && (
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => moderate(r, 'approved')}>
                    <Icon name="check" size={16} /> გამოქვეყნება
                  </button>
                )}
                {r.status !== 'rejected' && can('reviews.reject') && (
                  <button type="button" className="btn btn-sm" onClick={() => moderate(r, 'rejected')}>
                    უარყოფა
                  </button>
                )}
                {can('reviews.delete') && (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => remove(r)}>
                    <Icon name="trash" size={16} /> წაშლა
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
