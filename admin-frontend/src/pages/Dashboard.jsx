import { Link } from 'react-router-dom';
import api from '../api/axios';
import Icon from '../components/Icon';
import LoadError from '../components/LoadError';
import { Loader, formatPrice } from '../components/ui';
import { orderStatuses, statusLabels, statusPill } from '../constants';
import { useAuth } from '../context/AuthContext';
import { useRequest } from '../hooks/useRequest';
import { longDateTime } from '../utils/date';
import { useTr } from '../utils/i18n';

const Stat = ({ icon, tone = '', label, value, to }) => (
  <Link to={to} className="card stat">
    <span className={`stat-icon ${tone}`}><Icon name={icon} size={20} /></span>
    <div>
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  </Link>
);

const Dashboard = () => {
  const { tr } = useTr();
  const { staff } = useAuth();
  const { data, error, reload } = useRequest((signal) => api.get('/admin-dashboard', { signal }).then((r) => r.data));
  if (error) return <LoadError error={error} reload={reload} />;
  if (!data) return <Loader />;
  const { orders, products, pendingReviews, recentOrders, inventory } = data;
  return (
    <div>
      <div className="admin-head">
        <div>
          <h1>{tr('გამარჯობა', 'Hello')}, {staff.firstName}</h1>
          {orders && <p>{tr(`დღეს შემოვიდა ${orders.today} შეკვეთა`, `Orders today: ${orders.today}`)}</p>}
        </div>
      </div>
      <div className="stats">
        {orders && <Stat icon="alert" tone="warn" label={tr(tr('შეკვეთა მოლოდინში', 'Pending orders'), 'Pending orders')} value={orders.pending} to="/orders" />}
        {pendingReviews !== null && <Stat icon="star" label={tr(tr('მოსამოწმებელი შეფასება', 'Reviews to check'), 'Reviews to check')} value={pendingReviews} to="/reviews" />}
        {products && <Stat icon="box" label={tr(tr('ამოწურული პროდუქტი', 'Products out of stock'), 'Products out of stock')} value={`${products.outOfStock} / ${products.active}`} to="/products" />}
        {inventory && <Stat icon="alert" tone={inventory.lowStock ? 'warn' : ''} label={tr(tr('დაბალი მარაგი', 'Low stock'), 'Low stock')} value={inventory.lowStock} to="/inventory?status=low_stock" />}
        {inventory && <Stat icon="list" tone={inventory.outOfStock ? 'warn' : ''} label={tr(tr('ამოწურული პოზიცია', 'Items out of stock'), 'Items out of stock')} value={`${inventory.outOfStock} / ${inventory.total}`} to="/inventory?status=out_of_stock" />}
        {orders && <Stat icon="card" tone="ok" label={tr(tr('შემოსავალი სულ', 'Total revenue'), 'Total revenue')} value={formatPrice(orders.revenue)} to="/orders" />}
      </div>
      {orders && <div className="dashboard-grid">
        <section className="card card-pad">
          <h2 className="card-title">{tr(tr('ბოლო შეკვეთები', 'Recent orders'), 'Recent orders')}</h2>
          <ul className="recent-orders">
            {recentOrders.map((o) => (
              <li key={o._id}>
                <div>
                  <strong>{o.orderNumber || `#${o._id.slice(-6).toUpperCase()}`}</strong>
                  <span className="muted">{o.customerInfo.firstName} {o.customerInfo.lastName} · {longDateTime(o.createdAt)}</span>
                </div>
                <span className={`pill ${statusPill[o.status]}`}>{statusLabels[o.status]}</span>
                <strong>{formatPrice(o.totalPrice)}</strong>
              </li>
            ))}
            {!recentOrders.length && <li className="muted">{tr(tr('შეკვეთები ჯერ არ არის', 'No orders yet'), 'No orders yet')}</li>}
          </ul>
          <Link to="/orders" className="link">{tr(tr('ყველა შეკვეთა', 'All orders'), 'All orders')}</Link>
        </section>
        <section className="card card-pad">
          <h2 className="card-title">{tr(tr('შეკვეთები სტატუსით', 'Orders by status'), 'Orders by status')}</h2>
          <dl className="summary-details">
            {orderStatuses.map((s) => (
              <div key={s}><dt>{statusLabels[s]}</dt><dd>{orders.byStatus[s] || 0}</dd></div>
            ))}
          </dl>
        </section>
      </div>}
      {!orders && !products && !inventory && pendingReviews === null && <p className="muted">{tr(tr('აქ გამოჩნდება შეკვეთების, პროდუქტებისა და შეფასებების მონაცემები, როცა მათი ნახვის უფლება გექნებათ.', 'Order, product and review figures appear here once you have permission to view them.'), 'Order, product and review figures appear here once you have permission to view them.')}</p>}
    </div>
  );
};
export default Dashboard;
