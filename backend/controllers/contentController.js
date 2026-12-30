/* შიგთავსი: გვერდები, კითხვები, მთავარი გვერდი */
const crypto = require('crypto');
const asyncHandler = require('express-async-handler');
const Page = require('../models/Page');
const { PageRevision, CONTENT_FIELDS } = Page;
const FaqItem = require('../models/FaqItem');
const Homepage = require('../models/Homepage');
const { SECTION_TYPES, PRODUCT_SOURCES } = Homepage;
const Banner = require('../models/Banner');
const Brand = require('../models/Brand');
const Category = require('../models/Category');
const { assertPermission, staffName } = require('../middleware/auth');
const { loadCategoryTree } = require('../services/categoryTree');
const homepage = require('../services/homepage');
const pages = require('../services/pages');
const { getBestSellers } = require('../services/recommendationService');
const { activeNow } = require('../services/schedule');
const { storeConfig } = require('../services/storeSettings');
const { auditDiff } = require('../utils/auditDiff');
const { cached } = require('../utils/configCache');
const { crud } = require('../utils/crud');
const { httpError, isId, text } = require('../utils/helpers');
const { cleanHtml, safeImage, safeUrl } = require('../utils/sanitize');
const { inTransaction } = require('../utils/transaction');
const { buildConditions, combine, queryProducts, productsByIds, SORTS } = require('./productController');

const conflict = () => httpError(409, 'ჩანაწერი ამასობაში შეიცვალა. განაახლეთ და სცადეთ თავიდან.', { code: 'EDIT_CONFLICT' });
const by = (req) => ({ staff: req.staff._id, name: staffName(req.staff) });

// ---------------------------------------------------------------- გვერდები
// @route GET /api/page-list, /api/store-page/:page
const listPublicPages = asyncHandler(async (req, res) => res.json(await pages.publicPageList()));

const loadPage = async (id) => {
  const page = isId(id) ? await Page.findById(id) : null;
  if (!page) throw httpError(404, 'გვერდი ვერ მოიძებნა');
  return page;
};
const adminPage = (page) => ({ ...(page.toObject ? page.toObject() : page), reserved: Object.hasOwn(pages.TITLES, page.slug) });
const listPages = asyncHandler(async (req, res) => res.json((await Page.find().select('-draft.content -draft.contentEn -published').sort('order createdAt').lean()).map(adminPage)));
const getPage = asyncHandler(async (req, res) => {
  const page = await loadPage(req.params.id);
  const revisions = await PageRevision.find({ page: page._id }).select('version at publishedBy').sort('-version').limit(100).lean();
  res.json({ ...adminPage(page), revisions });
});
const readContent = (body) => Object.fromEntries(CONTENT_FIELDS.filter((f) => body[f] !== undefined).map((f) => [f, f.startsWith('content') ? cleanHtml(String(body[f]).slice(0, 200000)) : text(body[f], f.startsWith('metaDescription') ? 300 : 150)]));
const readSlug = (value) => {
  const slug = text(value, 80).toLowerCase();
  if (pages.RESERVED.includes(slug)) throw httpError(400, 'ეს მისამართი საიტს სჭირდება - აირჩიეთ სხვა', { code: 'SLUG_RESERVED', fields: { slug: 'ეს მისამართი დაკავებულია' } });
  return slug;
};
const readOptions = (body) => ({
  ...(body.order !== undefined ? { order: Number(body.order) || 0 } : {}),
  ...Object.fromEntries(['inFooter', 'inHeader', 'checkoutAcknowledgement'].filter((k) => body[k] !== undefined).map((k) => [k, body[k] === true])),
});
const createPage = asyncHandler(async (req, res) => {
  const draft = readContent(req.body);
  if (!draft.title) throw httpError(400, 'სათაური სავალდებულოა', { fields: { title: 'სათაური სავალდებულოა' } });
  const page = await Page.create({ slug: readSlug(req.body.slug), draft, ...readOptions(req.body), createdBy: by(req), updatedBy: by(req) });
  res.locals.audit = { target: String(page._id), details: page.slug };
  res.status(201).json(adminPage(page));
});
/** რედაქტირება მხოლოდ მონახაზს ცვლის. updatedAt — რას ხედავდა რედაქტორი */
const updatePage = asyncHandler(async (req, res) => {
  const page = await loadPage(req.params.id);
  if (req.body.updatedAt && new Date(req.body.updatedAt).getTime() !== page.updatedAt.getTime()) throw conflict();
  const before = { ...page.toObject().draft, slug: page.slug, ...readOptions(page) };
  if (req.body.slug !== undefined && text(req.body.slug).toLowerCase() !== page.slug) {
    if (page.version || Object.hasOwn(pages.TITLES, page.slug)) throw httpError(409, 'გამოქვეყნებული გვერდის მისამართი არ იცვლება - ბმულები გაფუჭდებოდა', { code: 'SLUG_LOCKED' });
    page.slug = readSlug(req.body.slug);
  }
  page.draft = { ...page.toObject().draft, ...readContent(req.body) };
  if (!page.draft.title) throw httpError(400, 'სათაური სავალდებულოა', { fields: { title: 'სათაური სავალდებულოა' } });
  const options = readOptions(req.body);
  // თანხმობის ნიშანი შეკვეთის გაფორმებაზე მოქმედებს
  if (options.checkoutAcknowledgement !== undefined && options.checkoutAcknowledgement !== page.checkoutAcknowledgement) assertPermission(req, 'pages.publish');
  page.set(options);
  page.hasChanges = !page.published || JSON.stringify(page.toObject().draft) !== JSON.stringify(page.toObject().published);
  page.updatedBy = by(req);
  await page.save();
  res.locals.audit = { details: page.slug, ...auditDiff(before, { ...page.toObject().draft, slug: page.slug, ...readOptions(page) }, [...CONTENT_FIELDS, 'slug', 'order', 'inFooter', 'inHeader', 'checkoutAcknowledgement']) };
  res.json(adminPage(page));
});
/** გამოქვეყნება: ახალი, შემდეგ უცვლელი ვერსია */
const publishPage = asyncHandler(async (req, res) => {
  const result = await inTransaction(async (session) => {
    const page = isId(req.params.id) ? await Page.findById(req.params.id).session(session) : null;
    if (!page) throw httpError(404, 'გვერდი ვერ მოიძებნა');
    if (req.body.updatedAt && new Date(req.body.updatedAt).getTime() !== page.updatedAt.getTime()) throw conflict();
    const { draft } = page.toObject();
    if (!draft.title || !draft.content.replace(/<[^>]*>|&nbsp;/g, '').trim()) throw httpError(400, 'გამოსაქვეყნებლად საჭიროა ქართული სათაური და ტექსტი', { code: 'PAGE_EMPTY' });
    const changed = page.hasChanges || !page.version;
    if (changed) {
      page.version += 1;
      page.published = draft;
      await PageRevision.create([{ page: page._id, version: page.version, slug: page.slug, content: draft, publishedBy: by(req) }], { session });
    }
    Object.assign(page, { status: 'published', hasChanges: false, publishedAt: new Date(), updatedBy: by(req) });
    await page.save({ session });
    return page;
  });
  res.locals.audit = { details: `${result.slug}, ვერსია ${result.version}` };
  res.json(adminPage(result));
});
/** draft — საიტიდან მოხსნა, archived — არქივი. გვერდი, რომელსაც მყიდველი შეკვეთისას ეთანხმება, ჯერ ამ ნიშანს უნდა მოეხსნას */
const setPageStatus = (status, label) => asyncHandler(async (req, res) => {
  const page = await loadPage(req.params.id);
  if (page.checkoutAcknowledgement && page.status === 'published') throw httpError(409, 'გვერდს მყიდველები შეკვეთისას ეთანხმებიან - ჯერ მოხსენით ეს ნიშანი', { code: 'PAGE_IN_USE' });
  page.status = status;
  page.updatedBy = by(req);
  await page.save();
  res.locals.audit = { details: `${page.slug}: ${label}` };
  res.json(adminPage(page));
});
const getRevision = asyncHandler(async (req, res) => {
  const revision = isId(req.params.id) ? await PageRevision.findOne({ page: req.params.id, version: Number(req.query.version) || 0 }).lean() : null;
  if (!revision) throw httpError(404, 'ვერსია ვერ მოიძებნა');
  res.json(revision);
});
/** ძველი ვერსია მონახაზში ბრუნდება; საიტი გამოქვეყნებამდე უცვლელია  body: { version } */
const restoreRevision = asyncHandler(async (req, res) => {
  const page = await loadPage(req.params.id);
  const revision = await PageRevision.findOne({ page: page._id, version: Number(req.body.version) || 0 }).lean();
  if (!revision) throw httpError(404, 'ვერსია ვერ მოიძებნა');
  page.draft = revision.content;
  page.hasChanges = revision.version !== page.version;
  page.updatedBy = by(req);
  await page.save();
  res.locals.audit = { details: `${page.slug}: მონახაზში აღდგა ვერსია ${revision.version}` };
  res.json(adminPage(page));
});

// ---------------------------------------------------------------- კითხვები
const faqAdmin = crud(FaqItem, {
  module: 'faq', entity: 'faq', translated: ['question', 'answer', 'category'], fields: ['question', 'answer', 'category', 'order', 'isActive'],
  clean: { isActive: (v) => v === true || v === 'true', order: (v) => Number(v) || 0 }, sort: 'order createdAt', searchField: 'question',
});
const loadFaq = cached('faq', async () => ((await FaqItem.exists({})) ? FaqItem.find({ isActive: true }).sort('order createdAt').select('question questionEn answer answerEn category categoryEn').lean() : (await storeConfig()).faq));

// @route GET /api/store-page/:page
const getPublicPage = asyncHandler(async (req, res) => {
  const { page: slug } = req.params;
  if (slug === 'faq') return res.json({ page: slug, faq: await loadFaq() });
  const page = await pages.publicPage(slug);
  // ცნობილი, ჯერ შეუვსებელი გვერდი ცარიელია და არა 404: ბმული უკვე არსებობს
  if (!page) {
    if (Object.hasOwn(pages.TITLES, slug)) return res.json({ page: slug, title: pages.TITLES[slug][0], titleEn: pages.TITLES[slug][1], content: '', contentEn: '' });
    throw httpError(404, 'გვერდი ვერ მოიძებნა');
  }
  const { id, version, ...rest } = page;
  res.json({ page: slug, ...rest });
});

// ---------------------------------------------------------------- მთავარი გვერდი
const DEAL_MIN_DISCOUNT = '40'; // იგივე ზღვარი, რაც მაღაზიის „განსაკუთრებულ შეთავაზებებში"
const SOURCE_QUERY = {
  featured: [{ featured: 'true' }, 'recommended'], deals: [{ minDiscount: DEAL_MIN_DISCOUNT }, 'discount_desc'], discounted: [{ discounted: 'true' }, 'popular'], new: [{ newOnly: 'true' }, 'newest'],
};
/** ხილვადობის, ფასისა და მარაგის წესები იგივეა, რაც კატალოგში */
const sectionProducts = async (s) => {
  const { kind, products = [], category, brand } = s.source || {};
  if (kind === 'manual') return (await productsByIds(products)).slice(0, s.limit);
  if (kind === 'best_sellers') return getBestSellers(s.limit);
  const [query, sort] = SOURCE_QUERY[kind] || (kind === 'category' && category ? [{ category: String(category) }, 'popular'] : kind === 'brand' && brand ? [{ brand: String(brand) }, 'popular'] : []);
  if (!query) return [];
  const tree = await loadCategoryTree();
  return queryProducts(combine(await buildConditions(query, { tree, staff: false })), { sort: SORTS[sort], limit: s.limit });
};
// @route GET /api/homepage
const getHomepage = asyncHandler(async (req, res) => res.json({ sections: (await homepage.publicSections()).map(homepage.publicView) }));
// @route GET /api/homepage-products/:key
const getHomepageProducts = asyncHandler(async (req, res) => {
  const s = (await homepage.publicSections()).find((x) => x.key === req.params.key && x.type === 'products');
  if (!s) throw httpError(404, 'სექცია ვერ მოიძებნა');
  res.json(await sectionProducts(s));
});

const homepageView = (doc) => ({ sections: doc.draft, version: doc.version, revision: doc.revision, publishedAt: doc.publishedAt, publishedBy: doc.publishedBy, updatedAt: doc.updatedAt, updatedBy: doc.updatedBy, hasChanges: !doc.version || JSON.stringify(doc.draft) !== JSON.stringify(doc.published), history: (doc.history || []).map(({ version, at, name }) => ({ version, at, name })).reverse(), types: SECTION_TYPES, sources: PRODUCT_SOURCES });
const getHomepageAdmin = asyncHandler(async (req, res) => res.json(homepageView((await homepage.getDocument()).toObject())));

const readSections = async (input) => {
  if (!Array.isArray(input) || input.length > 30) throw httpError(400, 'მაქსიმუმ 30 სექცია');
  const keys = new Set();
  const result = input.map((raw) => {
    const definition = Object.hasOwn(SECTION_TYPES, String(raw?.type)) ? SECTION_TYPES[raw.type] : null;
    if (!definition) throw httpError(400, 'უცნობი სექციის ტიპი', { code: 'SECTION_TYPE' });
    const key = /^[a-z0-9-]{2,40}$/.test(String(raw.key)) ? raw.key : `${raw.type.replace(/_/g, '-')}-${crypto.randomBytes(3).toString('hex')}`;
    const fail = (message) => { throw httpError(400, `${raw.title || definition.ka}: ${message}`, { code: 'SECTION_INVALID', key }); };
    if (keys.has(key)) fail('იდენტიფიკატორი მეორდება');
    keys.add(key);
    const link = text(raw.link, 500);
    if (link && !safeUrl(link)) fail('ბმული უნდა იწყებოდეს / ან https://-ით');
    const limit = Number(raw.limit ?? 10);
    if (!Number.isInteger(limit) || limit < 1 || limit > 20) fail('რაოდენობა: 1-20');
    const dates = Object.fromEntries(['startsAt', 'endsAt'].map((f) => {
      const date = raw[f] ? new Date(raw[f]) : null;
      if (date && Number.isNaN(date.getTime())) fail('თარიღი არასწორია');
      return [f, date];
    }));
    if (dates.startsAt && dates.endsAt && dates.startsAt >= dates.endsAt) fail('დასრულების თარიღი უნდა იყოს დაწყების შემდეგ');
    const s = {
      key, type: raw.type, ...Object.fromEntries([['title', 120], ['titleEn', 120], ['text', 300], ['textEn', 300], ['imageAlt', 300], ['imageAltEn', 300]].map(([f, max]) => [f, text(raw[f], max)])),
      content: definition.content ? cleanHtml(raw.content || '') : '', contentEn: definition.content ? cleanHtml(raw.contentEn || '') : '', image: safeImage(raw.image), imageMobile: safeImage(raw.imageMobile), link, limit,
      campaignType: ['flash', 'seasonal'].includes(raw.campaignType) ? raw.campaignType : '', isActive: raw.isActive !== false, ...dates,
    };
    if (definition.source) {
      const kind = String(raw.source?.kind);
      if (!Object.hasOwn(PRODUCT_SOURCES, kind)) fail('აირჩიეთ პროდუქტების წყარო');
      const idOf = (v) => String(v?._id || v || '');
      s.source = { kind };
      if (kind === 'manual') s.source.products = [...new Set((raw.source.products || []).map(idOf).filter(isId))].slice(0, 20);
      if (['category', 'brand'].includes(kind)) {
        if (!isId(idOf(raw.source[kind]))) fail(kind === 'category' ? 'აირჩიეთ კატეგორია' : 'აირჩიეთ ბრენდი');
        s.source[kind] = idOf(raw.source[kind]);
      }
      if (kind === 'manual' && !s.source.products.length) fail('აირჩიეთ პროდუქტები');
    }
    if (definition.image && !s.image) fail('აირჩიეთ სურათი');
    if (definition.content && !s.content) fail('შეავსეთ ტექსტი');
    return s;
  });
  for (const type of Object.keys(SECTION_TYPES)) if (SECTION_TYPES[type].single && result.filter((s) => s.type === type).length > 1) throw httpError(400, `${SECTION_TYPES[type].ka}: მხოლოდ ერთი სექცია შეიძლება`, { code: 'SECTION_DUPLICATE' });
  const refs = [['category', Category, 'კატეგორია'], ['brand', Brand, 'ბრენდი']];
  for (const [field, Model, label] of refs) {
    const ids = [...new Set(result.map((s) => s.source?.[field]).filter(Boolean))];
    if (ids.length && (await Model.countDocuments({ _id: { $in: ids } })) !== ids.length) throw httpError(400, `${label} ვერ მოიძებნა`, { code: 'SECTION_REFERENCE' });
  }
  return result;
};
// @route PUT /api/homepage-update  body: { sections, revision } — მონახაზი
const updateHomepage = asyncHandler(async (req, res) => {
  const current = await homepage.getDocument();
  const draft = await readSections(req.body.sections);
  const updated = Number(req.body.revision) === current.revision && (await Homepage.findOneAndUpdate({ key: 'home', revision: current.revision }, { $set: { draft, updatedBy: staffName(req.staff) }, $inc: { revision: 1 } }, { returnDocument: 'after', runValidators: true }).lean());
  if (!updated) throw conflict();
  res.locals.audit = { details: `მონახაზი: ${draft.length} სექცია` };
  res.json(homepageView(updated));
});
// @route POST /api/homepage-publish  body: { revision }
const publishHomepage = asyncHandler(async (req, res) => {
  const current = (await homepage.getDocument()).toObject();
  if (Number(req.body.revision) !== current.revision) throw conflict();
  if (!current.draft.some((s) => s.isActive)) throw httpError(400, 'მინიმუმ ერთი სექცია უნდა იყოს ჩართული', { code: 'HOMEPAGE_EMPTY' });
  const entry = { version: current.version, sections: current.published, at: current.publishedAt || new Date(), name: current.publishedBy || '' };
  const updated = await Homepage.findOneAndUpdate({ key: 'home', revision: current.revision }, { $set: { published: current.draft, version: current.version + 1, publishedAt: new Date(), publishedBy: staffName(req.staff) }, $inc: { revision: 1 }, ...(current.version ? { $push: { history: { $each: [entry], $slice: -10 } } } : {}) }, { returnDocument: 'after' }).lean();
  if (!updated) throw conflict();
  res.locals.audit = { details: `ვერსია ${updated.version}, სექციები: ${updated.published.map((s) => s.key).join(', ')}` };
  res.json(homepageView(updated));
});
// @route POST /api/homepage-restore  body: { version | 'default', revision } — მონახაზში
const restoreHomepage = asyncHandler(async (req, res) => {
  const current = (await homepage.getDocument()).toObject();
  const { version } = req.body;
  const draft = version === 'default' ? await homepage.defaultSections() : version === current.version && current.version ? current.published : current.history.find((h) => h.version === version)?.sections;
  if (!draft) throw httpError(404, 'ვერსია ვერ მოიძებნა');
  const updated = Number(req.body.revision) === current.revision && (await Homepage.findOneAndUpdate({ key: 'home', revision: current.revision }, { $set: { draft, updatedBy: staffName(req.staff) }, $inc: { revision: 1 } }, { returnDocument: 'after' }).lean());
  if (!updated) throw conflict();
  res.locals.audit = { details: `მონახაზში აღდგა: ${version === 'default' ? 'საწყისი წყობა' : `ვერსია ${version}`}` };
  res.json(homepageView(updated));
});
// @route GET /api/homepage-preview — მონახაზი რეალური მონაცემებით; საიტზე არაფერი იცვლება
const previewHomepage = asyncHandler(async (req, res) => {
  const { draft } = (await homepage.getDocument()).toObject();
  const brief = (list) => list.map((p) => ({ _id: p._id, name: p.name, nameEn: p.nameEn, image: p.image, price: p.price, oldPrice: p.oldPrice }));
  res.json(await Promise.all(draft.map(async (s) => ({
    ...s,
    ...(s.type === 'products' ? { products: brief(await sectionProducts(s)) } : {}),
    ...(s.type === 'hero' ? { banners: await Banner.find(activeNow()).sort('order -createdAt').select('title titleEn imageDesktop').limit(10).lean() } : {}),
  }))));
});

module.exports = {
  listPublicPages, getPublicPage, listPages, getPage, createPage, updatePage, publishPage, unpublishPage: setPageStatus('draft', 'მოიხსნა საიტიდან'), archivePage: setPageStatus('archived', 'არქივში'), getRevision, restoreRevision, faqAdmin, loadFaq,
  getHomepage, getHomepageProducts, getHomepageAdmin, updateHomepage, publishHomepage, restoreHomepage, previewHomepage,
};
