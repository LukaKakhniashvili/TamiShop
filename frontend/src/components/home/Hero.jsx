import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../api/axios';
import { BRAND } from '../../constants';
import { useStore } from '../../context/StoreContext';
import { useRequest } from '../../hooks/useRequest';
import { t } from '../../i18n';
import { categoryIcon } from '../../utils/categoryIcon';
import { imageUrl } from '../../utils/image';
import Countdown from '../Countdown';
import Icon from '../Icon';
import { LogoMark } from '../Logo';

const INTERVAL = 6000;
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const Cta = ({ url, children }) =>
  /^https?:/i.test(url) ? (
    <a href={url} className="btn btn-primary btn-lg" target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  ) : (
    <Link to={url} className="btn btn-primary btn-lg">
      {children}
    </Link>
  );

const Slide = ({ banner, active, index, total }) => (
  <div className={`hero-slide ${active ? 'active' : ''} ${banner.imageDesktop ? 'has-image' : ''}`} role="group" aria-roledescription={t('სლაიდი')} aria-label={`${index + 1} / ${total}`} inert={active ? undefined : ''}>
    {banner.imageDesktop && (
      <picture>
        {banner.imageMobile && <source media="(max-width: 720px)" srcSet={imageUrl(banner.imageMobile)} />}
        <img src={imageUrl(banner.imageDesktop)} alt="" loading={index === 0 ? 'eager' : 'lazy'} fetchpriority={index === 0 ? 'high' : undefined} />
      </picture>
    )}
    <div className="hero-copy">
      <h2>{banner.title}</h2>
      {banner.subtitle && <p>{banner.subtitle}</p>}
      {banner.showCountdown && banner.endsAt && <Countdown to={banner.endsAt} />}
      {banner.targetUrl && <Cta url={banner.targetUrl}>{banner.ctaText || t('ნახვა')}</Cta>}
    </div>
  </div>
);

const Carousel = ({ banners }) => {
  const [current, setCurrent] = useState(0);
  const [paused, setPaused] = useState(reducedMotion);
  const [hover, setHover] = useState(false);
  const touch = useRef(null);
  const total = banners.length;
  const go = (i) => setCurrent((i + total) % total);

  useEffect(() => {
    if (paused || hover || total < 2) return undefined;
    const timer = setTimeout(() => setCurrent((c) => (c + 1) % total), INTERVAL);
    return () => clearTimeout(timer);
  }, [current, paused, hover, total]);

  const onTouchEnd = (e) => {
    const dx = e.changedTouches[0].clientX - touch.current.x;
    const dy = e.changedTouches[0].clientY - touch.current.y;
    if (total > 1 && Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) go(current + (dx < 0 ? 1 : -1));
  };
  return (
    <section
      className="hero"
      aria-roledescription={t('კარუსელი')}
      aria-label={t('აქციები')}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onFocus={() => setHover(true)}
      onBlur={() => setHover(false)}
      onTouchStart={(e) => (touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY })}
      onTouchEnd={onTouchEnd}
    >
      {banners.map((b, i) => (
        <Slide key={b._id} banner={b} active={i === current} index={i} total={total} />
      ))}
      {total > 1 && (
        <div className="hero-nav">
          <button type="button" onClick={() => go(current - 1)} aria-label={t('წინა')}>
            <Icon name="chevronLeft" size={18} />
          </button>
          {banners.map((b, i) => (
            <button key={b._id} type="button" className={`dot ${i === current ? 'active' : ''}`} onClick={() => go(i)} aria-label={t('სლაიდი {n}', { n: i + 1 })} aria-current={i === current || undefined} />
          ))}
          <button type="button" onClick={() => go(current + 1)} aria-label={t('შემდეგი')}>
            <Icon name="chevronRight" size={18} />
          </button>
          <button type="button" onClick={() => setPaused(!paused)} aria-label={paused ? t('ავტომატური გადართვის ჩართვა') : t('ავტომატური გადართვის შეჩერება')}>
            <Icon name={paused ? 'play' : 'pause'} size={16} />
          </button>
        </div>
      )}
    </section>
  );
};

// ბანერი ჯერ არ დამატებულა — ნეიტრალური ბრენდის პანელი, გამოგონილი აქციების გარეშე
const BrandPanel = () => (
  <section className="hero">
    <div className="hero-slide active brand-panel">
      <div className="hero-copy">
        <span lang="ja" className="hero-sign">{BRAND.signature}</span>
        <h2>{t('ელექტრონიკა, აქსესუარები და გაჯეტები')}</h2>
        <Link to="/products" className="btn btn-primary btn-lg">
          {t('კატალოგის ნახვა')} <Icon name="arrowRight" size={18} />
        </Link>
      </div>
      <LogoMark size={220} />
    </div>
  </section>
);

const Hero = () => {
  const { roots, loading } = useStore();
  const { data: banners, error } = useRequest((signal) => api.get('/banner-list', { signal }).then((r) => r.data));
  return (
    <div className="hero-grid">
      <nav className="hero-cats" aria-label={t('კატეგორიები')}>
        {loading
          ? [0, 1, 2, 3, 4, 5].map((i) => <div key={i} className="skeleton" />)
          : roots.slice(0, 9).map((c) => (
              <Link key={c._id} to={`/category/${c.slug}`}>
                <Icon name={categoryIcon(c)} size={19} />
                <span>{c.name}</span>
                <Icon name="chevronRight" size={15} />
              </Link>
            ))}
      </nav>
      {banners?.length ? <Carousel banners={banners} /> : banners || error ? <BrandPanel /> : <div className="hero skeleton" />}
    </div>
  );
};
export default Hero;
