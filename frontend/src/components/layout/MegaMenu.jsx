import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useStore } from '../../context/StoreContext';
import { t } from '../../i18n';
import { categoryIcon } from '../../utils/categoryIcon';
import Icon from '../Icon';
import Img from '../Img';

/** მრავალდონიანი კატეგორიების მენიუ (desktop). მონაცემები — ადმინის კატეგორიებიდან */
const MegaMenu = ({ onNavigate }) => {
  const { roots, childrenOf, categories } = useStore();
  const [activeId, setActiveId] = useState(roots[0]?._id);
  const active = roots.find((c) => c._id === activeId) || roots[0];
  if (!active) return <div className="mega container"><p className="muted">{t('კატეგორიები ჯერ არ არის')}</p></div>;

  const children = childrenOf(active._id);
  const featured = categories.filter((c) => c.isFeatured && c.productCount > 0).slice(0, 4);
  return (
    <div className="mega" id="mega-menu" onClick={(e) => e.target.closest('a') && onNavigate()}>
      <ul className="mega-roots">
        {roots.map((c) => (
          <li key={c._id}>
            <Link
              to={`/category/${c.slug}`}
              className={c._id === active._id ? 'active' : ''}
              onMouseEnter={() => setActiveId(c._id)}
              onFocus={() => setActiveId(c._id)}
            >
              <Icon name={categoryIcon(c)} size={19} />
              <span>{c.name}</span>
              <Icon name="chevronRight" size={15} />
            </Link>
          </li>
        ))}
      </ul>
      <div className="mega-panel">
        <Link to={`/category/${active.slug}`} className="mega-title">
          {active.name} <small>{active.productCount}</small> <Icon name="arrowRight" size={16} />
        </Link>
        {children.length > 0 ? (
          <div className="mega-columns">
            {children.map((c) => (
              <div key={c._id}>
                <Link to={`/category/${c.slug}`} className="mega-sub">
                  {c.name}
                </Link>
                <ul>
                  {childrenOf(c._id).map((g) => (
                    <li key={g._id}>
                      <Link to={`/category/${g.slug}`}>{g.name}</Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        ) : (
          active.description && <p className="muted">{active.description}</p>
        )}
        {featured.length > 0 && (
          <div className="mega-featured">
            {featured.map((c) => (
              <Link key={c._id} to={`/category/${c.slug}`}>
                <Img src={c.previewImage} small />
                <span>{c.name}</span>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
export default MegaMenu;
