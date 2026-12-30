import { conditionLabels } from '../../constants';
import { t } from '../../i18n';

export const DEAL_MIN_DISCOUNT = 40;
export const PAGE_SIZE = 20;
export const DEFAULT_SORT = 'recommended';
export const SORT_OPTIONS = [
  { value: 'recommended', label: t('რეკომენდებული') },
  { value: 'popular', label: t('პოპულარობით') },
  { value: 'newest', label: t('უახლესი') },
  { value: 'price_asc', label: t('ფასი: ზრდადობით') },
  { value: 'price_desc', label: t('ფასი: კლებადობით') },
  { value: 'discount_desc', label: t('უდიდესი ფასდაკლება') },
  { value: 'name_asc', label: t('სახელი: ა–ჰ') },
  { value: 'name_desc', label: t('სახელი: ჰ–ა') },
];
export const getSort = (params) => (SORT_OPTIONS.some((o) => o.value === params.get('sort')) ? params.get('sort') : DEFAULT_SORT);
export const getPage = (params) => Math.max(1, Math.floor(Number(params.get('page'))) || 1);

// მძიმით გამოყოფილი მრავალჯერადი არჩევანი (category, brand, condition); attr.* მეორდება: attr.ფერი=შავი&attr.ფერი=თეთრი
export const listParam = (params, key) => (key.startsWith('attr.') ? params.getAll(key) : (params.get(key) || '').split(',').filter(Boolean));

const FLAGS = { stock: 'inStock', discounted: 'discounted', new: 'newOnly', featured: 'featured' };
const VALUES = { search: 'search', category: 'category', brand: 'brand', minPrice: 'minPrice', maxPrice: 'maxPrice', rating: 'minRating', condition: 'condition', campaign: 'campaign' };
const isAttribute = (key) => key.startsWith('attr.');
export const isFilterParam = (key) => key in FLAGS || key in VALUES || key === 'deals' || isAttribute(key);

/** გვერდის URL → product-list / product-facets პარამეტრები. fixed — გვერდის საკუთარი ფილტრი (კატეგორია, ბრენდი) */
export const toApiParams = (params, fixed = {}) => {
  const api = new URLSearchParams();
  Object.entries(fixed).forEach(([k, v]) => v && api.set(k, v));
  Object.entries(VALUES).forEach(([key, name]) => params.get(key) && api.set(name, params.get(key)));
  Object.entries(FLAGS).forEach(([key, name]) => params.get(key) === '1' && api.set(name, 'true'));
  if (params.get('deals')) api.set('minDiscount', DEAL_MIN_DISCOUNT);
  [...params].filter(([k]) => isAttribute(k)).forEach(([k, v]) => api.append(k, v));
  return api;
};

/** არჩეული ფილტრები ჩიპებად: { label, remove: (URLSearchParams) => void } */
export const activeFilters = (params, facets, categories) => {
  const chips = [];
  const single = (key, label) => params.get(key) && chips.push({ id: key, label, remove: (p) => p.delete(key) });
  const multi = (key, label) =>
    listParam(params, key).forEach((value) => chips.push({ id: `${key}=${value}`, label: label(value), remove: (p) => toggleValue(p, key, value) }));

  single('search', `„${params.get('search')}“`);
  multi('category', (v) => categories.find((c) => c.slug === v)?.name || v);
  multi('brand', (v) => facets?.brands.find((b) => b.slug === v)?.name || v);
  if (params.get('minPrice') || params.get('maxPrice')) {
    chips.push({
      id: 'price',
      label: `${params.get('minPrice') || 0} – ${params.get('maxPrice') || '∞'} ₾`,
      remove: (p) => ['minPrice', 'maxPrice'].forEach((k) => p.delete(k)),
    });
  }
  single('stock', t('მარაგშია'));
  single('discounted', t('ფასდაკლებული'));
  single('deals', t('{n}%+ ფასდაკლება', { n: DEAL_MIN_DISCOUNT }));
  single('new', t('ახალი პროდუქტები'));
  single('featured', t('რჩეული'));
  single('campaign', t('კამპანია'));
  single('rating', t('{n}★ და მეტი', { n: params.get('rating') }));
  multi('condition', (v) => conditionLabels[v] || v);
  new Set([...params.keys()].filter(isAttribute)).forEach((key) => {
    const attribute = facets?.attributes.find((a) => `attr.${a.key}` === key);
    const name = (v) => attribute?.values.find((x) => x.value === v)?.label || v; // URL-ში ყოველთვის უცვლელი იდენტიფიკატორია
    multi(key, (v) => (attribute ? `${attribute.label}: ${name(v)}` : v));
  });
  return chips;
};

export const toggleValue = (params, key, value) => {
  const current = listParam(params, key);
  const next = current.includes(value) ? current.filter((v) => v !== value) : [...current, value];
  params.delete(key);
  if (isAttribute(key)) next.forEach((v) => params.append(key, v));
  else if (next.length) params.set(key, next.join(','));
};
