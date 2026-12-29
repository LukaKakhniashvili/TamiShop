import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { MODULES } from '../modules';
import { useLanguage } from '../utils/i18n';
import { EmptyState } from './ui';

const AccessDenied = () => {
  const { can } = useAuth();
  const { t } = useLanguage();
  const home = MODULES.find((m) => can(m.permission));
  return (
    <EmptyState icon="lock" title={t.accessDenied} text={t.accessDeniedText}>
      <Link to={home?.path || '/profile'} className="btn btn-primary">{t.goToAllowed}</Link>
    </EmptyState>
  );
};
export default AccessDenied;
