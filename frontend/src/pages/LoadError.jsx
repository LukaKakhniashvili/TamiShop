import { Link } from 'react-router-dom';
import Icon from '../components/Icon';
import { EmptyState } from '../components/ui';
import { t } from '../i18n';

/** 404 — ვერ მოიძებნა; სხვა შეცდომა — თავიდან ცდის ღილაკი */
const LoadError = ({ error, reload, title }) => {
  const missing = error?.response?.status === 404;
  return (
    <div className="container page">
      <EmptyState icon={missing ? 'box' : 'alert'} title={missing ? title : t('გვერდი ვერ ჩაიტვირთა')} text={missing ? t('შესაძლოა წაიშალა ან ბმული არასწორია.') : t('შეამოწმეთ ინტერნეტი და სცადეთ თავიდან.')}>
        {missing ? (
          <Link to="/products" className="btn btn-primary">
            {t('კატალოგის ნახვა')}
          </Link>
        ) : (
          <button type="button" className="btn btn-primary" onClick={reload}>
            <Icon name="refresh" size={17} /> {t('თავიდან ცდა')}
          </button>
        )}
      </EmptyState>
    </div>
  );
};
export default LoadError;
