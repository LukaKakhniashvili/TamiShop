import { useEffect, useRef } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import AccessDenied from './components/AccessDenied';
import LoadError from './components/LoadError';
import { EmptyState, Loader } from './components/ui';
import { AuthProvider, useAuth } from './context/AuthContext';
import { UIProvider } from './context/UIContext';
import AdminLayout from './layout/AdminLayout';
import { MODULES } from './modules';
import { useTr, tr } from './utils/i18n';
import Login from './pages/Login';
import Profile, { ForcedPasswordChange } from './pages/Profile';

const RequireStaff = ({ children }) => {
  const { staff, status, reload } = useAuth();
  const location = useLocation();
  if (status === 'loading') return <Loader />;
  if (!staff && status === 'error') return <LoadError reload={reload} />;
  if (!staff) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  return staff.mustChangePassword ? <ForcedPasswordChange /> : children;
};

/** პირდაპირ გახსნილი აკრძალული გვერდი — „წვდომა შეზღუდულია“; თუ უფლება მუშაობისას გაქრა — ხელმისაწვდომ გვერდზე გადასვლა */
const Guarded = ({ permission, children }) => {
  const allowed = useAuth().can(permission);
  const had = useRef(false);
  if (allowed) {
    had.current = true;
    return children;
  }
  return had.current ? <Navigate to="/" replace /> : <AccessDenied />;
};

/** პირველი განყოფილება, რომელზეც თანამშრომელს უფლება აქვს */
const Start = () => {
  const { can } = useAuth();
  return <Navigate to={MODULES.find((m) => can(m.permission))?.path || '/profile'} replace />;
};

const Titles = () => {
  const { pathname } = useLocation();
  const { lang } = useTr();
  useEffect(() => {
    const label = MODULES.find((m) => m.path === pathname)?.label;
    document.title = label ? `${label} - Arigato Admin` : 'Arigato Admin';
  }, [pathname, lang]);
  return null;
};

const App = () => {
  useTr(); // ენის შეცვლა მთელ ხეს ხელახლა ხატავს, ამიტომ გვერდებს ცალკე გამოწერა არ სჭირდება
  return (
  <UIProvider>
    <AuthProvider>
      <Titles />
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route
          element={
            <RequireStaff>
              <AdminLayout />
            </RequireStaff>
          }
        >
          <Route index element={<Start />} />
          {MODULES.map(({ path, permission, Page }) => (
            <Route key={path} path={path} element={<Guarded key={path} permission={permission}><Page /></Guarded>} />
          ))}
          <Route path="/profile" element={<Profile />} />
          <Route path="*" element={<EmptyState icon="search" title={tr('გვერდი ვერ მოიძებნა', 'Page not found')} />} />
        </Route>
      </Routes>
    </AuthProvider>
  </UIProvider>
  );
};
export default App;
