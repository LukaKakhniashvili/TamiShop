import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import Icon from '../components/Icon';
import Logo from '../components/Logo';
import NotificationBell from '../components/NotificationBell';
import Overlay, { useDismiss } from '../components/Overlay';
import { Loader, getInitials } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import useTheme from '../hooks/useTheme';
import { GROUPS, MODULES, NOTIFICATION_PERMISSIONS } from '../modules';
import { roleName, useLanguage, useTr } from '../utils/i18n';

const NAV_KEY = 'arigato_admin_nav';
const savedGroups = () => {
  try {
    return JSON.parse(localStorage.getItem(NAV_KEY)) || {};
  } catch {
    return {};
  }
};
/** ჯგუფი იკეცება; მიმდინარე გვერდის ჯგუფი გვერდის გახსნისას ყოველთვის ღიაა */
const Navigation = () => {
  const { can } = useAuth();
  const { tr } = useTr();
  const { pathname } = useLocation();
  const [state, setState] = useState(savedGroups);
  const current = GROUPS.find((g) => g.items.some((m) => m.path === pathname))?.key;
  useEffect(() => {
    if (current) setState((s) => (s[current] === false ? { ...s, [current]: true } : s));
  }, [current, pathname]);
  const toggle = (key, open) => {
    const next = { ...state, [key]: open };
    setState(next);
    try {
      localStorage.setItem(NAV_KEY, JSON.stringify(next));
    } catch {
      /* მდგომარეობა მხოლოდ გვერდის განახლებამდე დარჩება */
    }
  };
  return (
    <nav className="side-nav" aria-label={tr('განყოფილებები', 'Sections')}>
      {GROUPS.map((g) => {
        const items = g.items.filter((m) => can(m.permission));
        if (!items.length) return null;
        const open = !g.label || (state[g.key] ?? (['commerce', 'catalog'].includes(g.key) || g.key === current));
        return (
          <div key={g.key} className="nav-group">
            {g.label && (
              <button type="button" className="nav-group-toggle" aria-expanded={open} onClick={() => toggle(g.key, !open)}>
                {g.label} <Icon name="chevronDown" size={14} />
              </button>
            )}
            {open && items.map((m) => (
              <NavLink key={m.path} to={m.path}>
                <Icon name={m.icon} size={18} /> {m.label}
              </NavLink>
            ))}
          </div>
        );
      })}
    </nav>
  );
};

const ProfileMenu = () => {
  const { staff, logout } = useAuth();
  const { tr, lang } = useTr();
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
          <small>{roleName(staff.role, lang)}</small>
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
            <Icon name="user" size={18} /> {tr('პროფილი და უსაფრთხოება', 'Profile and security')}
          </Link>
          <button type="button" className="dropdown-item danger" onClick={() => logout()}>
            <Icon name="logout" size={18} /> {tr('გასვლა', 'Sign out')}
          </button>
          <button type="button" className="dropdown-item danger" onClick={() => logout({ forgetDevice: true })}>
            <Icon name="lock" size={18} /> {tr('გასვლა და მოწყობილობის დავიწყება', 'Sign out and forget this device')}
          </button>
        </div>
      )}
    </div>
  );
};

const AdminLayout = () => {
  const { pathname } = useLocation();
  const { can, refresh } = useAuth();
  const { lang, toggle: toggleLanguage } = useLanguage();
  const { tr } = useTr();
  const [menu, setMenu] = useState(false);
  const [theme, toggleTheme] = useTheme();
  const closeMenu = useCallback(() => setMenu(false), []);
  useEffect(() => {
    closeMenu();
    window.scrollTo({ top: 0 });
    refresh();
  }, [pathname, closeMenu, refresh]);
  const module = MODULES.find((m) => m.path === pathname);
  const title = module?.label || (pathname === '/profile' ? tr('პროფილი', 'Profile') : '');
  const themeLabel = theme === 'light' ? tr('მუქი თემა', 'Dark theme') : tr('ღია თემა', 'Light theme');
  return (
    <div className="shell">
      <a href="#content" className="skip-link">{tr('გადასვლა შიგთავსზე', 'Skip to content')}</a>
      <aside className="sidebar">
        <Logo />
        <Navigation />
      </aside>
      <div className="shell-main">
        <header className="topbar">
          <button type="button" className="icon-btn menu-button" aria-label={tr('მენიუ', 'Menu')} aria-expanded={menu} onClick={() => setMenu(true)}>
            <Icon name="menu" size={22} />
          </button>
          <nav className="crumbs" aria-label={tr('ნავიგაციის ბილიკი', 'Breadcrumb')}>
            <Link to="/">{tr('პანელი', 'Admin')}</Link>
            {title && (
              <>
                <Icon name="chevronRight" size={14} />
                <span aria-current="page">{title}</span>
              </>
            )}
          </nav>
          <button type="button" className="btn btn-ghost btn-sm language-switch" onClick={toggleLanguage} lang={lang === 'en' ? 'ka' : 'en'} aria-label={lang === 'en' ? 'ქართულ ენაზე გადართვა' : 'Switch to English'}>
            {lang === 'en' ? 'ქარ' : 'EN'}
          </button>
          {can(NOTIFICATION_PERMISSIONS) && <NotificationBell />}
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
