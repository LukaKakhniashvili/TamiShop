import { Fragment, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../api/axios';
import { useAuth } from '../../context/AuthContext';
import { useCart } from '../../context/CartContext';
import { useStore } from '../../context/StoreContext';
import { useRequest } from '../../hooks/useRequest';
import { t } from '../../i18n';
import BrandTile from '../BrandTile';
import { getViewedIds } from '../../utils/activity';
import { imageUrl, richHtml } from '../../utils/image';
import { categoryIcon } from '../../utils/categoryIcon';
import { DEAL_MIN_DISCOUNT } from '../catalog/params';
import Countdown from '../Countdown';
import Icon from '../Icon';
import Img from '../Img';
import { formatPrice } from '../ui';
import Hero from './Hero';
import ProductRail from './ProductRail';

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

const productRail = (s) => (
  <LazyRail key={s.key} title={s.title} text={s.text || (s.sourceKind === 'deals' ? t('{n}%+ ფასდაკლება', { n: DEAL_MIN_DISCOUNT }) : undefined)} load={(signal) => api.get(`/homepage-products/${s.key}`, { signal }).then((r) => r.data)} to={s.link || undefined} />
);

const CampaignRails = ({ type, campaigns }) =>
  campaigns
    .filter((c) => !type || c.type === type)
    .map((c) => <ProductRail key={c._id} title={c.title} text={c.description} aside={c.endsAt && <Countdown to={c.endsAt} />} products={c.products} to={`/products?campaign=${encodeURIComponent(c.slug)}`} />);

const Recommended = ({ title, text, limit }) => {
  const { user, loading } = useAuth();
  const { items } = useCart();
  const itemsRef = useRef(items);
  itemsRef.current = items;
  return (
    <LazyRail
      title={title}
      text={text}
      cacheKey={user?._id || 'guest'}
      enabled={!loading}
      load={(signal) =>
        api
          .get('/product-recommended', { params: { limit, viewed: getViewedIds().join(',') || undefined, cart: itemsRef.current.map((i) => i.productId).join(',') || undefined }, signal })
          .then((r) => r.data.products)
      }
    />
  );
};

export const RecentlyViewed = ({ exclude, title = t('ბოლოს ნანახი') }) => {
  const ids = getViewedIds().filter((id) => id !== exclude).slice(0, 12);
  if (!ids.length) return null;
  return <LazyRail title={title} cacheKey={ids.join(',')} load={(signal) => api.get('/product-by-ids', { params: { ids: ids.join(',') }, signal }).then((r) => r.data.filter((p) => !p.unavailable))} />;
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
const PopularCategories = ({ title }) => {
  const { homeCategories } = useStore();
  if (!homeCategories.length) return null;
  return (
    <section aria-labelledby="popular-categories">
      <header className="section-head">
        <h2 id="popular-categories">{title || t('პოპულარული კატეგორიები')}</h2>
      </header>
      <div className="cat-tiles">
        {homeCategories.map((c) => (
          <CategoryCard key={c._id} category={c} />
        ))}
      </div>
    </section>
  );
};

const PopularBrands = ({ title, link, limit }) => {
  const { data } = useRequest((signal) => api.get('/brand-list', { signal }).then((r) => r.data));
  const brands = (data || []).filter((b) => b.isFeatured).sort((a, b) => b.productCount - a.productCount).slice(0, limit);
  if (!brands.length) return null;
  return (
    <section aria-labelledby="popular-brands">
      <header className="section-head">
        <h2 id="popular-brands">{title || t('პოპულარული ბრენდები')}</h2>
        <Link to={link || '/brands'} className="link">{t('ყველას ნახვა')}</Link>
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
const ServiceBenefits = () => {
  const { settings } = useStore();
  const delivery = settings.deliveryMethods.filter((m) => m.type !== 'pickup'); // უფასო გატანა „უფასო მიწოდებად" არ ჩანს
  const cheapest = [...delivery].sort((a, b) => a.cost - b.cost)[0];
  const freeFrom = delivery.find((m) => m.freeFrom > 0)?.freeFrom;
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

/** სარეკლამო სურათი; სურათის გარეშე არ ჩანს */
const ImageBlock = ({ title, text, image, imageMobile, imageAlt, link }) => {
  if (!image) return null;
  const body = (
    <>
      <picture>
        {imageMobile && <source media="(max-width: 720px)" srcSet={imageUrl(imageMobile)} />}
        <img src={imageUrl(image)} alt={imageAlt || title} loading="lazy" />
      </picture>
      {(title || text) && (
        <span className="promo-copy">
          {title && <strong>{title}</strong>}
          {text && <span>{text}</span>}
        </span>
      )}
    </>
  );
  if (!link) return <section className="promo-block">{body}</section>;
  return /^https?:/i.test(link) ? <a className="promo-block" href={link} target="_blank" rel="noopener noreferrer">{body}</a> : <Link className="promo-block" to={link}>{body}</Link>;
};

/** HTML-ს სერვერი ასუფთავებს შენახვისას */
const InfoBlock = ({ title, content, link }) =>
  content ? (
    <section className="card card-pad info-block">
      {title && <h2>{title}</h2>}
      <div className="rich-text" dangerouslySetInnerHTML={{ __html: richHtml(content) }} />
      {link && <Link to={link} className="link">{t('დეტალურად')}</Link>}
    </section>
  ) : null;

const SECTIONS = {
  hero: () => <Hero />,
  categories: (s) => <PopularCategories title={s.title} />,
  benefits: () => <ServiceBenefits />,
  products: productRail,
  recommended: (s) => <Recommended title={s.title} text={s.text} limit={s.limit} />,
  recent: (s) => <RecentlyViewed title={s.title} />,
  campaigns: (s, { campaigns }) => <CampaignRails type={s.campaignType} campaigns={campaigns} />,
  brands: (s) => <PopularBrands title={s.title} link={s.link} limit={s.limit} />,
  image: ({ key, ...s }) => <ImageBlock {...s} />,
  info: ({ key, ...s }) => <InfoBlock {...s} />,
};
const RAILS = ['products', 'recommended', 'recent', 'campaigns'];

/** სექციების თანმიმდევრობა სერვერიდან მოდის; მიმდევრობით მდგომი პროდუქტების სექციები ერთ ბადეში ჯგუფდება */
const HomeSections = ({ sections }) => {
  const hasCampaigns = sections.some((s) => s.type === 'campaigns');
  const { data } = useRequest((signal) => api.get('/campaign-list', { signal }).then((r) => r.data), hasCampaigns ? 'campaigns' : null);
  const groups = [];
  for (const s of sections.filter((x) => SECTIONS[x.type])) {
    const rail = RAILS.includes(s.type);
    if (rail && groups.at(-1)?.rail) groups.at(-1).items.push(s);
    else groups.push({ rail, items: [s] });
  }
  const render = (s) => <Fragment key={s.key}>{SECTIONS[s.type](s, { campaigns: data || [] })}</Fragment>;
  return groups.map((g) => (g.rail ? <div className="rails" key={g.items[0].key}>{g.items.map(render)}</div> : render(g.items[0])));
};
export default HomeSections;
