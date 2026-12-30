import { useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useStore } from '../../context/StoreContext';
import { t } from '../../i18n';
import { categoryIcon } from '../../utils/categoryIcon';
import Icon from '../Icon';
import Overlay from '../Overlay';

/** კატალოგი მობილურსა და ვიწრო ეკრანზე: თითო დონე ცალკე ეკრანია, სიღრმე შეუზღუდავია */
const CatalogDrawer = ({ onClose }) => {
  const { catalogRoots, catalogChildrenOf, categories, loading } = useStore();
  const [path, setPath] = useState([]);
  const body = useRef(null);
  const focus = useRef(null); // რომელ ელემენტზე დადგეს ფოკუსი დონის შეცვლის შემდეგ
  const current = categories.find((c) => c._id === path.at(-1));
  const items = current ? catalogChildrenOf(current._id) : catalogRoots;

  useLayoutEffect(() => {
    if (!focus.current) return;
    body.current.closest('.overlay-body').scrollTop = 0;
    body.current.querySelector(focus.current)?.focus();
    focus.current = null;
  }, [path]);
  const open = (id) => {
    focus.current = '.drill-back';
    setPath([...path, id]);
  };
  const back = () => {
    focus.current = `[data-open="${path.at(-1)}"]`;
    setPath(path.slice(0, -1));
  };

  return (
    <Overlay open onClose={onClose} side="left" title={current?.name || t('კატალოგი')} className="catalog-drawer">
      <nav ref={body} aria-label={current?.name || t('კატალოგი')} onClick={(e) => e.target.closest('a') && onClose()}>
        {current && (
          <button type="button" className="drill-back" onClick={back}>
            <Icon name="chevronLeft" size={20} /> {t('უკან')}
          </button>
        )}
        <Link to={current ? `/category/${current.slug}` : '/products'} className="drill-all">
          {current ? t('{name}: ყველა პროდუქტი', { name: current.name }) : t('ყველა პროდუქტის ნახვა')}
        </Link>
        <ul key={current?._id || 'root'}>
          {items.map((c) => (
            <li key={c._id} className="drill-row">
              <Link to={`/category/${c.slug}`}>
                {!current && <Icon name={categoryIcon(c)} size={21} />}
                <span>{c.name}</span>
              </Link>
              {catalogChildrenOf(c._id).length > 0 && (
                <button type="button" data-open={c._id} aria-label={t('{name}: ქვეკატეგორიები', { name: c.name })} onClick={() => open(c._id)}>
                  <Icon name="chevronRight" size={20} />
                </button>
              )}
            </li>
          ))}
        </ul>
        {!items.length && <p className="muted">{loading ? t('იტვირთება...') : t('კატეგორიები ჯერ არ არის')}</p>}
      </nav>
    </Overlay>
  );
};
export default CatalogDrawer;
