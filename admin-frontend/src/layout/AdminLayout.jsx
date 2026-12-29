import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import Icon from '../components/Icon';
import Logo from '../components/Logo';
import Overlay, { useDismiss } from '../components/Overlay';
import { Loader, getInitials } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import useTheme from '../hooks/useTheme';
import { MODULES } from '../modules';
import { roleName } from '../utils/i18n';

const Navigation = () => {
  const { can } = useAuth();
  let group = '';
  return (
    <nav className="side-nav" aria-label="განყოფილებები">
      {MODULES.map((m) => {
        if (m.group) group = m.group;
        if (!can(m.permission)) return null;
        const heading = group;
        group = ''; // სათაური ჩანს ჯგუფის პირველ ხელმისაწვდომ განყოფილებასთან
        return (
          <div key={m.path}>
            {heading && <h2>{heading}</h2>}
            <NavLink to={m.path}>
              <Icon name={m.icon} size={18} /> {m.label}
            </NavLink>
          </div>
        );
      })}
    </nav>
  );
};

const ProfileMenu = () => {
  const { staff, logout } = useAuth();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(ref, open, close);
  useEffect(close, [location, close]);
  return (
    <div className="user-menu" ref={ref}>
      <button type="button" className="staff-button" aria-expanded={open} aria-controls="staff-menu" onClick={() => setOpen(!open)}>
        <span className="avatar">{getInitials(staff)}</span>
        <span className="staff-name">
          <strong>{staff.firstName} {staff.lastName}</strong>
          <small>{roleName(staff.role)}</small>
        </span>
        <Icon name="chevronDown" size={16} />
      </button>
      {open && (
        <div className="dropdown" id="staff-menu">
          <div className="dropdown-head">
            <strong>{staff.firstName} {staff.lastName}</strong>
            <span>{staff.email}</span>
          </div>
          <Link to="/profile" className="dropdown-item">
            <Icon name="user" size={18} /> პროფილი და უსაფრთხოება
          </Link>
          <button type="button" className="dropdown-item danger" onClick={() => logout()}>
            <Icon name="logout" size={18} /> გასვლა
          </button>
          <button type="button" className="dropdown-item danger" onClick={() => logout({ forgetDevice: true })}>
            <Icon name="lock" size={18} /> გასვლა და მოწყობილობის დავიწყება
          </button>
        </div>
      )}
    </div>
  );
};

const AdminLayout = () => {
  const { pathname } = useLocation();
  const { refresh } = useAuth();
  const [menu, setMenu] = useState(false);
  const [theme, toggleTheme] = useTheme();
  const closeMenu = useCallback(() => setMenu(false), []);
  useEffect(() => {
    closeMenu();
    window.scrollTo({ top: 0 });
    refresh();
  }, [pathname, closeMenu, refresh]);
  const module = MODULES.find((m) => m.path === pathname);
  const title = module?.label || (pathname === '/profile' ? 'პროფილი' : '');
  const themeLabel = theme === 'light' ? 'მუქი თემა' : 'ღია თემა';
  return (
    <div className="shell">
      <a href="#content" className="skip-link">გადასვლა შიგთავსზე</a>
      <aside className="sidebar">
        <Logo />
        <Navigation />
      </aside>
      <div className="shell-main">
        <header className="topbar">
          <button type="button" className="icon-btn menu-button" aria-label="მენიუ" aria-expanded={menu} onClick={() => setMenu(true)}>
            <Icon name="menu" size={22} />
          </button>
          <nav className="crumbs" aria-label="ნავიგაციის ბილიკი">
            <Link to="/">პანელი</Link>
            {title && (
              <>
                <Icon name="chevronRight" size={14} />
                <span aria-current="page">{title}</span>
              </>
            )}
          </nav>
          <button type="button" className="icon-btn" onClick={toggleTheme} aria-label={themeLabel} title={themeLabel}>
            <Icon name={theme === 'light' ? 'moon' : 'sun'} size={19} />
          </button>
          <ProfileMenu />
        </header>
        <main id="content" className="content" tabIndex={-1}>
          <Suspense fallback={<Loader />}>
            <Outlet />
          </Suspense>
        </main>
      </div>
      <Overlay open={menu} onClose={closeMenu} side="left" title="Arigato Admin" className="side-drawer">
        <Navigation />
      </Overlay>
    </div>
  );
};
export default AdminLayout;
