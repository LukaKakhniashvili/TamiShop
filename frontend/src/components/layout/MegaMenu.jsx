import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useStore } from '../../context/StoreContext';
import { t } from '../../i18n';
import { categoryIcon } from '../../utils/categoryIcon';
import Icon from '../Icon';

// aim — კურსორი მარჯვენა ნაწილისკენ მოძრაობს: გზად შემხვედრი კატეგორია მას მაშინვე არ ცვლის
const DELAY = { switch: 90, aim: 300 };
const MAX_COLUMNS = 4;

/** მესამე დონე და უფრო ღრმა: ბმული, შვილები კი ცალკე ღილაკით იშლება, ნებისმიერ სიღრმემდე */
const Leaf = ({ category }) => {
  const { catalogChildrenOf } = useStore();
  const [open, setOpen] = useState(false);
  const children = catalogChildrenOf(category._id);
  return (
    <li>
      <span className="mega-leaf">
        <Link to={`/category/${category.slug}`}>{category.name}</Link>
        {children.length > 0 && (
          <button type="button" className="icon-btn" aria-expanded={open} aria-label={t('{name}: ქვეკატეგორიები', { name: category.name })} onClick={() => setOpen(!open)}>
            <Icon name="chevronDown" size={15} />
          </button>
        )}
      </span>
      {open && <ul>{children.map((c) => <Leaf key={c._id} category={c} />)}</ul>}
    </li>
  );
};

/** „კატალოგი" header-ში: მარცხნივ მთავარი კატეგორიები, მარჯვნივ არჩეულის ქვეკატეგორიები. ხე და რიგითობა — პანელიდან */
const MegaMenu = ({ onNavigate }) => {
  const { catalogRoots, catalogChildrenOf, loading } = useStore();
  const [activeId, setActiveId] = useState(null);
  const active = catalogRoots.find((c) => c._id === activeId) || catalogRoots[0];
  const list = useRef(null);
  const panel = useRef(null);
  const timer = useRef(null);
  const pointer = useRef({ x: 0, type: 'mouse' });
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    if (panel.current) panel.current.scrollTop = 0;
  }, [active?._id]);

  if (!active) return <div className="mega" id="mega-menu"><p className="muted">{loading ? t('იტვირთება...') : t('კატეგორიები ჯერ არ არის')}</p></div>;

  const select = (id) => {
    clearTimeout(timer.current);
    setActiveId(id);
  };
  const onEnter = (e, category) => {
    if (e.pointerType !== 'mouse') return;
    const aiming = e.clientX > pointer.current.x + 1;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setActiveId(category._id), aiming ? DELAY.aim : DELAY.switch);
  };
  const enterPanel = () => panel.current?.querySelector('a, button')?.focus();
  const rootLink = (id) => list.current.querySelector(`[data-category="${id}"]`);

  const onKeyDown = (e) => {
    const root = e.target.closest('.mega-roots li');
    if (e.key === 'ArrowLeft' && panel.current?.contains(e.target)) {
      e.preventDefault();
      rootLink(active._id).focus();
    }
    if (!root) return;
    const links = [...list.current.querySelectorAll('[data-category]')];
    const at = links.indexOf(root.querySelector('[data-category]'));
    const move = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: links.length - 1 }[e.key];
    if (move !== undefined) {
      e.preventDefault();
      links[(move + links.length) % links.length].focus();
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      enterPanel();
    }
  };
  const onRootClick = (e, category) => {
    // სენსორული ეკრანი: პირველი შეხება ქვეკატეგორიებს აჩვენებს, მეორე — გადადის
    if (pointer.current.type === 'mouse' || !e.detail || category._id === active._id || !catalogChildrenOf(category._id).length) return;
    e.preventDefault();
    e.stopPropagation();
    select(category._id);
  };

  const groups = catalogChildrenOf(active._id);
  return (
    <div
      className="mega"
      id="mega-menu"
      onKeyDown={onKeyDown}
      onClick={(e) => e.target.closest('a') && onNavigate()}
      onPointerDown={(e) => (pointer.current.type = e.pointerType)}
      onPointerMove={(e) => (pointer.current.x = e.clientX)}
    >
      <nav className="mega-roots" aria-label={t('კატეგორიები')} onPointerLeave={() => clearTimeout(timer.current)}>
        <ul ref={list}>
          {catalogRoots.map((c) => {
            const parent = catalogChildrenOf(c._id).length > 0;
            const on = c._id === active._id;
            return (
              <li key={c._id} className={on ? 'active' : ''} onPointerEnter={(e) => onEnter(e, c)}>
                <Link to={`/category/${c.slug}`} data-category={c._id} onFocus={() => pointer.current.type === 'mouse' && select(c._id)} onClick={(e) => onRootClick(e, c)}>
                  <Icon name={categoryIcon(c)} size={20} />
                  <span>{c.name}</span>
                </Link>
                {parent && (
                  <button
                    type="button"
                    className="icon-btn"
                    aria-expanded={on}
                    aria-controls="mega-panel"
                    aria-label={t('{name}: ქვეკატეგორიები', { name: c.name })}
                    onClick={(e) => {
                      select(c._id);
                      if (!e.detail) requestAnimationFrame(enterPanel); // კლავიატურით გახსნილი — ფოკუსი ქვეკატეგორიებზე
                    }}
                  >
                    <Icon name="chevronRight" size={16} />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </nav>
      <nav className="mega-panel" id="mega-panel" ref={panel} aria-label={active.name} onPointerEnter={() => clearTimeout(timer.current)}>
        <Link to={`/category/${active.slug}`} className="mega-all">
          {t('{name}: ყველა პროდუქტი', { name: active.name })} <Icon name="arrowRight" size={17} />
        </Link>
        {groups.length > 0 && (
          <ul className="mega-groups" style={{ columnCount: Math.min(groups.length, MAX_COLUMNS) }} key={active._id}>
            {groups.map((group) => {
              const children = catalogChildrenOf(group._id);
              return (
                <li key={group._id}>
                  <Link to={`/category/${group.slug}`} className="mega-heading">{group.name}</Link>
                  {children.length > 0 && <ul>{children.map((c) => <Leaf key={c._id} category={c} />)}</ul>}
                </li>
              );
            })}
          </ul>
        )}
      </nav>
    </div>
  );
};
export default MegaMenu;
