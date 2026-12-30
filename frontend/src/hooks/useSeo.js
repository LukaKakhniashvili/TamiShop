import { useEffect } from 'react';
import { BRAND } from '../constants';
import { useStore } from '../context/StoreContext';
import { t } from '../i18n';

const DEFAULT_TITLE = document.title;
const DEFAULT_DESCRIPTION = document.querySelector('meta[name="description"]')?.content || '';

const upsert = (selector, create, attribute, value) => {
  let el = document.head.querySelector(selector);
  if (!value) return el?.remove();
  if (!el) el = document.head.appendChild(Object.assign(document.createElement(create.tag), create.props));
  if (create.property) el.setAttribute('property', create.property);
  el.setAttribute(attribute, value);
};

/** გვერდის სათაური, აღწერა, canonical, OG და JSON-LD. საწყის HTML-ს იმავეს ამატებს სერვერი (backend/services/seo.js) */
const useSeo = ({ title, description, path, noindex = false, image, jsonLd }) => {
  const { name = '', description: storeDescription = '' } = useStore().settings.general;
  const brand = name || BRAND.name;
  const ld = jsonLd ? JSON.stringify(jsonLd) : '';
  useEffect(() => {
    const fullTitle = title ? `${title} - ${brand}` : DEFAULT_TITLE.replace(BRAND.name, brand);
    const text = description || storeDescription || DEFAULT_DESCRIPTION;
    const url = path && !noindex ? `${window.location.origin}${path}` : '';
    document.title = fullTitle;
    upsert('meta[name="description"]', { tag: 'meta', props: { name: 'description' } }, 'content', text);
    upsert('meta[name="robots"]', { tag: 'meta', props: { name: 'robots' } }, 'content', noindex ? 'noindex' : '');
    upsert('link[rel="canonical"]', { tag: 'link', props: { rel: 'canonical' } }, 'href', url);
    [['og:title', fullTitle], ['og:description', text], ['og:url', url], ['og:image', image || `${window.location.origin}/og-image.png`]].forEach(([property, value]) =>
      upsert(`meta[property="${property}"]`, { tag: 'meta', props: {}, property }, 'content', value)
    );
    document.head.querySelectorAll('script[type="application/ld+json"]').forEach((s) => s.remove());
    if (ld) {
      const script = document.createElement('script');
      script.type = 'application/ld+json';
      script.textContent = ld;
      document.head.appendChild(script);
    }
  }, [title, description, path, noindex, image, ld, brand, storeDescription]);
};

export const breadcrumbLd = (items) => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: [{ name: t('მთავარი'), to: '/' }, ...items].map((i, n) => ({
    '@type': 'ListItem',
    position: n + 1,
    name: i.name,
    ...(i.to ? { item: `${window.location.origin}${i.to}` } : {}),
  })),
});

export default useSeo;
