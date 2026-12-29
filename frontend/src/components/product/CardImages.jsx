import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import useSwipe from '../../hooks/useSwipe';
import { t } from '../../i18n';
import { imageUrl } from '../../utils/image';
import Icon from '../Icon';
import Img from '../Img';

const MAX_DOTS = 6;

/**
 * ბარათის სურათები ისრებით და გადასმით. თავიდან მხოლოდ პირველი იტვირთება; მეზობლები — როცა მომხმარებელი ბარათს ეხება.
 * ისრები ბმულის გარეთაა, ამიტომ დაჭერა პროდუქტის გვერდს არ ხსნის. მიუწვდომელი სურათი სიიდან ამოდის.
 */
const CardImages = ({ images, name, href, eager }) => {
  const [index, setIndex] = useState(0);
  const [failed, setFailed] = useState([]);
  const [touched, setTouched] = useState(false);
  const usable = [...new Set(images)].filter((src) => !failed.includes(src));
  const list = usable.length ? usable : ['']; // '' — placeholder
  const count = list.length;
  const current = Math.min(index, count - 1);
  const step = (dir) => {
    setTouched(true);
    setIndex((current + dir + count) % count);
  };
  const swipe = useSwipe(step);

  const [next, previous] = [list[(current + 1) % count], list[(current - 1 + count) % count]];
  useEffect(() => {
    if (!touched || count < 2) return;
    [next, previous].forEach((src) => {
      new Image().src = imageUrl(src, { small: true });
    });
  }, [touched, count, next, previous]);

  const arrow = (dir, icon, label) => (
    <button type="button" className={`round-btn pc-arrow ${dir < 0 ? 'prev' : 'next'}`} onClick={() => step(dir)} aria-label={`${label}: ${name}`}>
      <Icon name={icon} size={18} />
    </button>
  );
  return (
    <div className={`pc-images ${count > 1 ? 'multi' : ''}`} onPointerEnter={() => setTouched(true)} {...(count > 1 ? swipe : {})}>
      <Link to={href} tabIndex={-1} aria-hidden="true" draggable={false}>
        <Img key={list[current]} src={list[current]} small eager={eager || touched} onFail={() => list[current] && setFailed((f) => [...f, list[current]])} />
      </Link>
      {count > 1 && (
        <>
          {arrow(-1, 'chevronLeft', t('წინა სურათი'))}
          {arrow(1, 'chevronRight', t('შემდეგი სურათი'))}
          <span className="pc-dots" aria-hidden="true">
            {count <= MAX_DOTS ? list.map((src, i) => <i key={src} className={i === current ? 'on' : ''} />) : <b>{`${current + 1} / ${count}`}</b>}
          </span>
        </>
      )}
    </div>
  );
};
export default CardImages;
