const Page = require('../models/Page');
const { PAGES } = require('../models/StoreSettings');
const { cached } = require('../utils/configCache');
const { cleanHtml } = require('../utils/sanitize');
const { storeConfig } = require('./storeSettings');

/*
 * საჯარო გვერდები. წყარო pages კოლექციაა; სანამ მიგრაცია არ გაშვებულა, მოქმედებს პარამეტრების ძველი ტექსტები (StoreSettings.pages).
 * slug-ები: ძველი მოკლე სახელები (delivery, terms…) უცვლელია, რომ არსებული ბმულები მუშაობდეს.
 */
const TITLES = {
  about: ['ჩვენ შესახებ', 'About us'],
  delivery: ['მიწოდება', 'Delivery'],
  payment: ['გადახდა', 'Payment'],
  returns: ['დაბრუნება და გაცვლა', 'Returns and exchanges'],
  warranty: ['გარანტია', 'Warranty'],
  privacy: ['კონფიდენციალურობის პოლიტიკა', 'Privacy policy'],
  terms: ['წესები და პირობები', 'Terms and conditions'],
};
/** საიტის ან API-ს მისამართები, რომელთა დაკავება არ შეიძლება */
const RESERVED = ['faq', 'contact', 'admin', 'api', 'assets', 'cart', 'checkout', 'login', 'register', 'profile', 'order', 'payment-return', 'search', 'products', 'product', 'category', 'brand', 'brands', 'wishlist', 'compare', 'favorites', 'offers', 'reset-password', 'robots', 'sitemap', 'index', 'forgot-password', 'preview', 'maintenance'];

const loadPages = cached('pages', async () => {
  const stored = await Page.find().sort('order createdAt').lean();
  if (stored.length) return stored.filter((p) => p.status === 'published' && p.published).map((p) => ({ id: p._id, slug: p.slug, version: p.version, order: p.order, inFooter: p.inFooter, inHeader: p.inHeader, checkoutAcknowledgement: p.checkoutAcknowledgement, updatedAt: p.publishedAt, ...p.published }));
  const settings = await storeConfig();
  return PAGES.filter((p) => settings.pages?.[p]).map((p, i) => ({ id: null, slug: p, version: 0, order: i, inFooter: true, inHeader: false, checkoutAcknowledgement: ['terms', 'privacy'].includes(p), title: TITLES[p][0], titleEn: TITLES[p][1], content: settings.pages[p], contentEn: settings.pages[`${p}En`] || '', metaTitle: '', metaTitleEn: '', metaDescription: '', metaDescriptionEn: '' }));
});

/** მენიუ და footer: ტექსტის გარეშე */
const publicPageList = async () => (await loadPages()).map(({ id, content, contentEn, metaTitle, metaTitleEn, metaDescription, metaDescriptionEn, version, ...p }) => p);
const publicPage = async (slug) => {
  const page = (await loadPages()).find((p) => p.slug === slug);
  return page && { ...page, content: cleanHtml(page.content), contentEn: cleanHtml(page.contentEn) };
};
/** შეკვეთაში: რომელ გვერდებს და რომელ ვერსიას დაეთანხმა */
const acknowledgements = async (language) =>
  (await loadPages()).filter((p) => p.checkoutAcknowledgement).map((p) => ({ page: p.id || undefined, slug: p.slug, title: (language === 'en' && p.titleEn) || p.title, version: p.version, language, at: new Date() }));

module.exports = { TITLES, RESERVED, loadPages, publicPageList, publicPage, acknowledgements };
