import { Link } from 'react-router-dom';
import api from '../api/axios';
import Icon from '../components/Icon';
import LoadError from '../components/LoadError';
import { Loader, formatPrice } from '../components/ui';
import { orderStatuses, statusLabels, statusPill } from '../constants';
import { useAuth } from '../context/AuthContext';
import { useRequest } from '../hooks/useRequest';
import { longDateTime } from '../utils/date';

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
  const { staff } = useAuth();
  const { data, error, reload } = useRequest((signal) => api.get('/admin-dashboard', { signal }).then((r) => r.data));
  if (error) return <LoadError error={error} reload={reload} />;
  if (!data) return <Loader />;
  const { orders, products, pendingReviews, recentOrders, inventory } = data;
  return (
    <div>
      <div className="admin-head">
        <div>
          <h1>გამარჯობა, {staff.firstName}</h1>
          {orders && <p>დღეს შემოვიდა {orders.today} შეკვეთა</p>}
        </div>
      </div>
      <div className="stats">
        {orders && <Stat icon="alert" tone="warn" label="შეკვეთა მოლოდინში" value={orders.pending} to="/orders" />}
        {pendingReviews !== null && <Stat icon="star" label="მოსამოწმებელი შეფასება" value={pendingReviews} to="/reviews" />}
        {products && <Stat icon="box" label="ამოწურული პროდუქტი" value={`${products.outOfStock} / ${products.active}`} to="/products" />}
        {inventory && <Stat icon="alert" tone={inventory.lowStock ? 'warn' : ''} label="დაბალი მარაგი" value={inventory.lowStock} to="/inventory?status=low_stock" />}
        {inventory && <Stat icon="list" tone={inventory.outOfStock ? 'warn' : ''} label="ამოწურული პოზიცია" value={`${inventory.outOfStock} / ${inventory.total}`} to="/inventory?status=out_of_stock" />}
        {orders && <Stat icon="card" tone="ok" label="შემოსავალი სულ" value={formatPrice(orders.revenue)} to="/orders" />}
      </div>
      {orders && <div className="dashboard-grid">
        <section className="card card-pad">
          <h2 className="card-title">ბოლო შეკვეთები</h2>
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
            {!recentOrders.length && <li className="muted">შეკვეთები ჯერ არ არის</li>}
          </ul>
          <Link to="/orders" className="link">ყველა შეკვეთა</Link>
        </section>
        <section className="card card-pad">
          <h2 className="card-title">შეკვეთები სტატუსით</h2>
          <dl className="summary-details">
            {orderStatuses.map((s) => (
              <div key={s}><dt>{statusLabels[s]}</dt><dd>{orders.byStatus[s] || 0}</dd></div>
            ))}
          </dl>
        </section>
      </div>}
      {!orders && !products && !inventory && pendingReviews === null && <p className="muted">აქ გამოჩნდება შეკვეთების, პროდუქტებისა და შეფასებების მონაცემები, როცა მათი ნახვის უფლება გექნებათ.</p>}
    </div>
  );
};
export default Dashboard;
