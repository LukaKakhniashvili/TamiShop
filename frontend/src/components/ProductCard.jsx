import { Link } from 'react-router-dom';
import { useCart } from '../context/CartContext';
import { useLists } from '../context/ListsContext';
import { useStore } from '../context/StoreContext';
import { t } from '../i18n';
import { productImages } from '../utils/image';
import Icon from './Icon';
import CardImages from './product/CardImages';
import { Price, Stars, productDiscount } from './ui';

export const WishlistButton = ({ product, className = 'round-btn', label = false }) => {
  const { inWishlist, toggleWishlist, wishlistEnabled } = useLists();
  if (!wishlistEnabled) return null;
  const on = inWishlist(product._id);
  const text = on ? t('სურვილებიდან ამოღება') : t('სურვილებში დამატება');
  return (
    <button type="button" className={`${className} ${on ? 'on' : ''}`} aria-pressed={on} aria-label={label ? undefined : `${text}: ${product.name}`} title={text} onClick={() => toggleWishlist(product)}>
      <Icon name="heart" size={18} /> {label && t('სურვილები')}
    </button>
  );
};
export const CompareButton = ({ product, className = 'round-btn', label = false }) => {
  const { inCompare, toggleCompare, compareEnabled } = useLists();
  if (!compareEnabled) return null;
  const on = inCompare(product._id);
  const text = on ? t('შედარებიდან ამოღება') : t('შედარებაში დამატება');
  return (
    <button type="button" className={`${className} ${on ? 'on' : ''}`} aria-pressed={on} aria-label={label ? undefined : `${text}: ${product.name}`} title={text} onClick={() => toggleCompare(product)}>
      <Icon name="compare" size={18} /> {label && t('შედარება')}
    </button>
  );
};

/** პროდუქტის ბარათი — ერთი და იგივე ყველა სიაში. onRemove — სურვილების გვერდზე */
const ProductCard = ({ product, eager = false, onRemove }) => {
  const { addToCart } = useCart();
  const { reviews: reviewsEnabled } = useStore().settings.features;
  const href = `/product/${product.slug || product._id}`;
  const discount = productDiscount(product);
  const hasVariants = product.variants?.some((v) => v.isActive);
  const specs = product.cardSpecs || []; // შერჩეული და დალაგებულია სერვერზე, კატეგორიის პარამეტრებით
  const available = product.inStock && !product.unavailable;

  return (
    <article className={`product-card ${available ? '' : 'out'}`}>
      <div className="pc-media">
        <CardImages images={productImages(product)} name={product.name} href={href} eager={eager} />
        <div className="pc-badges">
          {discount > 0 && <span className="pc-badge">-{discount}%</span>}
          {product.isNew && <span className="pc-badge new">{t('ახალი')}</span>}
        </div>
        <div className="pc-tools">
          {onRemove ? (
            <button type="button" className="round-btn" onClick={() => onRemove(product)} aria-label={t('{name} - წაშლა', { name: product.name })} title={t('წაშლა')}>
              <Icon name="x" size={18} />
            </button>
          ) : (
            <WishlistButton product={product} />
          )}
          <CompareButton product={product} />
        </div>
      </div>
      <div className="pc-body">
        <span className="pc-brand">{product.brand?.name || product.category?.name}</span>
        <h3 className="pc-name">
          <Link to={href}>{product.name}</Link>
        </h3>
        {specs.length > 0 && <p className="pc-specs">{specs.map((s) => s.value).join(' · ')}</p>}
        {reviewsEnabled && product.reviewCount > 0 && <Stars value={product.rating} count={product.reviewCount} />}
        <div className="pc-foot">
          <Price price={product.price} oldPrice={product.oldPrice} onSale={product.onSale} />
          <span className={`pc-stock ${available ? 'in' : 'out'}`}>{product.unavailable ? t('აღარ იყიდება') : !available ? t('ამოწურულია') : product.stockStatus === 'low_stock' ? t('დარჩენილია მცირე რაოდენობა') : t('მარაგშია')}</span>
        </div>
        {available && hasVariants ? (
          <Link to={href} className="btn pc-buy" aria-label={t('ვარიანტის არჩევა: {name}', { name: product.name })}>
            {t('ვარიანტის არჩევა')}
          </Link>
        ) : (
          <button type="button" className="btn btn-primary pc-buy" disabled={!available} onClick={() => addToCart(product)} aria-label={t('კალათაში დამატება: {name}', { name: product.name })}>
            <Icon name="cart" size={18} /> <span>{t('კალათაში')}</span>
          </button>
        )}
      </div>
    </article>
  );
};
export default ProductCard;
