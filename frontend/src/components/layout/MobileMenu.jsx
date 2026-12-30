import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useNotifications } from '../../context/NotificationsContext';
import { useStore } from '../../context/StoreContext';
import { t } from '../../i18n';
import Icon from '../Icon';
import Overlay from '../Overlay';
import { useInfoLinks } from './Footer';
import LanguageSelect from './LanguageSelect';

const MobileMenu = ({ open, onClose, onCatalog }) => {
  const { settings } = useStore();
  const { user, logout } = useAuth();
  const { enabled: notificationsEnabled, unread } = useNotifications();
  const { wishlist, comparison } = settings.features;
  const info = useInfoLinks();
  const link = (to, icon, label) => (
    <li>
      <div className="mm-row">
        <Link to={to}>
          <Icon name={icon} size={20} /> {label}
        </Link>
      </div>
    </li>
  );
  return (
    <Overlay open={open} onClose={onClose} side="left" title={t('მენიუ')} className="mobile-menu" footer={<LanguageSelect />}>
      <nav aria-label={t('მობილური მენიუ')} onClick={(e) => e.target.closest('a') && onClose()}>
        <ul>
          <li>
            <div className="mm-row">
              <button type="button" aria-haspopup="dialog" onClick={onCatalog}>
                <Icon name="grid" size={20} /> <span>{t('კატალოგი')}</span> <Icon name="chevronRight" size={18} />
              </button>
            </div>
          </li>
          {link('/offers', 'tag', t('შეთავაზებები'))}
          {link('/brands', 'trophy', t('ბრენდები'))}
        </ul>
        <h2>{t('ანგარიში')}</h2>
        <ul>
          {user ? (
            <>
              {link('/profile', 'user', t('ჩემი ანგარიში'))}
              {link('/profile?tab=orders', 'receipt', t('ჩემი შეკვეთები'))}
              {notificationsEnabled && link('/profile?tab=notifications', 'bell', unread ? `${t('შეტყობინებები')} (${unread})` : t('შეტყობინებები'))}
            </>
          ) : (
            link('/login', 'login', t('შესვლა / რეგისტრაცია'))
          )}
          {wishlist && link('/wishlist', 'heart', t('სურვილები'))}
          {comparison && link('/compare', 'compare', t('შედარება'))}
          {user && (
            <li>
              <div className="mm-row">
                <button type="button" onClick={() => { logout(); onClose(); }}>
                  <Icon name="logout" size={20} /> {t('გასვლა')}
                </button>
              </div>
            </li>
          )}
        </ul>
        <h2>{t('ინფორმაცია')}</h2>
        <ul>
          {info.map((l) => (
            <li key={l.to}>
              <div className="mm-row">
                <Link to={l.to}>{l.label}</Link>
              </div>
            </li>
          ))}
          {settings.contact.phone && (
            <li>
              <div className="mm-row">
                <a href={`tel:${settings.contact.phone.replace(/[^\d+]/g, '')}`}>
                  <Icon name="phone" size={18} /> {settings.contact.phone}
                </a>
              </div>
            </li>
          )}
        </ul>
      </nav>
    </Overlay>
  );
};
export default MobileMenu;
