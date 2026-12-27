import { useEffect, useRef, useState } from 'react';
import { t } from '../../i18n';
import Icon from '../Icon';
import Img from '../Img';
import Overlay from '../Overlay';

const useSwipe = (onSwipe) => {
  const start = useRef(null);
  return {
    onTouchStart: (e) => (start.current = e.touches.length === 1 ? e.touches[0] : null),
    onTouchEnd: (e) => {
      if (!start.current) return;
      const dx = e.changedTouches[0].clientX - start.current.clientX;
      const dy = e.changedTouches[0].clientY - start.current.clientY;
      if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) onSwipe(dx < 0 ? 1 : -1);
    },
  };
};

const Gallery = ({ images, name, badges }) => {
  const [index, setIndex] = useState(0);
  const [full, setFull] = useState(false);
  const [origin, setOrigin] = useState(null); // მაუსის წერტილი — zoom მხოლოდ მაუსით
  const list = images.length ? images : [''];
  const key = list.join('|');
  useEffect(() => setIndex(0), [key]);
  const current = Math.min(index, list.length - 1);
  const step = (dir) => setIndex((current + dir + list.length) % list.length);
  const swipe = useSwipe(step);
  const onKeyDown = (e) => {
    if (list.length < 2) return;
    if (e.key === 'ArrowLeft') step(-1);
    if (e.key === 'ArrowRight') step(1);
  };
  const arrows = list.length > 1 && (
    <>
      <button type="button" className="round-btn gallery-arrow prev" onClick={() => step(-1)} aria-label={t('წინა სურათი')}>
        <Icon name="chevronLeft" size={20} />
      </button>
      <button type="button" className="round-btn gallery-arrow next" onClick={() => step(1)} aria-label={t('შემდეგი სურათი')}>
        <Icon name="chevronRight" size={20} />
      </button>
    </>
  );
  const thumbs = list.length > 1 && (
    <div className="thumbs">
      {list.map((src, i) => (
        <button key={src} type="button" className={`thumb ${i === current ? 'active' : ''}`} onClick={() => setIndex(i)} aria-label={t('სურათი {n}', { n: i + 1 })} aria-current={i === current || undefined}>
          <Img src={src} small />
        </button>
      ))}
    </div>
  );
  return (
    <div className="gallery" onKeyDown={onKeyDown}>
      <div className="gallery-main" {...swipe}>
        {badges}
        <button
          type="button"
          className={`gallery-zoom ${origin ? 'zoomed' : ''}`}
          style={origin ? { '--origin': origin } : undefined}
          onClick={() => setFull(true)}
          onPointerMove={(e) => {
            if (e.pointerType !== 'mouse') return;
            const r = e.currentTarget.getBoundingClientRect();
            setOrigin(`${((e.clientX - r.left) / r.width) * 100}% ${((e.clientY - r.top) / r.height) * 100}%`);
          }}
          onPointerLeave={() => setOrigin(null)}
          aria-label={t('სურათის სრულ ეკრანზე გახსნა')}
        >
          <Img key={list[current]} src={list[current]} alt={name} eager sizes="(max-width: 900px) 100vw, 560px" />
          <span className="gallery-expand">
            <Icon name="expand" size={18} />
          </span>
        </button>
        {arrows}
      </div>
      {thumbs}
      <Overlay open={full} onClose={() => setFull(false)} side="full" title={name}>
        <div className="gallery-full" onKeyDown={onKeyDown} {...swipe}>
          <Img src={list[current]} alt={`${name} — ${current + 1} / ${list.length}`} eager sizes="100vw" />
          {arrows}
        </div>
        {thumbs}
      </Overlay>
    </div>
  );
};
export default Gallery;
