const fs = require('fs');
const path = require('path');
const Product = require('../models/Product');
const Brand = require('../models/Brand');
const FaqItem = require('../models/FaqItem');
const { BRAND_NAME } = require('../constants/brand');
const { loadCategoryTree } = require('./categoryTree');
const { publicFilter, CARD_POPULATE } = require('./productService');
const { maintenanceState } = require('./maintenance');
const { loadPages, publicPage } = require('./pages');
const { storeConfig } = require('./storeSettings');
const { stripHtml } = require('../utils/sanitize');
const { isEnabled } = require('./accessGate');
const { isId } = require('../utils/helpers');

/*
 * SEO SPA-სთვის: სერვერი index.html-ში ათავსებს გვერდის title/meta/canonical/OG/JSON-LD-ს და
 * მსუბუქ HTML შიგთავსს საძიებო რობოტებისთვის (React ჩატვირთვისას #root-ს ანაცვლებს).
 * ჩართვა: SERVE_FRONTEND=true — backend ემსახურება frontend/dist-ს.
 */

/** წვდომის კოდის დროს სერვერი მაღაზიის შიგთავსს არც HTML-ში, არც sitemap-ში აჩვენებს */
const isGated = () => isEnabled('customer');

const DIST = path.join(__dirname, '../../frontend/dist');
const siteUrl = () => (process.env.CLIENT_URL || 'http://localhost:5173').replace(/\/$/, '');
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const absolute = (src) => (!src || src.startsWith('data:') ? '' : src.startsWith('/api/') ? `${(process.env.PUBLIC_API_URL || siteUrl()).replace(/\/$/, '')}${src}` : src);
const jsonLd = (data) => `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`;
const link = (href, label) => `<li><a href="${esc(href)}">${esc(label)}</a></li>`;

const breadcrumbLd = (items) => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: items.map((i, n) => ({ '@type': 'ListItem', position: n + 1, name: i.name, item: `${siteUrl()}${i.path}` })),
});
const HOME = { name: 'მთავარი', path: '/' };

const productPage = async (slug) => {
  const tree = await loadCategoryTree();
  const p = await Product.findOne({ $and: [publicFilter(tree), isId(slug) ? { _id: slug } : { slug: slug.toLowerCase() }] }).populate(CARD_POPULATE).lean();
  if (!p) return null;
  const url = `/product/${p.slug}`;
  const images = (p.images?.length ? p.images : [p.image]).map(absolute).filter(Boolean);
  const description = p.shortDescription || stripHtml(p.description).slice(0, 300) || p.name;
  const crumbs = [HOME, ...tree.path(p.category?._id).map((c) => ({ name: c.name, path: `/category/${c.slug}` })), { name: p.name, path: url }];
  return {
    title: `${p.name} - ${BRAND_NAME}`,
    description,
    path: url,
    image: images[0],
    type: 'product',
    ld: [
      breadcrumbLd(crumbs),
      {
        '@context': 'https://schema.org',
        '@type': 'Product',
        name: p.name,
        description,
        ...(images.length ? { image: images } : {}),
        ...(p.sku ? { sku: p.sku } : {}),
        ...(p.brand ? { brand: { '@type': 'Brand', name: p.brand.name } } : {}),
        offers: {
          '@type': 'Offer',
          url: `${siteUrl()}${url}`,
          priceCurrency: 'GEL',
          price: p.price,
          availability: `https://schema.org/${p.inStock ? 'InStock' : 'OutOfStock'}`,
        },
        // მხოლოდ რეალური, დამტკიცებული შეფასებები
        ...(p.reviewCount > 0 ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: p.rating, reviewCount: p.reviewCount } } : {}),
      },
    ],
    body: `<h1>${esc(p.name)}</h1><p>${p.price} ₾</p><p>${esc(description)}</p>`,
  };
};

const listingPage = async ({ title, heading, description, path: url, crumbs, filter, children = [] }) => {
  const tree = await loadCategoryTree();
  const products = await Product.find({ $and: [publicFilter(tree), filter] }).sort('-salesCount -createdAt').limit(40).select('name slug').lean();
  return {
    title,
    description,
    path: url,
    ld: [breadcrumbLd(crumbs)],
    body: `<h1>${esc(heading)}</h1><p>${esc(description)}</p><ul>${children.map((c) => link(`/category/${c.slug}`, c.name)).join('')}</ul><ul>${products.map((p) => link(`/product/${p.slug}`, p.name)).join('')}</ul>`,
  };
};

const categoryPage = async (slug) => {
  const tree = await loadCategoryTree();
  const c = tree.find(slug) || tree.find(slug.toLowerCase());
  if (!c || tree.isHidden(c._id)) return null;
  return listingPage({
    title: `${c.name} - ${BRAND_NAME}`,
    heading: c.name,
    description: c.description || `${c.name} - ფასები და მარაგი ${BRAND_NAME}-ზე.`,
    path: `/category/${c.slug}`,
    crumbs: [HOME, ...tree.path(c._id).map((x) => ({ name: x.name, path: `/category/${x.slug}` }))],
    filter: { category: { $in: tree.descendants(c._id) } },
    children: tree.childrenOf(c._id).filter((x) => x.isActive),
  });
};

const brandPage = async (slug) => {
  const b = await Brand.findOne({ slug: slug.toLowerCase(), isActive: true }).lean();
  return (
    b &&
    listingPage({
      title: `${b.name} - ${BRAND_NAME}`,
      heading: b.name,
      description: b.description || `${b.name}-ის პროდუქტები ${BRAND_NAME}-ზე.`,
      path: `/brand/${b.slug}`,
      crumbs: [HOME, { name: 'ბრენდები', path: '/brands' }, { name: b.name, path: `/brand/${b.slug}` }],
      filter: { brand: b._id },
    })
  );
};

const homePage = async () => {
  const tree = await loadCategoryTree();
  return {
    path: '/',
    ld: [{ '@context': 'https://schema.org', '@type': 'Organization', name: BRAND_NAME, url: siteUrl() }],
    body: `<h1>${BRAND_NAME}</h1><ul>${tree.childrenOf(null).filter((c) => c.isActive).map((c) => link(`/category/${c.slug}`, c.name)).join('')}${link('/products', 'კატალოგი')}</ul>`,
  };
};

const STATIC_TITLES = {
  '/products': 'კატალოგი', '/offers': 'შეთავაზებები', '/brands': 'ბრენდები', '/about': 'ჩვენ შესახებ', '/contact': 'კონტაქტი', '/faq': 'ხშირად დასმული კითხვები',
  '/delivery': 'მიწოდება', '/payment-methods': 'გადახდის მეთოდები', '/warranty': 'გარანტია', '/returns': 'დაბრუნება და გაცვლა', '/privacy': 'კონფიდენციალურობის პოლიტიკა', '/terms': 'წესები და პირობები',
};
// პირადი/ტექნიკური გვერდები — ინდექსაციის გარეშე
const PRIVATE = /^\/(cart|checkout|login|register|profile|payment|wishlist|compare|order|forgot-password|reset-password)(\/|$)/;

const resolvePage = async (pathname) => {
  const [, section, slug, extra] = pathname.split('/').map((s) => decodeURIComponent(s));
  if (pathname === '/') return homePage();
  const cms = pathname.split('/').length === 2 ? await publicPage(pathname === '/payment-methods' ? 'payment' : pathname.slice(1)) : null;
  if (cms) return { title: `${cms.metaTitle || cms.title} - ${BRAND_NAME}`, description: cms.metaDescription || stripHtml(cms.content).slice(0, 300), path: pathname, body: `<h1>${esc(cms.title)}</h1>${cms.content}` };
  if (STATIC_TITLES[pathname]) return { title: `${STATIC_TITLES[pathname]} - ${BRAND_NAME}`, path: pathname };
  if (PRIVATE.test(pathname)) return { noindex: true };
  if (!slug || extra) return null;
  const page = { product: productPage, category: categoryPage, brand: brandPage }[section];
  return page ? page(slug) : null;
};

const render = (template, page) => {
  let html = template;
  if (page.noindex) return html.replace('</head>', '<meta name="robots" content="noindex" /></head>');
  const url = `${siteUrl()}${page.path}`;
  // ფუნქცია ჩანაცვლებაში — რომ ტექსტში "$&" სპეციალურად არ აღიქმებოდეს
  const replace = (re, value) => (html = html.replace(re, () => value));
  if (page.title) {
    replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(page.title)}</title>`);
    replace(/<meta property="og:title"[^>]*>/, `<meta property="og:title" content="${esc(page.title)}" />`);
  }
  if (page.description) {
    replace(/<meta name="description"[^>]*>/, `<meta name="description" content="${esc(page.description)}" />`);
    replace(/<meta property="og:description"[^>]*>/, `<meta property="og:description" content="${esc(page.description)}" />`);
  }
  if (page.type) replace(/<meta property="og:type"[^>]*>/, `<meta property="og:type" content="${page.type}" />`);
  if (page.image) replace(/<meta property="og:image"[^>]*>/, `<meta property="og:image" content="${esc(page.image)}" />`);
  replace('</head>', `<link rel="canonical" href="${esc(url)}" /><meta property="og:url" content="${esc(url)}" />${(page.ld || []).map(jsonLd).join('')}</head>`);
  if (page.body) replace('<div id="root"></div>', `<div id="root"><div class="seo-fallback">${page.body}</div></div>`);
  return html;
};

const frontendHandler = async (req, res, next) => {
  try {
    if (!['GET', 'HEAD'].includes(req.method)) return next();
    const template = await fs.promises.readFile(path.join(DIST, 'index.html'), 'utf8');
    if (isGated()) return res.set({ 'Cache-Control': 'no-cache', 'X-Robots-Tag': 'noindex' }).type('html').send(render(template, { noindex: true }));
    if ((await maintenanceState()).active) return res.status(503).set({ 'Cache-Control': 'no-store', 'Retry-After': '3600' }).type('html').send(render(template, { noindex: true }));
    let page = null;
    try {
      page = await resolvePage(req.path.length > 1 ? req.path.replace(/\/+$/, '') : '/');
    } catch (err) {
      if (!(err instanceof URIError)) throw err;
    }
    // უცნობი მისამართი: React აჩვენებს 404 გვერდს, რობოტი იღებს სწორ სტატუსს
    res.status(page ? 200 : 404).set('Cache-Control', 'no-cache').type('html').send(render(template, page || { noindex: true }));
  } catch (err) {
    next(err);
  }
};

const robots = (req, res) =>
  res.type('text/plain').send(
    isGated() ? 'User-agent: *\nDisallow: /\n' : ['User-agent: *', ...['/cart', '/checkout', '/profile', '/order/', '/payment/', '/wishlist', '/compare', '/reset-password'].map((p) => `Disallow: ${p}`), '', `Sitemap: ${siteUrl()}/sitemap.xml`, ''].join('\n')
  );

const sitemap = async (req, res, next) => {
  if (isGated()) return res.sendStatus(404);
  try {
    const [tree, brands, pages, faq] = await Promise.all([loadCategoryTree(), Brand.find({ isActive: true }).select('slug updatedAt').lean(), loadPages(), FaqItem.exists({ isActive: true }).then(async (found) => Boolean(found) || (await storeConfig()).faq.length > 0)]);
    const products = await Product.find(publicFilter(tree)).select('slug updatedAt').sort('-updatedAt').limit(49000).lean();
    const filled = pages.map((p) => (p.slug === 'payment' ? '/payment-methods' : `/${p.slug}`));
    const urls = [
      ...[...new Set(['/', '/products', '/offers', '/brands', '/contact', '/delivery', '/payment-methods', ...filled, ...(faq ? ['/faq'] : [])])].map((loc) => ({ loc })),
      ...tree.all.filter((c) => !tree.isHidden(c._id)).map((c) => ({ loc: `/category/${c.slug}`, at: c.updatedAt })),
      ...brands.map((b) => ({ loc: `/brand/${b.slug}`, at: b.updatedAt })),
      ...products.map((p) => ({ loc: `/product/${p.slug}`, at: p.updatedAt })),
    ];
    const xml = urls.map((u) => `<url><loc>${esc(encodeURI(siteUrl() + u.loc))}</loc>${u.at ? `<lastmod>${new Date(u.at).toISOString()}</lastmod>` : ''}</url>`).join('');
    res.set('Cache-Control', 'public, max-age=3600').type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${xml}</urlset>`);
  } catch (err) {
    next(err);
  }
};

module.exports = { DIST, frontendHandler, robots, sitemap, render, resolvePage };
