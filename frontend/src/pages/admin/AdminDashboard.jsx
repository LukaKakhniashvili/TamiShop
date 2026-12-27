import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import Icon from '../../components/Icon';
import useSeo from '../../hooks/useSeo';
import { getInitials } from '../../components/ui';

const links = [
  { to: '/admin/products', label: 'პროდუქტები', icon: 'box' },
  { to: '/admin/categories', label: 'კატეგორიები', icon: 'grid' },
  { to: '/admin/brands', label: 'ბრენდები', icon: 'tag' },
  { to: '/admin/orders', label: 'შეკვეთები', icon: 'receipt' },
  { to: '/admin/banners', label: 'ბანერები', icon: 'monitor' },
  { to: '/admin/campaigns', label: 'კამპანიები', icon: 'clock' },
  { to: '/admin/promo-codes', label: 'პრომოკოდები', icon: 'gift' },
  { to: '/admin/bundles', label: 'კომპლექტები', icon: 'plus' },
  { to: '/admin/reviews', label: 'შეფასებები', icon: 'star' },
  { to: '/admin/users', label: 'მომხმარებლები', icon: 'users' },
  { to: '/admin/settings', label: 'პარამეტრები', icon: 'settings' },
];

const AdminDashboard = () => {
  const { user } = useAuth();
  useSeo({ title: 'სამართავი პანელი', noindex: true });

  return (
    <div className="container page admin">
      <aside className="card admin-side">
        <div className="admin-side-head">
          <span className="avatar">{getInitials(user)}</span>
          <div style={{ minWidth: 0 }}>
            <strong>სამართავი პანელი</strong>
            <span>{user?.role === 'admin' ? 'ადმინისტრატორი' : 'მენეჯერი'}</span>
          </div>
        </div>
        <nav className="admin-nav">
          {links.map((l) => (
            <NavLink key={l.to} to={l.to} className={({ isActive }) => (isActive ? 'active' : '')}>
              <Icon name={l.icon} size={18} />
              {l.label}
            </NavLink>
          ))}
        </nav>
      </aside>
      <div style={{ minWidth: 0 }}>
        <Outlet />
      </div>
    </div>
  );
};

export default AdminDashboard;
