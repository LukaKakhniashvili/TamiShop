import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import api from '../api/axios';
import Breadcrumbs from '../components/Breadcrumbs';
import Icon from '../components/Icon';
import { CompareButton, WishlistButton } from '../components/ProductCard';
import { RecentlyViewed } from '../components/home/HomeSections';
import ProductRail from '../components/home/ProductRail';
import Bundles from '../components/product/Bundles';
import AlertForm from '../components/product/AlertForm';
import Gallery from '../components/product/Gallery';
import Reviews from '../components/product/Reviews';
import { Price, QuantityStepper, Stars, formatPrice, productDiscount } from '../components/ui';
import { conditionLabels } from '../constants';
import { cartLine, useCart } from '../context/CartContext';
import { useStore } from '../context/StoreContext';
import { useRequest } from '../hooks/useRequest';
import useSeo, { breadcrumbLd } from '../hooks/useSeo';
import { t } from '../i18n';
import { trackProductView } from '../utils/activity';
import { imageUrl, productImages, richHtml } from '../utils/image';
import { activeVariants, defaultVariant, isAvailable, variantGroups } from '../utils/variants';
import { saveBuyNow } from '../utils/buyNow';
import LoadError from './LoadError';

const Skeleton = () => (
  <div className="container page" role="status" aria-label={t('იტვირთება...')}>
    <div className="pd">
      <div className="skeleton" style={{ aspectRatio: '1 / 1' }} />
      <div className="form-stack">
        <div className="skeleton" style={{ height: 34, width: '85%' }} />
        <div className="skeleton" style={{ height: 34, width: '40%' }} />
        <div className="skeleton" style={{ height: 160 }} />
      </div>
    </div>
  </div>
);

const productLd = (p, images) => ({
  '@context': 'https://schema.org',
  '@type': 'Product',
  name: p.name,
  ...(images.length ? { image: images.map((s) => new URL(imageUrl(s), window.location.origin).href) } : {}),
  ...(p.sku ? { sku: p.sku } : {}),
  ...(p.brand ? { brand: { '@type': 'Brand', name: p.brand.name } } : {}),
  offers: { '@type': 'Offer', priceCurrency: 'GEL', price: p.price, availability: `https://schema.org/${p.inStock ? 'InStock' : 'OutOfStock'}`, url: `${window.location.origin}/product/${p.slug}` },
  ...(p.reviewCount > 0 ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: p.rating, reviewCount: p.reviewCount } } : {}),
});
const plainText = (html) => new DOMParser().parseFromString(html || '', 'text/html').body.textContent.replace(/\s+/g, ' ').trim();

const ProductDetail = () => {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const { settings } = useStore();
  const { addToCart, items } = useCart();
  const [quantity, setQuantity] = useState(1);
  const [barVisible, setBarVisible] = useState(false);
  const buyRef = useRef(null);

  const { data: product, error, reload } = useRequest((signal) => api.get(`/product-details/${encodeURIComponent(id)}`, { signal }).then((r) => r.data), id);
  const related = useRequest((signal) => api.get(`/product-related/${product._id}`, { signal }).then((r) => r.data), product?._id || null).data;
  useEffect(() => trackProductView(product?._id), [product?._id]);

  const variants = activeVariants(product);
  const variant = variants.find((v) => v._id === params.get('variant')) || defaultVariant(product);
  useEffect(() => setQuantity(1), [variant?._id, product?._id]);

  // მობილური ყიდვის ზოლი ჩანს, როცა ძირითადი ღილაკები ეკრანს ზემოთაა
  useEffect(() => {
    if (!buyRef.current) return undefined;
    // ქვედა საზღვარი გაფართოებულია: „გადაკვეთა" წყდება მხოლოდ მაშინ, როცა ღილაკები ზემოთ გავიდა — სწრაფი გადახვევისასაც
    const io = new IntersectionObserver(([e]) => setBarVisible(!e.isIntersecting), { rootMargin: '0px 0px 100000px 0px' });
    io.observe(buyRef.current);
    return () => io.disconnect();
  }, [product?._id]);

  const crumbs = product ? [...product.breadcrumbs.map((c) => ({ name: c.name, to: `/category/${c.slug}` })), { name: product.name, to: `/product/${product.slug}` }] : [];
  const allImages = productImages(product);
  useSeo({
    title: product?.name,
    description: product && plainText(product.description).slice(0, 300),
    path: product && `/product/${product.slug}`,
    noindex: Boolean(error),
    image: allImages[0] && !allImages[0].startsWith('data:') ? new URL(imageUrl(allImages[0]), window.location.origin).href : undefined,
    jsonLd: product && [breadcrumbLd(crumbs), productLd(product, allImages.filter((s) => !s.startsWith('data:')))],
  });

  if (error) return <LoadError error={error} reload={reload} title={t('პროდუქტი ვერ მოიძებნა')} />;
  if (!product) return <Skeleton />;
  if (id === product._id && product.slug !== id) return <Navigate to={{ pathname: `/product/${product.slug}`, search: params.toString() }} replace />;

  const source = variant || product;
  const onSale = variant ? variant.oldPrice > variant.price : product.onSale;
  const discount = productDiscount({ price: source.price, oldPrice: source.oldPrice, onSale });
  const stock = variant ? variant.stockQuantity : product.stockQuantity;
  const inStock = variant ? isAvailable(variant) : product.inStock;
  const max = Math.min(99, stock ?? 99);
  const inCart = items.some((i) => i.productId === product._id && (i.variantId || null) === (variant?._id || null));
  const images = variant?.images?.length ? [...variant.images, ...allImages.filter((s) => !variant.images.includes(s))] : allImages;
  const sku = variant?.sku || product.sku;
  const delivery = settings.deliveryMethods;
  // კატეგორიის მახასიათებლები და პროდუქტის თავისუფალი ტექსტი; გამეორებას სერვერი აცილებს
  const specifications = [...(product.attributeDetails || []).map((x) => ({ key: x.label, value: x.value })), ...(product.specifications || [])];

  const choose = (v) => {
    const next = new URLSearchParams(params);
    next.set('variant', v._id);
    setParams(next, { replace: true });
  };
  const buyNow = () => {
    saveBuyNow(cartLine(product, { quantity, variant })); // კალათა უცვლელი რჩება
    navigate('/checkout?mode=buy');
  };
  const buttons = (
    <>
      <button type="button" className="btn btn-primary btn-lg" disabled={!inStock} onClick={() => addToCart(product, { quantity, variant })}>
        <Icon name={inCart ? 'check' : 'cart'} size={20} /> {inStock ? t('კალათაში') : t('ამოწურულია')}
      </button>
      <button type="button" className="btn btn-dark btn-lg" disabled={!inStock} onClick={buyNow}>
        {t('ახლავე ყიდვა')}
      </button>
    </>
  );

  return (
    <div className="container page">
      <Breadcrumbs items={crumbs} />
      <div className="pd">
        <Gallery
          images={images}
          name={product.name}
          badges={
            <div className="pc-badges">
              {discount > 0 && <span className="pc-badge">-{discount}%</span>}
              {product.isNew && <span className="pc-badge new">{t('ახალი')}</span>}
            </div>
          }
        />

        <div className="pd-info">
          {product.brand && (
            <Link to={`/brand/${product.brand.slug}`} className="link">
              {product.brand.name}
            </Link>
          )}
          <h1>{product.name}</h1>
          <div className="pd-meta">
            {product.reviewCount > 0 ? (
              <a href="#reviews">
                <Stars value={product.rating} count={product.reviewCount} />
              </a>
            ) : (
              <a href="#reviews" className="muted">
                {t('შეფასება ჯერ არ არის')}
              </a>
            )}
            {sku && <span className="muted">{t('კოდი: {sku}', { sku })}</span>}
            {product.condition !== 'new' && <span className="pill pill-neutral no-dot">{conditionLabels[product.condition]}</span>}
          </div>

          {product.shortDescription && <p className="pd-short">{product.shortDescription}</p>}

          <div className="pd-price" aria-live="polite">
            <Price price={source.price} oldPrice={source.oldPrice} onSale={onSale} />
            {discount > 0 && <span className="save">{t('ზოგავთ {sum}', { sum: formatPrice(source.oldPrice - source.price) })}</span>}
          </div>
          <p className={`pd-stock ${inStock ? 'in' : 'out'}`} aria-live="polite">
            {!inStock ? t('ამოწურულია') : source.stockStatus === 'low_stock' ? t('დარჩენილია მცირე რაოდენობა') : t('მარაგშია')}
          </p>

          {variants.length > 0 &&
            variantGroups(product, variant).map((g) => (
              <fieldset className="variant-group" key={g.key}>
                <legend>
                  {g.label}: <strong>{g.values.find((v) => v.selected)?.label}</strong>
                </legend>
                {g.values.map((v) => (
                  <label key={v.value} className={`${v.selected ? 'on' : ''} ${v.variant ? '' : 'off'}`} title={v.variant ? undefined : t('ეს კომბინაცია მიუწვდომელია')}>
                    <input type="radio" name={`variant-${g.key}`} className="sr-only" checked={v.selected} disabled={!v.variant} onChange={() => choose(v.variant)} />
                    {v.label}
                  </label>
                ))}
              </fieldset>
            ))}

          {product.features?.length > 0 && (
            <ul className="pd-features">
              {product.features.map((f, i) => (
                <li key={i}>
                  <Icon name="check" size={16} /> {f.text}
                </li>
              ))}
            </ul>
          )}

          <div className="pd-buy" ref={buyRef}>
            {inStock && <QuantityStepper value={quantity} max={max} onChange={setQuantity} />}
            {buttons}
          </div>
          <AlertForm key={`${variant?._id || product._id}${inStock}`} product={product} variant={variant} kind={inStock ? 'price_drop' : 'back_in_stock'} />
          <div className="pd-tools">
            <WishlistButton product={product} className="tool-btn" label />
            <CompareButton product={product} className="tool-btn" label />
          </div>

          <dl className="pd-facts">
            {delivery.length > 0 && (
              <div>
                <dt>
                  <Icon name="truck" size={19} /> {t('მიწოდება')}
                </dt>
                <dd>
                  {delivery.map((m) => (
                    <span key={m.id}>
                      {t(m.label)}: {m.cost > 0 ? formatPrice(m.cost) : t('უფასო')}
                      {m.estimate && `, ${t(m.estimate)}`}
                    </span>
                  ))}
                  <Link to="/delivery" className="link">{t('დეტალურად')}</Link>
                </dd>
              </div>
            )}
            {(product.warranty || settings.availablePages.includes('warranty')) && (
              <div>
                <dt>
                  <Icon name="shield" size={19} /> {t('გარანტია')}
                </dt>
                <dd>
                  {product.warranty && <span>{product.warranty}</span>}
                  {settings.availablePages.includes('warranty') && <Link to="/warranty" className="link">{t('პირობები')}</Link>}
                </dd>
              </div>
            )}
          </dl>
        </div>
      </div>

      <Bundles bundles={related?.bundles} productId={product._id} variant={variant} />

      {specifications.length > 0 && (
        <section className="pd-section">
          <h2>{t('მახასიათებლები')}</h2>
          <dl className="specs">
            {specifications.map((s, i) => (
              <div className="spec-row" key={i}>
                <dt>{s.key}</dt>
                <dd>{s.value}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
      {product.description && (
        <section className="pd-section">
          <h2>{t('აღწერა')}</h2>
          {/* HTML-ს ასუფთავებს სერვერი (utils/sanitize.js) */}
          <div className="rich-text" dangerouslySetInnerHTML={{ __html: richHtml(product.description) }} />
        </section>
      )}
      {settings.features.reviews && <Reviews productId={product._id} />}

      <div className="rails">
        <ProductRail title={t('თავსებადი აქსესუარები')} products={related?.compatible || []} />
        <ProductRail title={t('მსგავსი პროდუქტები')} products={related?.related || []} />
        <RecentlyViewed key={product._id} exclude={product._id} />
      </div>

      {barVisible && (
        <div className="buy-bar">
          <strong>{formatPrice(source.price)}</strong>
          {buttons}
        </div>
      )}
    </div>
  );
};
export default ProductDetail;
