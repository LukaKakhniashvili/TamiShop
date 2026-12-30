const Homepage = require('../models/Homepage');
const { cached } = require('../utils/configCache');
const { loadCategoryTree } = require('./categoryTree');
const { isActiveNow } = require('./schedule');

/*
 * მთავარი გვერდის სექციები. ჩანაწერი არ არსებობს — მოქმედებს ნაგულისხმევი სია, რომელიც ზუსტად იმეორებს გვერდის აქამდე არსებულ წყობას.
 * სექცია შიგთავსის გარეშე საიტზე არ ჩანს.
 */
const section = (key, type, title = '', titleEn = '', extra = {}) => ({ key, type, title, titleEn, text: '', textEn: '', content: '', contentEn: '', image: '', imageMobile: '', imageAlt: '', imageAltEn: '', link: '', limit: 10, campaignType: '', isActive: true, startsAt: null, endsAt: null, ...extra });
const products = (key, kind, title, titleEn, link, extra = {}) => section(key, 'products', title, titleEn, { source: { kind }, link, ...extra });

const defaultSections = async () => {
  const tree = await loadCategoryTree();
  const accessories = tree.childrenOf(null).find((c) => c.isActive && /აქსესუარ|accessor/i.test(`${c.name} ${c.slug}`));
  return [
    section('hero', 'hero'),
    section('categories', 'categories', 'პოპულარული კატეგორიები', 'Popular categories'),
    section('benefits', 'benefits'),
    section('campaigns-flash', 'campaigns', '', '', { campaignType: 'flash' }),
    products('featured', 'featured', 'რჩეული პროდუქტები', 'Featured products', '/products?featured=1'),
    products('deals', 'deals', 'განსაკუთრებული შეთავაზებები', 'Special offers', '/products?deals=1&sort=discount_desc'),
    products('best-sellers', 'best_sellers', 'ბესტსელერები', 'Best sellers', '/products?sort=popular'),
    products('new', 'new', 'ახალი პროდუქტები', 'New products', '/products?new=1&sort=newest'),
    section('campaigns-seasonal', 'campaigns', '', '', { campaignType: 'seasonal' }),
    products('discounted', 'discounted', 'ფასდაკლებული პროდუქტები', 'Discounted products', '/offers'),
    ...(accessories ? [products('accessories', 'category', 'პოპულარული აქსესუარები', 'Popular accessories', `/category/${accessories.slug}?sort=popular`, { source: { kind: 'category', category: accessories._id } })] : []),
    section('recommended', 'recommended', 'რეკომენდებული თქვენთვის', 'Recommended for you'),
    section('recent', 'recent', 'ბოლოს ნანახი', 'Recently viewed', { limit: 12 }),
    section('brands', 'brands', 'პოპულარული ბრენდები', 'Popular brands', { link: '/brands', limit: 12 }),
  ];
};

const loadPublished = cached('homepage', async () => {
  const doc = await Homepage.findOne({ key: 'home' }).lean();
  return doc?.version ? doc.published : defaultSections();
});
/** მხოლოდ გამოქვეყნებული, ჩართული და განრიგით მოქმედი */
const publicSections = async () => {
  const now = new Date();
  const visible = (await loadPublished()).filter((s) => isActiveNow(s, now));
  return visible.length ? visible : (await defaultSections()).filter((s) => ['hero', 'categories'].includes(s.key)); // ცარიელი კონფიგურაციისას გვერდი მაინც გამოსადეგია
};
const publicView = ({ isActive, startsAt, endsAt, source, ...s }) => ({ ...s, ...(source?.kind ? { sourceKind: source.kind } : {}) });

const getDocument = async () => {
  const existing = await Homepage.findOne({ key: 'home' });
  if (existing) return existing;
  const sections = await defaultSections();
  return Homepage.findOneAndUpdate({ key: 'home' }, { $setOnInsert: { draft: sections, published: [], version: 0, revision: 0 } }, { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true });
};

module.exports = { defaultSections, publicSections, publicView, loadPublished, getDocument };
