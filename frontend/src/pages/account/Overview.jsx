import { Link } from 'react-router-dom';
import api from '../../api/axios';
import Icon from '../../components/Icon';
import { EmptyState, Loader } from '../../components/ui';
import { returnLabels, returnPill } from '../../constants';
import { useStore } from '../../context/StoreContext';
import { useRequest } from '../../hooks/useRequest';
import { t } from '../../i18n';
import LoadError from '../LoadError';
import { OrderCard } from './Orders';

/** ანგარიშის მთავარი: რა ხდება ახლა და სად წავიდეს მომხმარებელი */
const Overview = () => {
  const { features } = useStore().settings;
  const { data, error, reload } = useRequest((signal) => api.get('/account-overview', { signal }).then((r) => r.data));
  if (error) return <LoadError error={error} reload={reload} />;
  if (!data) return <Loader />;
  const tiles = [
    { to: '/profile?tab=orders', icon: 'receipt', label: t('აქტიური შეკვეთა'), value: data.activeOrders },
    (features.returns || data.activeReturns.length > 0) && { to: '/profile?tab=returns', icon: 'refresh', label: t('მიმდინარე დაბრუნება'), value: data.activeReturns.length },
    features.notifications && { to: '/profile?tab=notifications', icon: 'bell', label: t('წაუკითხავი შეტყობინება'), value: data.unreadNotifications },
    features.wishlist && { to: '/profile?tab=wishlist', icon: 'heart', label: t('სურვილების სიაში'), value: data.wishlistCount },
  ].filter(Boolean);
  return (
    <div className="form-stack">
      <ul className="account-tiles">
        {tiles.map((x) => (
          <li key={x.to}>
            <Link to={x.to} className="card">
              <Icon name={x.icon} size={22} />
              <strong>{x.value}</strong>
              <span>{x.label}</span>
            </Link>
          </li>
        ))}
      </ul>
      {data.activeReturns.length > 0 && (
        <section className="card card-pad form-stack">
          <h2 className="card-title">{t('მიმდინარე დაბრუნებები')}</h2>
          <ul className="plain-list">
            {data.activeReturns.map((r) => (
              <li key={r._id}>
                <Link className="link" to={`/profile?tab=returns&id=${r._id}`}>{r.number}</Link>
                <span className={`pill ${returnPill[r.status]}`}>{returnLabels[r.status]}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <div className="section-head">
        <h2>{t('ბოლო შეკვეთები')}</h2>
        {data.orderCount > data.recentOrders.length && <Link to="/profile?tab=orders" className="link">{t('ყველას ნახვა')} ({data.orderCount})</Link>}
      </div>
      {data.recentOrders.length ? (
        <div>{data.recentOrders.map((o) => <OrderCard key={o._id} order={o} />)}</div>
      ) : (
        <EmptyState icon="receipt" title={t('შეკვეთები ჯერ არ გაქვთ')} text={t('როცა პირველ შეკვეთას გააფორმებთ, ის აქ გამოჩნდება.')}>
          <Link to="/products" className="btn btn-primary">{t('კატალოგის ნახვა')}</Link>
        </EmptyState>
      )}
      <div className="form-actions">
        <Link to="/profile?tab=addresses" className="btn"><Icon name="pin" size={16} /> {t('მისამართები')}</Link>
        <Link to="/profile?tab=info" className="btn"><Icon name="user" size={16} /> {t('პირადი ინფორმაცია')}</Link>
        <Link to="/profile?tab=security" className="btn"><Icon name="lock" size={16} /> {t('უსაფრთხოება')}</Link>
      </div>
    </div>
  );
};
export default Overview;
