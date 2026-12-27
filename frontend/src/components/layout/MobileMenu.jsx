import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useStore } from '../../context/StoreContext';
import { t } from '../../i18n';
import { categoryIcon } from '../../utils/categoryIcon';
import Icon from '../Icon';
import Overlay from '../Overlay';
import { useInfoLinks } from './Footer';
import LanguageSelect from './LanguageSelect';

const Branch = ({ category, depth = 0 }) => {
  const { childrenOf } = useStore();
  const [open, setOpen] = useState(false);
  const children = childrenOf(category._id);
  return (
    <li>
      <div className="mm-row" style={{ paddingLeft: depth * 28 }}>
        <Link to={`/category/${category.slug}`}>
          {depth === 0 && <Icon name={categoryIcon(category)} size={20} />}
          {category.name}
        </Link>
        {children.length > 0 && (
          <button type="button" className="icon-btn" aria-expanded={open} aria-label={t('{name}: ქვეკატეგორიები', { name: category.name })} onClick={() => setOpen(!open)}>
            <Icon name="chevronDown" size={18} />
          </button>
        )}
      </div>
      {open && (
        <ul>
          {children.map((c) => (
            <Branch key={c._id} category={c} depth={depth + 1} />
          ))}
        </ul>
      )}
    </li>
  );
};

const MobileMenu = ({ open, onClose }) => {
  const { roots, settings } = useStore();
  const { user, isStaff, logout } = useAuth();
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
        <h2>{t('კატეგორიები')}</h2>
        <ul>
          {roots.map((c) => (
            <Branch key={c._id} category={c} />
          ))}
          {link('/products', 'grid', t('ყველა პროდუქტი'))}
          {link('/offers', 'tag', t('შეთავაზებები'))}
          {link('/brands', 'trophy', t('ბრენდები'))}
        </ul>
        <h2>{t('ანგარიში')}</h2>
        <ul>
          {user ? (
            <>
              {link('/profile', 'user', t('ჩემი ანგარიში'))}
              {link('/profile?tab=orders', 'receipt', t('ჩემი შეკვეთები'))}
            </>
          ) : (
            link('/login', 'login', t('შესვლა / რეგისტრაცია'))
          )}
          {link('/wishlist', 'heart', t('სურვილები'))}
          {link('/compare', 'compare', t('შედარება'))}
          {isStaff && link('/admin', 'dashboard', t('სამართავი პანელი'))}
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
