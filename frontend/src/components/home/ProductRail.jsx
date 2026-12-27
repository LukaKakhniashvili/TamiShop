import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { t } from '../../i18n';
import Icon from '../Icon';
import ProductCard from '../ProductCard';

/** ჰორიზონტალური პროდუქტების სექცია. products: null — იტვირთება, [] — სექცია იმალება; to — „ყველას ნახვა" */
const ProductRail = ({ id, title, text, aside, products, to }) => {
  const trackRef = useRef(null);
  const autoId = useId();
  const [edges, setEdges] = useState({ start: true, end: true });
  const measure = useCallback(() => {
    const el = trackRef.current;
    if (el) setEdges({ start: el.scrollLeft <= 4, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 4 });
  }, []);
  useEffect(() => {
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [products, measure]);

  if (products?.length === 0) return null;
  const scroll = (dir) => trackRef.current.scrollBy({ left: dir * trackRef.current.clientWidth * 0.9, behavior: 'smooth' });
  return (
    <section className="rail" id={id} aria-labelledby={`${autoId}-t`} aria-busy={!products}>
      <header className="section-head">
        <div>
          <h2 id={`${autoId}-t`}>{title}</h2>
          {text && <p>{text}</p>}
        </div>
        {aside}
        <div className="section-actions">
          {to && (
            <Link to={to} className="link" aria-label={`${t('ყველას ნახვა')}: ${title}`}>
              {t('ყველას ნახვა')}
            </Link>
          )}
          {!(edges.start && edges.end) && (
            <span className="rail-arrows">
              <button type="button" className="round-btn" onClick={() => scroll(-1)} disabled={edges.start} aria-label={t('წინა')}>
                <Icon name="chevronLeft" size={18} />
              </button>
              <button type="button" className="round-btn" onClick={() => scroll(1)} disabled={edges.end} aria-label={t('შემდეგი')}>
                <Icon name="chevronRight" size={18} />
              </button>
            </span>
          )}
        </div>
      </header>
      <div className="rail-track" ref={trackRef} onScroll={measure}>
        {products ? products.map((p) => <ProductCard key={p._id} product={p} />) : [0, 1, 2, 3, 4].map((i) => <div key={i} className="skeleton rail-skeleton" />)}
      </div>
    </section>
  );
};
export default ProductRail;
