import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { pagePath } from '../../constants';
import { useAuth } from '../../context/AuthContext';
import { useCart } from '../../context/CartContext';
import { useLists } from '../../context/ListsContext';
import { useNotifications } from '../../context/NotificationsContext';
import { useStore } from '../../context/StoreContext';
import useTheme from '../../hooks/useTheme';
import { t } from '../../i18n';
import Icon from '../Icon';
import Logo from '../Logo';
import { useDismiss } from '../Overlay';
import { getInitials } from '../ui';
import CatalogDrawer from './CatalogDrawer';
import LanguageSelect from './LanguageSelect';
import MegaMenu from './MegaMenu';
import MobileMenu from './MobileMenu';
import SearchBox from './SearchBox';

const Count = ({ n }) => (n > 0 ? <span className="count" aria-hidden="true" key={n}>{n > 99 ? '99+' : n}</span> : null);

// ზედა ზოლი: მხოლოდ ის, რაც ადმინმა შეავსო (პანელი → მაღაზია)
const TopBar = () => {
  const { settings } = useStore();
  const { phone, email, address } = settings.contact;
  const pages = settings.pages.filter((p) => p.inHeader);
  return (
    <aside className="topbar" aria-label={t('დამხმარე ბმულები')}>
      <div className="container">
        {phone && (
          <a href={`tel:${phone.replace(/[^\d+]/g, '')}`}>
            <Icon name="phone" size={14} /> {phone}
          </a>
        )}
        {settings.topBarText && <span className="topbar-text">{settings.topBarText}</span>}
        <nav aria-label={t('ინფორმაცია')}>
          <Link to="/offers">{t('შეთავაზებები')}</Link>
          <Link to="/brands">{t('ბრენდები')}</Link>
          {pages.map((p) => <Link key={p.slug} to={pagePath(p.slug)}>{p.title}</Link>)}
          {!pages.some((p) => p.slug === 'delivery') && <Link to="/delivery">{t('მიწოდება')}</Link>}
          {settings.hasFaq && <Link to="/faq">{t('ხშირი კითხვები')}</Link>}
          {(phone || email || address) && <Link to="/contact">{t('კონტაქტი')}</Link>}
        </nav>
        <LanguageSelect />
      </div>
    </aside>
  );
};

const AccountMenu = () => {
  const { user, logout } = useAuth();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(ref, open, close);
  useEffect(close, [location, close]);

  if (!user) {
    return (
      <Link to="/login" state={{ from: location.pathname + location.search }} className="head-action">
        <Icon name="user" size={22} />
        <span>{t('შესვლა')}</span>
      </Link>
    );
  }
  const item = (to, icon, label) => (
    <Link to={to} className="dropdown-item">
      <Icon name={icon} size={18} /> {label}
    </Link>
  );
  return (
    <div className="user-menu" ref={ref}>
      <button type="button" className="head-action" aria-expanded={open} aria-controls="account-menu" onClick={() => setOpen(!open)}>
        <span className="avatar">{getInitials(user)}</span>
        <span className="ellipsis">{user.firstName || t('ანგარიში')}</span>
      </button>
      {open && (
        <div className="dropdown" id="account-menu">
          <div className="dropdown-head">
            <strong>
              {user.firstName} {user.lastName}
            </strong>
            <span>{user.email}</span>
          </div>
          {item('/profile', 'user', t('ჩემი ანგარიში'))}
          {item('/profile?tab=orders', 'receipt', t('ჩემი შეკვეთები'))}
          {item('/profile?tab=addresses', 'pin', t('მისამართები'))}
          {item('/profile?tab=security', 'lock', t('უსაფრთხოება'))}
          <button type="button" className="dropdown-item danger" onClick={logout}>
            <Icon name="logout" size={18} /> {t('გასვლა')}
          </button>
        </div>
      )}
    </div>
  );
};

const Header = () => {
  const { totalItems, setDrawerOpen } = useCart();
  const { wishlist, compare, wishlistEnabled, compareEnabled } = useLists();
  const { enabled: notificationsEnabled, unread } = useNotifications();
  const { user } = useAuth();
  const [theme, toggleTheme] = useTheme();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [drawerOpen, setCatalogOpen] = useState(false);
  const megaRef = useRef(null);
  const closeMenu = useCallback(() => setMenuOpen(false), []);
  useDismiss(megaRef, menuOpen, closeMenu);
  useEffect(() => {
    setMenuOpen(false);
    setMobileOpen(false);
    setCatalogOpen(false);
  }, [location]);

  // ისარი ქვემოთ — გახსნა და პირველ კატეგორიაზე გადასვლა
  const onTriggerKey = (e) => {
    if (e.key !== 'ArrowDown') return;
    e.preventDefault();
    setMenuOpen(true);
    requestAnimationFrame(() => megaRef.current?.querySelector('[data-category]')?.focus());
  };
  const inCatalog = /^\/(products|category)(\/|$)/.test(location.pathname);
  const bottomItem = ({ isActive }) => `bn-item ${isActive ? 'active' : ''}`;
  const themeLabel = theme === 'light' ? t('მუქი თემა') : t('ღია თემა');

  return (
    <>
      <a href="#main" className="skip-link">
        {t('გადასვლა შიგთავსზე')}
      </a>
      <TopBar />
      <header className="header">
        <div className="container header-main">
          <button type="button" className="icon-btn mobile-only" aria-label={t('მენიუ')} aria-expanded={mobileOpen} onClick={() => setMobileOpen(true)}>
            <Icon name="menu" size={24} />
          </button>
          <Logo />
          <div ref={megaRef} className="mega-wrap desktop-only">
            <button type="button" className={`btn btn-primary mega-trigger ${menuOpen ? 'open' : ''}`} aria-expanded={menuOpen} aria-controls="mega-menu" onClick={() => setMenuOpen(!menuOpen)} onKeyDown={onTriggerKey}>
              <Icon name={menuOpen ? 'x' : 'grid'} size={19} /> {t('კატალოგი')}
            </button>
            {menuOpen && <MegaMenu onNavigate={closeMenu} />}
          </div>
          <SearchBox />
          <div className="head-actions">
            <button type="button" className="head-action" onClick={toggleTheme} aria-label={themeLabel} title={themeLabel}>
              <Icon name={theme === 'light' ? 'moon' : 'sun'} size={21} />
            </button>
            {compareEnabled && (
              <Link to="/compare" className="head-action desktop-only" aria-label={t('შედარება ({n})', { n: compare.length })}>
                <Icon name="compare" size={22} />
                <Count n={compare.length} />
                <span>{t('შედარება')}</span>
              </Link>
            )}
            {wishlistEnabled && (
              <Link to="/wishlist" className="head-action desktop-only" aria-label={t('სურვილები ({n})', { n: wishlist.length })}>
                <Icon name="heart" size={22} />
                <Count n={wishlist.length} />
                <span>{t('სურვილები')}</span>
              </Link>
            )}
            {notificationsEnabled && (
              <Link to="/profile?tab=notifications" className="head-action" aria-label={t('შეტყობინებები ({n})', { n: unread })}>
                <Icon name="bell" size={22} />
                <Count n={unread} />
                <span>{t('სიახლე')}</span>
              </Link>
            )}
            <button type="button" className="head-action" onClick={() => setDrawerOpen(true)} aria-label={t('კალათა ({n})', { n: totalItems })}>
              <Icon name="cart" size={22} />
              <Count n={totalItems} />
              <span>{t('კალათა')}</span>
            </button>
            <div className="desktop-only">
              <AccountMenu />
            </div>
          </div>
        </div>
      </header>
      <MobileMenu
        open={mobileOpen}
        onClose={() => setMobileOpen(false)}
        onCatalog={() => {
          setMobileOpen(false);
          setCatalogOpen(true);
        }}
      />
      {drawerOpen && <CatalogDrawer onClose={() => setCatalogOpen(false)} />}

      <nav className="bottom-nav" aria-label={t('მობილური ნავიგაცია')}>
        <NavLink to="/" end className={bottomItem}>
          <Icon name="home" size={22} />
          <span>{t('მთავარი')}</span>
        </NavLink>
        <button type="button" className={bottomItem({ isActive: inCatalog })} aria-haspopup="dialog" aria-expanded={drawerOpen} onClick={() => setCatalogOpen(true)}>
          <Icon name="grid" size={22} />
          <span>{t('კატალოგი')}</span>
        </button>
        <NavLink to="/cart" className={bottomItem}>
          <Icon name="cart" size={22} />
          <Count n={totalItems} />
          <span>{t('კალათა')}</span>
        </NavLink>
        {wishlistEnabled && (
          <NavLink to="/wishlist" className={bottomItem}>
            <Icon name="heart" size={22} />
            <Count n={wishlist.length} />
            <span>{t('სურვილები')}</span>
          </NavLink>
        )}
        <NavLink to={user ? '/profile' : '/login'} className={bottomItem}>
          <Icon name="user" size={22} />
          <span>{user ? t('ანგარიში') : t('შესვლა')}</span>
        </NavLink>
      </nav>
    </>
  );
};
export default Header;
