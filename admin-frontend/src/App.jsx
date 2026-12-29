import { useEffect } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import LoadError from './components/LoadError';
import { EmptyState, Loader } from './components/ui';
import { AuthProvider, useAuth } from './context/AuthContext';
import { UIProvider } from './context/UIContext';
import AdminLayout from './layout/AdminLayout';
import { MODULES } from './modules';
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

const Guarded = ({ permission, children }) =>
  useAuth().can(permission) ? children : <EmptyState icon="lock" title="წვდომა შეზღუდულია" text="ამ განყოფილებისთვის საკმარისი უფლება არ გაქვთ. მიმართეთ ადმინისტრატორს." />;

/** პირველი განყოფილება, რომელზეც თანამშრომელს უფლება აქვს */
const Start = () => {
  const { can } = useAuth();
  return <Navigate to={MODULES.find((m) => can(m.permission))?.path || '/profile'} replace />;
};

const Titles = () => {
  const { pathname } = useLocation();
  useEffect(() => {
    const label = MODULES.find((m) => m.path === pathname)?.label;
    document.title = label ? `${label} — Arigato Admin` : 'Arigato Admin';
  }, [pathname]);
  return null;
};

const App = () => (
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
            <Route key={path} path={path} element={<Guarded permission={permission}><Page /></Guarded>} />
          ))}
          <Route path="/profile" element={<Profile />} />
          <Route path="*" element={<EmptyState icon="search" title="გვერდი ვერ მოიძებნა" />} />
        </Route>
      </Routes>
    </AuthProvider>
  </UIProvider>
);
export default App;
