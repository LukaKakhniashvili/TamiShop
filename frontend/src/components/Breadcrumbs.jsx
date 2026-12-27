import { Link } from 'react-router-dom';
import Icon from './Icon';
import { t } from '../i18n';

/** items: [{ name, to? }] — ბოლო მიმდინარე გვერდია */
const Breadcrumbs = ({ items }) => (
  <nav className="breadcrumb" aria-label={t('ნავიგაციის ბილიკი')}>
    <Link to="/">{t('მთავარი')}</Link>
    {items.map((item, i) => (
      <span key={i} className="crumb">
        <Icon name="chevronRight" size={14} />
        {item.to && i < items.length - 1 ? (
          <Link to={item.to}>{item.name}</Link>
        ) : (
          <span className="current" aria-current="page">
            {item.name}
          </span>
        )}
      </span>
    ))}
  </nav>
);
export default Breadcrumbs;
