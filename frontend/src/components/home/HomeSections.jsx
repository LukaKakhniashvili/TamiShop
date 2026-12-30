import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../api/axios';
import { useAuth } from '../../context/AuthContext';
import { useCart } from '../../context/CartContext';
import { useStore } from '../../context/StoreContext';
import { useRequest } from '../../hooks/useRequest';
import { t } from '../../i18n';
import BrandTile from '../BrandTile';
import { getViewedIds } from '../../utils/activity';
import { categoryIcon } from '../../utils/categoryIcon';
import { DEAL_MIN_DISCOUNT } from '../catalog/params';
import Countdown from '../Countdown';
import Icon from '../Icon';
import Img from '../Img';
import { formatPrice } from '../ui';
import ProductRail from './ProductRail';

const LIMIT = 10;

/** სექცია მონაცემს ითხოვს მხოლოდ ეკრანთან მოახლოებისას */
const useNearViewport = () => {
  const ref = useRef(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const io = new IntersectionObserver(([entry]) => entry.isIntersecting && setNear(true), { rootMargin: '600px 0px' });
    io.observe(ref.current);
    return () => io.disconnect();
  }, []);
  return [ref, near];
};

export const LazyRail = ({ load, cacheKey = 'x', enabled = true, ...props }) => {
  const [ref, near] = useNearViewport();
  const { data, error } = useRequest(load, near && enabled ? cacheKey : null);
  return (
    <div ref={ref} className="lazy-rail">
      <ProductRail products={error ? [] : data} {...props} />
    </div>
  );
};

const list = (params) => (signal) => api.get('/product-list', { params: { limit: LIMIT, ...params }, signal }).then((r) => r.data.products);

export const ProductSections = () => {
  const { categories } = useStore();
  const { user, loading } = useAuth();
  const { items } = useCart();
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const viewed = getViewedIds();
  const campaigns = useRequest((signal) => api.get('/campaign-list', { signal }).then((r) => r.data)).data || [];
  const accessories = categories.find((c) => c.productCount > 0 && /აქსესუარ|accessor/i.test(`${c.name} ${c.slug}`));
  const campaignRails = (type) =>
    campaigns
      .filter((c) => c.type === type)
      .map((c) => <ProductRail key={c._id} title={c.title} text={c.description} aside={c.endsAt && <Countdown to={c.endsAt} />} products={c.products} to={`/products?campaign=${encodeURIComponent(c.slug)}`} />);

  return (
    <div className="rails">
      {campaignRails('flash')}
      <LazyRail title={t('რჩეული პროდუქტები')} load={list({ featured: true, sort: 'recommended' })} to="/products?featured=1" />
      <LazyRail title={t('განსაკუთრებული შეთავაზებები')} text={t('{n}%+ ფასდაკლება', { n: DEAL_MIN_DISCOUNT })} load={list({ minDiscount: DEAL_MIN_DISCOUNT, sort: 'discount_desc' })} to="/products?deals=1&sort=discount_desc" />
      <LazyRail title={t('ბესტსელერები')} load={(signal) => api.get('/product-best-sellers', { params: { limit: LIMIT }, signal }).then((r) => r.data)} to="/products?sort=popular" />
      <LazyRail title={t('ახალი პროდუქტები')} load={list({ newOnly: true, sort: 'newest' })} to="/products?new=1&sort=newest" />
      {campaignRails('seasonal')}
      <LazyRail title={t('ფასდაკლებული პროდუქტები')} load={list({ discounted: true, sort: 'popular' })} to="/offers" />
      {accessories && <LazyRail title={t('პოპულარული აქსესუარები')} cacheKey={accessories._id} load={list({ category: accessories.slug, sort: 'popular' })} to={`/category/${accessories.slug}?sort=popular`} />}
      <LazyRail
        title={t('რეკომენდებული თქვენთვის')}
        cacheKey={user?._id || 'guest'}
        enabled={!loading}
        load={(signal) =>
          api
            .get('/product-recommended', { params: { limit: LIMIT, viewed: getViewedIds().join(',') || undefined, cart: itemsRef.current.map((i) => i.productId).join(',') || undefined }, signal })
            .then((r) => r.data.products)
        }
      />
      {viewed.length > 0 && <RecentlyViewed />}
    </div>
  );
};

export const RecentlyViewed = ({ exclude }) => {
  const ids = getViewedIds().filter((id) => id !== exclude).slice(0, 12);
  if (!ids.length) return null;
  return <LazyRail title={t('ბოლოს ნანახი')} cacheKey={ids.join(',')} load={(signal) => api.get('/product-by-ids', { params: { ids: ids.join(',') }, signal }).then((r) => r.data.filter((p) => !p.unavailable))} />;
};

/** სურათი → არჩეული ხატულა → ნაგულისხმევი ხატულა; გაფუჭებული სურათის ადგილასაც ხატულა ჩანს */
const CategoryCard = ({ category }) => {
  const [failed, setFailed] = useState(false);
  return (
    <Link to={`/category/${category.slug}`} className="cat-tile">
      <span className="cat-tile-img">{category.image && !failed ? <Img src={category.image} small onFail={() => setFailed(true)} /> : <Icon name={categoryIcon(category)} size={40} />}</span>
      <strong>{category.name}</strong>
    </Link>
  );
};

/** პანელში მთავარ გვერდზე ჩართული კატეგორიები; ერთიც თუ არ არის, სექცია არ ჩანს */
export const PopularCategories = () => {
  const { homeCategories } = useStore();
  if (!homeCategories.length) return null;
  return (
    <section aria-labelledby="popular-categories">
      <header className="section-head">
        <h2 id="popular-categories">{t('პოპულარული კატეგორიები')}</h2>
      </header>
      <div className="cat-tiles">
        {homeCategories.map((c) => (
          <CategoryCard key={c._id} category={c} />
        ))}
      </div>
    </section>
  );
};

export const PopularBrands = () => {
  const { data } = useRequest((signal) => api.get('/brand-list', { signal }).then((r) => r.data));
  const brands = (data || []).filter((b) => b.isFeatured).sort((a, b) => b.productCount - a.productCount).slice(0, 12);
  if (!brands.length) return null;
  return (
    <section aria-labelledby="popular-brands">
      <header className="section-head">
        <h2 id="popular-brands">{t('პოპულარული ბრენდები')}</h2>
        <Link to="/brands" className="link">{t('ყველას ნახვა')}</Link>
      </header>
      <div className="brand-grid">
        {brands.map((b) => (
          <BrandTile key={b._id} brand={b} />
        ))}
      </div>
    </section>
  );
};

/** მხოლოდ რეალურად მოქმედი პირობები — მაღაზიის პარამეტრებიდან */
export const ServiceBenefits = () => {
  const { settings } = useStore();
  const cheapest = [...settings.deliveryMethods].sort((a, b) => a.cost - b.cost)[0];
  const freeFrom = settings.deliveryMethods.find((m) => m.freeFrom > 0)?.freeFrom;
  const methods = (settings.paymentMethods || []).map((m) => m.id);
  const items = [
    cheapest && {
      icon: 'truck',
      to: '/delivery',
      title: cheapest.cost === 0 ? t('უფასო მიწოდება') : freeFrom ? t('უფასო მიწოდება {sum}-დან', { sum: formatPrice(freeFrom) }) : t('მიწოდება {sum}-დან', { sum: formatPrice(cheapest.cost) }),
      text: [t(cheapest.coverage), t(cheapest.estimate)].filter(Boolean).join(' · '),
    },
    methods.includes('cod') && { icon: 'receipt', to: '/payment-methods', title: t('გადახდა მიღებისას'), text: t('გადაიხდით კურიერთან') },
    methods.includes('card') && { icon: 'card', to: '/payment-methods', title: t('ბარათით გადახდა'), text: t('ბანკის დაცულ გვერდზე') },
    settings.availablePages.includes('warranty') && { icon: 'shield', to: '/warranty', title: t('გარანტია'), text: t('იხილეთ პირობები') },
    settings.availablePages.includes('returns') && { icon: 'refresh', to: '/returns', title: t('დაბრუნება და გაცვლა'), text: t('იხილეთ პირობები') },
  ].filter(Boolean);
  if (!items.length) return null;
  return (
    <ul className="benefits">
      {items.map((b) => (
        <li key={b.title}>
          <Link to={b.to}>
            <Icon name={b.icon} size={26} />
            <span>
              <strong>{b.title}</strong>
              <small>{b.text}</small>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
};
