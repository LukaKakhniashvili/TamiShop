import { Link } from 'react-router-dom';
import { useCart } from '../../context/CartContext';
import { t } from '../../i18n';
import { productImages } from '../../utils/image';
import { defaultVariant } from '../../utils/variants';
import Img from '../Img';
import { formatPrice } from '../ui';

/** „ხშირად ყიდულობენ ერთად" — საჩვენებელი ფასი; ფასდაკლებას კალათაში სერვერი ითვლის (services/pricing.js) */
const Bundles = ({ bundles, productId, variant }) => {
  const { addToCart, setDrawerOpen } = useCart();
  if (!bundles?.length) return null;
  const chosen = (p) => (p._id === productId && variant) || defaultVariant(p);
  const addAll = (products) => {
    const ok = products.map((p) => addToCart(p, { variant: chosen(p), silent: true }));
    if (ok.every(Boolean)) setDrawerOpen(true);
  };
  return (
    <section className="pd-section">
      <h2>{t('ხშირად ყიდულობენ ერთად')}</h2>
      {bundles.map((b) => {
        const full = b.products.reduce((sum, p) => sum + (chosen(p) || p).price, 0);
        const total = full * (1 - b.discountPercent / 100);
        return (
          <div className="card bundle" key={b._id}>
            <ul>
              {b.products.map((p) => (
                <li key={p._id}>
                  <Link to={`/product/${p.slug}`}>
                    <Img src={chosen(p)?.images?.[0] || productImages(p)[0]} small />
                    <span>{p.name}</span>
                  </Link>
                  <small>{[chosen(p)?.options.map((o) => o.value).join(' / '), formatPrice((chosen(p) || p).price)].filter(Boolean).join(' · ')}</small>
                </li>
              ))}
            </ul>
            <div className="bundle-buy">
              <span>{b.title}</span>
              <div className={`price ${b.discountPercent ? 'sale' : ''}`}>
                <span className="price-now">{formatPrice(total)}</span>
                {b.discountPercent > 0 && <s className="price-old">{formatPrice(full)}</s>}
              </div>
              {b.discountPercent > 0 && <small className="save">{t('ზოგავთ {sum} ({n}%)', { sum: formatPrice(full - total), n: b.discountPercent })}</small>}
              <button type="button" className="btn btn-primary" onClick={() => addAll(b.products)}>
                {t('ყველას დამატება')}
              </button>
            </div>
          </div>
        );
      })}
    </section>
  );
};
export default Bundles;
