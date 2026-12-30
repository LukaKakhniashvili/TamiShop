import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import api from '../../api/axios';
import { useStore } from '../../context/StoreContext';
import { useRequest } from '../../hooks/useRequest';
import { lang, t } from '../../i18n';
import Icon from '../Icon';
import Overlay from '../Overlay';
import ProductCard from '../ProductCard';
import { EmptyState, Pagination, ProductGridSkeleton } from '../ui';
import FilterPanel from './FilterPanel';
import { DEFAULT_SORT, PAGE_SIZE, SORT_OPTIONS, activeFilters, getPage, getSort, isFilterParam, listParam, sortLabel, toApiParams, toggleValue } from './params';

// ბოლო პასუხები — „უკან" ღილაკით დაბრუნებისას სია მაშინვე ჩანს და სქროლის პოზიცია აღდგება
const cache = new Map();
const remember = (key, data) => {
  cache.delete(key);
  cache.set(key, data);
  if (cache.size > 20) cache.delete(cache.keys().next().value);
  return data;
};
const load = (url) => (signal) => api.get(url, { signal }).then(({ data }) => remember(url, data));

/**
 * პროდუქტების სია: ფილტრები, ჩიპები, სორტირება, გვერდები. მთელი მდგომარეობა URL-შია.
 * @param fixed     გვერდის საკუთარი ფილტრი API-ს ფორმატით: { category } | { brand } | { discounted: 'true' }
 * @param title     სათაური; children — სათაურის ქვეშ (აღწერა, ქვეკატეგორიები)
 */
const ProductListing = ({ fixed = {}, title, children, emptyText }) => {
  const [params, setParams] = useSearchParams();
  const { categories } = useStore();
  const [drawer, setDrawer] = useState(false);
  const topRef = useRef(null);

  const query = toApiParams(params, fixed);
  const facetsUrl = `/product-facets?${new URLSearchParams([...query, ['within', fixed.category || '']])}`;
  const page = getPage(params);
  const sort = getSort(params);
  query.set('sort', sort);
  if (lang !== 'ka' && sort.startsWith('name')) query.set('lang', lang); // ანბანი იმ სახელით, რომელიც ჩანს
  query.set('page', page);
  query.set('limit', PAGE_SIZE);
  const listUrl = `/product-list?${query}`;

  const list = useRequest(load(listUrl), listUrl);
  const facetsRequest = useRequest(load(facetsUrl), facetsUrl, { keep: true });
  const facets = cache.get(facetsUrl) || facetsRequest.data;
  const data = list.data || cache.get(listUrl);

  const update = (change, { keepPage = false, replace = false } = {}) => {
    const next = new URLSearchParams(params);
    change(next);
    if (!keepPage) next.delete('page');
    if (next.get('sort') === DEFAULT_SORT) next.delete('sort');
    if (next.toString() !== params.toString()) setParams(next, { preventScrollReset: true, replace });
  };

  // კატეგორიის შეცვლის შემდეგ: ფილტრები, რომლებიც ახალ კატეგორიაში არ არსებობს, იხსნება
  const incompatible = cache.get(facetsUrl)?.incompatible;
  useEffect(() => {
    const stale = (incompatible || []).filter((f) => listParam(params, f.key).includes(f.value));
    if (stale.length) update((p) => stale.forEach((f) => toggleValue(p, f.key, f.value)), { replace: true });
  }, [incompatible]);

  // გვერდის ან ფილტრის შეცვლისას სიის დასაწყისი უნდა ჩანდეს
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (topRef.current?.getBoundingClientRect().top < 0) topRef.current.scrollIntoView({ block: 'start' });
  }, [listUrl]);

  const chips = activeFilters(params, facets, categories);
  const reset = () => update((p) => [...new Set(p.keys())].filter(isFilterParam).forEach((k) => p.delete(k)));
  const panel = <FilterPanel facets={facets} failed={Boolean(facetsRequest.error)} onRetry={facetsRequest.reload} params={params} update={update} hideBrand={Boolean(fixed.brand)} />;

  return (
    <div className="catalog" ref={topRef}>
      <aside className="catalog-filters" aria-label={t('ფილტრები')}>
        {panel}
      </aside>
      <section className="catalog-main" aria-busy={list.loading}>
        <header className="catalog-head">
          <div>
            <h1>{title}</h1>
            <span className="muted" role="status">
              {data ? t('{n} პროდუქტი', { n: data.total }) : ' '}
            </span>
          </div>
          <div className="catalog-tools">
            <button type="button" className="btn filter-open" onClick={() => setDrawer(true)}>
              <Icon name="filter" size={17} /> {t('ფილტრი')} {chips.length > 0 && <span className="tab-count">{chips.length}</span>}
            </button>
            <label className="sort">
              <span className="sr-only">{t('სორტირება')}</span>
              <select className="select" value={sort} onChange={(e) => update((p) => p.set('sort', e.target.value))}>
                {SORT_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {sortLabel(o, params)}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </header>
        <h2 className="sr-only">{t('პროდუქტები')}</h2>
        {children}
        {chips.length > 0 && (
          <div className="chips">
            {chips.map((c) => (
              <button key={c.id} type="button" className="chip" onClick={() => update(c.remove)} aria-label={t('ფილტრის მოხსნა: {name}', { name: c.label })}>
                {c.label} <Icon name="x" size={14} />
              </button>
            ))}
            <button type="button" className="link" onClick={reset}>
              {t('ყველა ფილტრის გასუფთავება')}
            </button>
          </div>
        )}

        {!data && list.loading ? (
          <ProductGridSkeleton count={10} />
        ) : !data ? (
          <EmptyState icon="alert" title={t('პროდუქტები ვერ ჩაიტვირთა')}>
            <button type="button" className="btn" onClick={list.reload}>
              <Icon name="refresh" size={17} /> {t('თავიდან ცდა')}
            </button>
          </EmptyState>
        ) : data.products.length === 0 ? (
          <EmptyState
            icon="search"
            title={params.get('search') ? t('„{q}“ - ვერაფერი მოიძებნა', { q: params.get('search') }) : t('პროდუქტები ვერ მოიძებნა')}
            text={chips.length ? t('სცადეთ სხვა საძიებო სიტყვა ან შეამცირეთ ფილტრები.') : emptyText}
          >
            {chips.length > 0 && (
              <button type="button" className="btn btn-primary" onClick={reset}>
                {t('ფილტრების გასუფთავება')}
              </button>
            )}
          </EmptyState>
        ) : (
          <>
            <div className="product-grid">
              {data.products.map((p, i) => (
                <ProductCard key={p._id} product={p} eager={i < 5} />
              ))}
            </div>
            <Pagination page={page} totalPages={data.pages} onChange={(n) => update((p) => (n > 1 ? p.set('page', n) : p.delete('page')), { keepPage: true })} />
          </>
        )}
      </section>

      <Overlay
        open={drawer}
        onClose={() => setDrawer(false)}
        side="left"
        title={t('ფილტრი')}
        footer={
          <div className="drawer-actions">
            <button type="button" className="btn" onClick={reset} disabled={!chips.length}>
              {t('გასუფთავება')}
            </button>
            <button type="button" className="btn btn-primary" onClick={() => setDrawer(false)}>
              {t('ნახვა ({n})', { n: data?.total ?? '…' })}
            </button>
          </div>
        }
      >
        {panel}
      </Overlay>
    </div>
  );
};
export default ProductListing;
