import { Suspense, lazy, useEffect, useLayoutEffect, useRef } from 'react';
import { Link, Navigate, Route, Routes, useLocation, useNavigationType } from 'react-router-dom';
import AdminRoute from './components/AdminRoute';
import CartDrawer from './components/layout/CartDrawer';
import Footer from './components/layout/Footer';
import Header from './components/layout/Header';
import PrivateRoute from './components/PrivateRoute';
import { Loader } from './components/ui';
import { INFO_PAGES } from './constants';
import { AuthProvider } from './context/AuthContext';
import { CartProvider } from './context/CartContext';
import { ListsProvider } from './context/ListsContext';
import { StoreProvider } from './context/StoreContext';
import { UIProvider } from './context/UIContext';
import useSeo from './hooks/useSeo';
import { t } from './i18n';
import Home from './pages/Home';

// ყოველი გვერდი ცალკე ფაილად იტვირთება; admin პანელი მომხმარებელთან საერთოდ არ იგზავნება
const page = (load, name = 'default') => lazy(() => load().then((m) => ({ default: m[name] })));
const Catalog = page(() => import('./pages/Catalog'));
const CategoryPage = page(() => import('./pages/CategoryPage'));
const ProductDetail = page(() => import('./pages/ProductDetail'));
const Brands = page(() => import('./pages/Brands'), 'Brands');
const BrandPage = page(() => import('./pages/Brands'), 'BrandPage');
const Offers = page(() => import('./pages/Offers'));
const Cart = page(() => import('./pages/Cart'));
const Checkout = page(() => import('./pages/Checkout'));
const Order = page(() => import('./pages/Order'));
const PaymentReturn = page(() => import('./pages/PaymentReturn'));
const Wishlist = page(() => import('./pages/Wishlist'));
const Compare = page(() => import('./pages/Compare'));
const Login = page(() => import('./pages/Login'));
const Register = page(() => import('./pages/Register'));
const ForgotPassword = page(() => import('./pages/Password'), 'ForgotPassword');
const ResetPassword = page(() => import('./pages/Password'), 'ResetPassword');
const Profile = page(() => import('./pages/Profile'));
const InfoPage = page(() => import('./pages/Info'), 'InfoPage');
const Faq = page(() => import('./pages/Info'), 'Faq');
const Contact = page(() => import('./pages/Info'), 'Contact');
const AdminDashboard = page(() => import('./pages/admin/AdminDashboard'));
const AdminProducts = page(() => import('./pages/admin/AdminProducts'));
const AdminCategories = page(() => import('./pages/admin/AdminCategories'));
const AdminOrders = page(() => import('./pages/admin/AdminOrders'));
const AdminUsers = page(() => import('./pages/admin/AdminUsers'));
const AdminReviews = page(() => import('./pages/admin/AdminReviews'));
const AdminSettings = page(() => import('./pages/admin/AdminSettings'));
const resource = (name) => page(() => import('./pages/admin/resources'), name);
const AdminBrands = resource('AdminBrands');
const AdminBanners = resource('AdminBanners');
const AdminCampaigns = resource('AdminCampaigns');
const AdminPromoCodes = resource('AdminPromoCodes');
const AdminBundles = resource('AdminBundles');

const NotFound = () => {
  useSeo({ title: t('გვერდი ვერ მოიძებნა'), noindex: true });
  return (
    <div className="container notfound">
      <div className="code">404</div>
      <h1>{t('გვერდი ვერ მოიძებნა')}</h1>
      <p>{t('გვერდი, რომელსაც ეძებთ, არ არსებობს ან გადატანილია.')}</p>
      <Link to="/" className="btn btn-primary btn-lg">
        {t('მთავარ გვერდზე დაბრუნება')}
      </Link>
    </div>
  );
};

// ბმულით გახსნილი დოკუმენტი (არა განახლება ან უკან/წინ) ყოველთვის თავიდან იწყება
const freshDocument = () => performance.getEntriesByType('navigation')[0]?.type === 'navigate';

/** ახალი გვერდი იწყება თავიდან; უკან/წინ — ბრუნდება იმავე ადგილას (შიგთავსის ჩატვირთვას ~1 წმ ელოდება) */
const useScrollRestoration = () => {
  const { key, pathname, hash } = useLocation();
  const type = useNavigationType();
  const last = useRef(null);
  useEffect(() => {
    window.history.scrollRestoration = 'manual';
  }, []);
  useLayoutEffect(() => {
    const samePage = last.current === pathname;
    const fresh = last.current === null && freshDocument();
    last.current = pathname;
    let timer;
    let tries = 0;
    const target = type === 'POP' && !fresh ? Number(sessionStorage.getItem(`scroll:${key}`)) || 0 : 0;
    const restore = () => {
      const anchor = hash && document.getElementById(hash.slice(1));
      if (anchor) return anchor.scrollIntoView();
      if (!hash) window.scrollTo({ top: target, behavior: 'instant' });
      if ((hash || Math.abs(window.scrollY - target) > 2) && tries++ < 20) timer = setTimeout(restore, 60);
      return undefined;
    };
    if (type === 'POP' || hash || !samePage) restore();
    const stop = () => clearTimeout(timer);
    let frame;
    const save = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => sessionStorage.setItem(`scroll:${key}`, String(Math.round(window.scrollY))));
    };
    window.addEventListener('scroll', save, { passive: true });
    window.addEventListener('wheel', stop, { passive: true });
    window.addEventListener('touchstart', stop, { passive: true });
    return () => {
      stop();
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', save);
      window.removeEventListener('wheel', stop);
      window.removeEventListener('touchstart', stop);
    };
  }, [key]);
};

const privatePage = (element) => <PrivateRoute>{element}</PrivateRoute>;

const Shell = () => {
  useScrollRestoration();
  return (
    <>
      <Header />
      <main id="main" tabIndex={-1}>
        <Suspense fallback={<Loader />}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/products" element={<Catalog />} />
            <Route path="/category/:id" element={<CategoryPage />} />
            <Route path="/product/:id" element={<ProductDetail />} />
            <Route path="/brands" element={<Brands />} />
            <Route path="/brand/:slug" element={<BrandPage />} />
            <Route path="/offers" element={<Offers />} />
            <Route path="/cart" element={<Cart />} />
            <Route path="/checkout" element={<Checkout />} />
            <Route path="/order/:id" element={<Order />} />
            <Route path="/wishlist" element={<Wishlist />} />
            <Route path="/compare" element={<Compare />} />
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route path="/reset-password" element={<ResetPassword />} />
            <Route path="/profile" element={privatePage(<Profile />)} />
            {Object.entries(INFO_PAGES).map(([key, p]) => (
              <Route key={key} path={p.path} element={<InfoPage key={key} page={key} />} />
            ))}
            <Route path="/faq" element={<Faq />} />
            <Route path="/contact" element={<Contact />} />
            <Route
              path="/admin"
              element={
                <AdminRoute>
                  <AdminDashboard />
                </AdminRoute>
              }
            >
              <Route index element={<Navigate to="products" replace />} />
              <Route path="products" element={<AdminProducts />} />
              <Route path="categories" element={<AdminCategories />} />
              <Route path="brands" element={<AdminBrands />} />
              <Route path="orders" element={<AdminOrders />} />
              <Route path="banners" element={<AdminBanners />} />
              <Route path="campaigns" element={<AdminCampaigns />} />
              <Route path="promo-codes" element={<AdminPromoCodes />} />
              <Route path="bundles" element={<AdminBundles />} />
              <Route path="reviews" element={<AdminReviews />} />
              <Route path="users" element={<AdminUsers />} />
              <Route path="settings" element={<AdminSettings />} />
            </Route>
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </main>
      <Footer />
      <CartDrawer />
    </>
  );
};

const App = () => {
  const { pathname } = useLocation();
  // ბანკიდან დაბრუნების გვერდი იტვირთება გადახდის iframe-ში — საიტის ნავიგაციის გარეშე
  if (pathname === '/payment/return') {
    return (
      <Suspense fallback={null}>
        <PaymentReturn />
      </Suspense>
    );
  }
  return (
    <UIProvider>
      <AuthProvider>
        <StoreProvider>
          <CartProvider>
            <ListsProvider>
              <Shell />
            </ListsProvider>
          </CartProvider>
        </StoreProvider>
      </AuthProvider>
    </UIProvider>
  );
};
export default App;
