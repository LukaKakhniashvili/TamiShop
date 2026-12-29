import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useStore } from '../../context/StoreContext';
import useHover from '../../hooks/useHover';
import { t } from '../../i18n';
import { categoryIcon } from '../../utils/categoryIcon';
import Icon from '../Icon';
import CategoryBranch from './CategoryBranch';

const GAP = 8; // დაშორება ეკრანის კიდიდან
const OVERLAP = 6; // პანელები ერთმანეთს ოდნავ ფარავს, რომ კურსორი „ღრეჩოში" არ მოხვდეს
const DELAY = { open: 60, switch: 120, aim: 320, close: 380 };

/**
 * კატეგორიების კასკადური მენიუ: ქვეკატეგორიები იხსნება გვერდით, ნებისმიერი სიღრმით.
 * path — გახსნილი კატეგორიების ID-ები დონეების მიხედვით; ყოველი დონე ცალკე პანელია.
 */
const Cascade = ({ categories, onNavigate }) => {
  const { menuChildrenOf } = useStore();
  const [path, setPath] = useState([]);
  const root = useRef(null);
  const panels = useRef([]);
  const timer = useRef(null);
  const lastX = useRef(0);
  const pointer = useRef('mouse');
  const focusLevel = useRef(null);
  const levels = [categories, ...path.map((id) => menuChildrenOf(id))];

  const itemOf = (id) => root.current.querySelector(`[data-category="${id}"]`);
  const openAt = (level, category) =>
    setPath((p) => {
      const next = [...p.slice(0, level), ...(menuChildrenOf(category._id).length ? [category._id] : [])];
      return next.join() === p.join() ? p : next;
    });
  const later = (action, delay) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(action, delay);
  };
  useEffect(() => () => clearTimeout(timer.current), []);

  // პანელი იხსნება მარჯვნივ; თუ არ ეტევა — მარცხნივ. ეკრანს არასდროს სცდება
  useLayoutEffect(() => {
    const place = () => {
      const box = root.current.getBoundingClientRect();
      const width = document.documentElement.clientWidth;
      const top = Math.max(0, document.querySelector('.header')?.getBoundingClientRect().bottom || 0);
      let dir = 1;
      path.forEach((id, i) => {
        const [panel, parent, item] = [panels.current[i + 1], panels.current[i], itemOf(id)];
        if (!panel || !parent || !item) return;
        const from = parent.getBoundingClientRect();
        const [right, left] = [from.right - OVERLAP, from.left - panel.offsetWidth + OVERLAP];
        if (dir > 0 && right + panel.offsetWidth > width - GAP) dir = -1;
        else if (dir < 0 && left < GAP) dir = 1;
        const x = Math.max(GAP, Math.min(dir > 0 ? right : left, width - panel.offsetWidth - GAP));
        const y = Math.max(top, Math.min(item.getBoundingClientRect().top - GAP, window.innerHeight - panel.offsetHeight - GAP));
        panel.style.left = `${x - box.left - root.current.clientLeft}px`;
        panel.style.top = `${y - box.top - root.current.clientTop}px`;
      });
    };
    place();
    if (focusLevel.current !== null) {
      panels.current[focusLevel.current]?.querySelector('a')?.focus();
      focusLevel.current = null;
    }
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  });

  const onEnter = (e, level, category) => {
    if (e.pointerType !== 'mouse') return;
    const open = path[level];
    // კურსორი გახსნილი ქვემენიუსკენ დიაგონალურად მოძრაობს — გზად შემხვედრი კატეგორია მას მაშინვე არ ცვლის
    const child = open && open !== category._id && panels.current[level + 1]?.getBoundingClientRect();
    const dx = e.clientX - lastX.current;
    const aiming = child && (child.left > e.clientX ? dx > 0 : child.right < e.clientX && dx < 0);
    later(() => openAt(level, category), aiming ? DELAY.aim : open ? DELAY.switch : DELAY.open);
  };

  const onClick = (e, level, category) => {
    // სენსორული ეკრანი მაუსიან მოწყობილობაზე: პირველი შეხება ხსნის ქვეკატეგორიებს, მეორე — გადადის
    if (pointer.current !== 'mouse' && e.detail > 0 && path[level] !== category._id && menuChildrenOf(category._id).length) {
      e.preventDefault();
      openAt(level, category);
      return;
    }
    clearTimeout(timer.current);
    setPath([]);
    onNavigate?.();
  };

  const onKeyDown = (e) => {
    const link = e.target.closest('a[data-category]');
    if (!link) return;
    const level = Number(link.dataset.level);
    const links = [...panels.current[level].querySelectorAll('a')];
    const at = links.indexOf(link);
    const back = () => {
      itemOf(path[level - 1])?.focus();
      setPath(path.slice(0, level - 1));
    };
    const actions = {
      ArrowDown: () => links[(at + 1) % links.length].focus(),
      ArrowUp: () => links[(at - 1 + links.length) % links.length].focus(),
      Home: () => links[0].focus(),
      End: () => links.at(-1).focus(),
      ArrowRight: () => {
        const category = levels[level].find((c) => c._id === link.dataset.category);
        if (!menuChildrenOf(category._id).length) return;
        focusLevel.current = level + 1;
        setPath([...path.slice(0, level), category._id]);
      },
      ArrowLeft: () => level > 0 && back(),
      Escape: () => (level > 0 ? back() : setPath([])),
    };
    // პირველ დონეზე, როცა არაფერია გახსნილი, Escape მთელ მენიუს ხურავს (Header)
    if (!actions[e.key] || (e.key === 'Escape' && !path.length)) return;
    e.preventDefault();
    e.stopPropagation();
    clearTimeout(timer.current);
    actions[e.key]();
  };

  return (
    <div
      className="cat-menu"
      ref={root}
      onKeyDown={onKeyDown}
      onPointerDown={(e) => (pointer.current = e.pointerType)}
      onPointerMove={(e) => (lastX.current = e.clientX)}
      onPointerLeave={(e) => e.pointerType === 'mouse' && later(() => setPath([]), DELAY.close)}
      onBlur={(e) => e.relatedTarget && !root.current.contains(e.relatedTarget) && setPath([])}
    >
      {levels.map((items, level) => (
        <ul
          key={level ? path[level - 1] : 'root'}
          ref={(el) => (panels.current[level] = el)}
          className={level ? 'cat-panel cat-fly' : 'cat-panel'}
          aria-label={level ? levels[level - 1].find((c) => c._id === path[level - 1])?.name : t('კატეგორიები')}
          onPointerEnter={() => clearTimeout(timer.current)}
        >
          {items.map((c) => {
            const parent = menuChildrenOf(c._id).length > 0;
            const open = path[level] === c._id;
            return (
              <li key={c._id}>
                <Link
                  to={`/category/${c.slug}`}
                  className={open ? 'open' : ''}
                  data-category={c._id}
                  data-level={level}
                  aria-haspopup={parent || undefined}
                  aria-expanded={parent ? open : undefined}
                  onPointerEnter={(e) => onEnter(e, level, c)}
                  onClick={(e) => onClick(e, level, c)}
                >
                  {level === 0 && <Icon name={categoryIcon(c)} size={19} />}
                  <span>{c.name}</span>
                  {parent && <Icon name="chevronRight" size={15} />}
                </Link>
              </li>
            );
          })}
        </ul>
      ))}
    </div>
  );
};

/** მაუსით — კასკადი; სენსორულ ეკრანზე — ჩამოსაშლელი დონეები */
const CategoryMenu = ({ categories, onNavigate }) => {
  const hover = useHover();
  if (hover) return <Cascade categories={categories} onNavigate={onNavigate} />;
  return (
    <ul className="cat-accordion" onClick={(e) => e.target.closest('a') && onNavigate?.()}>
      {categories.map((c) => (
        <CategoryBranch key={c._id} category={c} />
      ))}
    </ul>
  );
};
export default CategoryMenu;
