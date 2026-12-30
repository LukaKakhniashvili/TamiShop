import { useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../api/axios';
import ReorderButton from '../../components/ReorderButton';
import { EmptyState, Loader, Pagination, formatPrice } from '../../components/ui';
import { paymentMethodLabels, paymentStatusLabels, paymentStatusPill, statusLabels, statusPill } from '../../constants';
import { useRequest } from '../../hooks/useRequest';
import { t } from '../../i18n';
import { longDate } from '../../utils/date';
import LoadError from '../LoadError';
import { orderNumber } from '../Order';

export const OrderCard = ({ order: o }) => (
  <article className="card order-card">
    <div className="order-top">
      <div>
        <h2 className="id">
          <Link to={`/order/${o._id}`}>{t('შეკვეთა')} {orderNumber(o)}</Link>
        </h2>
        <div className="date">{longDate(o.createdAt)}</div>
      </div>
      <div className="pills">
        {o.payment?.status && (
          <span className={`pill ${paymentStatusPill[o.payment.status] || 'pill-neutral'}`}>
            {[paymentMethodLabels[o.payment.method], paymentStatusLabels[o.payment.status]].filter(Boolean).join(' · ')}
          </span>
        )}
        {o.payment?.refundRequired && <span className="pill pill-warning">{t('თანხა დაგიბრუნდებათ')}</span>}
        <span className={`pill ${statusPill[o.status] || 'pill-neutral'}`}>{statusLabels[o.status] || o.status}</span>
      </div>
    </div>
    <div className="order-lines">
      {o.items.map((it, i) => (
        <div key={i}>
          <span>
            {it.name} {it.variantLabel && `(${it.variantLabel})`} <span className="muted">× {it.quantity}</span>
          </span>
          <span>{formatPrice(it.price * it.quantity)}</span>
        </div>
      ))}
    </div>
    <div className="order-total">
      <div className="form-actions">
        <Link to={`/order/${o._id}`} className="btn btn-sm">{t('დეტალები')}</Link>
        <ReorderButton order={o} />
      </div>
      <span>{formatPrice(o.totalPrice)}</span>
    </div>
  </article>
);

const FILTERS = [
  ['', t('ყველა')],
  ['active', t('აქტიური')],
  ['completed', t('დასრულებული')],
  ['cancelled', t('გაუქმებული')],
];

const Orders = () => {
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const { data, error, reload } = useRequest((signal) => api.get('/order-my-list', { params: { page, limit: 10, status: status || undefined }, signal }).then((r) => r.data), `${status}:${page}`, { keep: true });
  if (error) return <LoadError error={error} reload={reload} />;
  if (!data) return <Loader />;
  return (
    <>
      <div className="chips" role="group" aria-label={t('ფილტრი')}>
        {FILTERS.map(([id, label]) => (
          <button key={id} type="button" className={`btn btn-sm ${status === id ? 'btn-dark' : ''}`} aria-pressed={status === id} onClick={() => { setStatus(id); setPage(1); }}>
            {label}
          </button>
        ))}
      </div>
      {data.orders.length ? (
        data.orders.map((o) => <OrderCard key={o._id} order={o} />)
      ) : (
        <EmptyState icon="receipt" title={status ? t('ამ სტატუსით შეკვეთა არ არის') : t('შეკვეთები ჯერ არ გაქვთ')} text={status ? undefined : t('როცა პირველ შეკვეთას გააფორმებთ, ის აქ გამოჩნდება.')}>
          {!status && <Link to="/products" className="btn btn-primary">{t('კატალოგის ნახვა')}</Link>}
        </EmptyState>
      )}
      <Pagination page={data.page} totalPages={data.pages} onChange={setPage} />
    </>
  );
};
export default Orders;
