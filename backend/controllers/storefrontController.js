/* ბრენდები, ბანერები, კამპანიები, პრომოკოდები, კომპლექტები, მაღაზიის ინფორმაცია */
const asyncHandler = require('express-async-handler');
const Brand = require('../models/Brand');
const Banner = require('../models/Banner');
const Promotion = require('../models/Promotion');
const PromoCode = require('../models/PromoCode');
const Bundle = require('../models/Bundle');
const Product = require('../models/Product');
const { crud } = require('../utils/crud');
const { cleanHtml, safeImage, safeUrl } = require('../utils/sanitize');
const { httpError, isId, text } = require('../utils/helpers');
const { activeNow } = require('../services/schedule');
const { loadCategoryTree } = require('../services/categoryTree');
const { publicFilter, reindexProducts } = require('../services/productService');
const Page = require('../models/Page');
const FaqItem = require('../models/FaqItem');
const DeliveryMethod = require('../models/DeliveryMethod');
const delivery = require('../services/delivery');
const { isFeatureEnabled } = require('../services/features');
const { maintenanceState } = require('../services/maintenance');
const { publicPageList } = require('../services/pages');
const { checkoutMethods } = require('../services/paymentMethods');
const { getStoreSettings, storeConfig } = require('../services/storeSettings');
const { loadFaq } = require('./contentController');
const { auditDiff } = require('../utils/auditDiff');
const { productsByIds } = require('./productController');
const { RULE_FIELDS, RULE_CLEAN, validateRule } = require('./marketingController');

const bool = (v) => v === true || v === 'true';
const ids = (v) => [...new Set((Array.isArray(v) ? v : []).map((x) => String(x?._id || x)).filter(isId))];
const PRODUCT_REF = { path: 'products', select: 'name slug image price' };

const brandAdmin = crud(Brand, {
  module: 'brands',
  entity: 'brand',
  translated: ['name', 'description'],
  fields: ['name', 'logo', 'description', 'order', 'isFeatured', 'isActive'],
  clean: { logo: safeImage, description: (v) => text(v, 2000), isFeatured: bool, isActive: bool },
  slugFrom: 'name',
  sort: 'order name',
  searchField: 'name',
  beforeDelete: async (brand) => {
    const count = await Product.countDocuments({ brand: brand._id });
    if (count) throw httpError(409, `ბრენდს აქვს ${count} პროდუქტი - წაშლის ნაცვლად გამორთეთ`);
  },
  afterChange: async (brand, previous) => {
    if (previous && (previous.name !== brand.name || (previous.nameEn || '') !== brand.nameEn)) await reindexProducts({ brand: brand._id });
  },
});

const bannerAdmin = crud(Banner, {
  module: 'banners',
  entity: 'banner',
  translated: ['title', 'subtitle', 'ctaText'],
  fields: ['title', 'subtitle', 'imageDesktop', 'imageMobile', 'ctaText', 'targetUrl', 'order', 'showCountdown', 'isActive', 'startsAt', 'endsAt'],
  clean: { imageDesktop: safeImage, imageMobile: safeImage, targetUrl: safeUrl, showCountdown: bool, isActive: bool },
  sort: 'order -createdAt',
});

const promotionAdmin = crud(Promotion, {
  module: 'campaigns',
  entity: 'campaign',
  translated: ['title', 'description'],
  fields: ['title', 'type', 'description', 'image', 'products', 'order', 'isActive', 'startsAt', 'endsAt'],
  clean: { image: safeImage, products: ids, isActive: bool },
  slugFrom: 'title',
  sort: 'order -createdAt',
  populate: PRODUCT_REF,
});

const promoCodeAdmin = crud(PromoCode, {
  module: 'promo-codes',
  fields: ['code', 'description', 'type', 'value', 'minOrderTotal', 'maxDiscount', 'usageLimit', 'usageLimitPerCustomer', 'isActive', 'startsAt', 'endsAt', ...RULE_FIELDS],
  clean: { ...RULE_CLEAN, isActive: bool, minOrderTotal: (v) => Number(v) || 0 },
  validate: async (doc) => {
    await doc.validate();
    await validateRule(doc);
  },
  populate: PRODUCT_REF,
  filter: { kind: { $ne: 'offer' } }, // შეთავაზებებს ცალკე გვერდი და უფლება აქვს
  searchField: 'code',
});

const bundleAdmin = crud(Bundle, {
  module: 'bundles',
  entity: 'bundle',
  translated: ['title'],
  fields: ['title', 'products', 'discountPercent', 'isActive', 'startsAt', 'endsAt'],
  clean: { products: ids, isActive: bool },
  populate: PRODUCT_REF,
});

// @route   GET /api/brand-list — აქტიური ბრენდები, რომლებსაც აქვთ პროდუქტი
const getBrands = asyncHandler(async (req, res) => {
  const [brands, counts] = await Promise.all([
    Brand.find({ isActive: true }).sort('order name').lean(),
    Product.aggregate([{ $match: publicFilter(await loadCategoryTree()) }, { $group: { _id: '$brand', count: { $sum: 1 } } }]),
  ]);
  const byId = new Map(counts.map((c) => [String(c._id), c.count]));
  res.json(brands.map((b) => ({ ...b, productCount: byId.get(String(b._id)) || 0 })).filter((b) => b.productCount > 0));
});

// @route   GET /api/brand-details/:slug
const getBrand = asyncHandler(async (req, res) => {
  const brand = await Brand.findOne({ slug: String(req.params.slug).toLowerCase(), isActive: true }).lean();
  if (!brand) throw httpError(404, 'ბრენდი ვერ მოიძებნა');
  res.json(brand);
});

// @route   GET /api/banner-list — მხოლოდ ამჟამად მოქმედი (განრიგის მიხედვით)
const getBanners = asyncHandler(async (req, res) => {
  res.json(await Banner.find(activeNow()).sort('order -createdAt').select('-isActive -createdAt -updatedAt -__v').limit(10).lean());
});

// @route   GET /api/campaign-list — მოქმედი კამპანიები პროდუქტებით
const getCampaigns = asyncHandler(async (req, res) => {
  if (!(await isFeatureEnabled('promotions'))) return res.json([]);
  const campaigns = await Promotion.find(activeNow()).sort('order -createdAt').limit(6).lean();
  const withProducts = await Promise.all(campaigns.map(async (c) => ({ ...c, products: await productsByIds(c.products.slice(0, 12)) })));
  res.json(withProducts.filter((c) => c.products.length));
});

// @route   GET /api/store-settings — ერთი მოთხოვნით ყველაფერი, რაც header/footer-ს სჭირდება. ტექსტების შიგთავსი ცალკეა.
// ველები აშკარადაა ჩამოთვლილი: შიდა პარამეტრი (ვადები, გამონაკლისები) საიტზე შემთხვევით ვერ გავა
const getSettings = asyncHandler(async (req, res) => {
  const [settings, config, payment, pages, faq, maintenance] = await Promise.all([storeConfig(), delivery.loadConfig(), checkoutMethods(), publicPageList(), loadFaq(), maintenanceState()]);
  const { contact, social, topBarText, topBarTextEn, general, features, commerce, marketing, updatedAt } = settings;
  const enabled = payment.paymentMethods.filter((m) => m.enabled);
  res.json({
    contact, social, topBarText, topBarTextEn, general, features, updatedAt, maintenance,
    alerts: { backInStock: marketing.backInStock, priceDrop: marketing.priceDrop }, // რა შეხსენება შეიძლება მოითხოვოს კლიენტმა
    commerce: { minOrderAmount: commerce.minOrderAmount, maxItemQuantity: commerce.maxItemQuantity, guestCart: commerce.guestCart },
    deliveryMethods: delivery.resolveOptions(config, { destination: null, pickupEnabled: features.pickup }).map(({ id, type, label, labelEn, coverage, coverageEn, baseCost, freeFrom, minDays, maxDays, estimate, estimateEn }) => ({ id, type, label, labelEn, coverage, coverageEn, cost: baseCost, freeFrom, minDays, maxDays, estimate, estimateEn })),
    pickupLocations: features.pickup ? config.pickups.map((p) => delivery.pickupView(config, p)) : [],
    pages,
    availablePages: pages.map((p) => p.slug),
    hasFaq: faq.length > 0,
    // მხოლოდ რეალურად მოქმედი გადახდის საშუალებები (footer, გადახდის გვერდი)
    paymentMethods: enabled.map(({ id, label, labelEn, description, descriptionEn }) => ({ id, label, labelEn, description, descriptionEn })),
    banks: enabled.some((m) => m.id === 'card') ? payment.banks.filter((b) => b.mode === 'live') : [],
  });
});

// @route   GET /api/store-settings-full  (admin/manager)
const getSettingsFull = asyncHandler(async (req, res) => res.json(await getStoreSettings()));

// @route   PUT /api/store-settings-update  (admin)
const updateSettings = asyncHandler(async (req, res) => {
  const settings = await getStoreSettings();
  const { contact, social, topBarText, topBarTextEn, pages, faq, deliveryMethods, revision } = req.body;
  if (revision !== undefined && Number(revision) !== settings.revision) throw httpError(409, 'პარამეტრები ამასობაში სხვამ შეცვალა. განაახლეთ გვერდი და სცადეთ თავიდან.', { code: 'EDIT_CONFLICT', revision: settings.revision });
  // ახალ მოდულებზე გადასული მონაცემი აქედან აღარ იცვლება — ცვლილება საიტზე არ აისახებოდა
  for (const [value, Model, label] of [[pages, Page, 'გვერდები'], [faq, FaqItem, 'კითხვები'], [deliveryMethods, DeliveryMethod, 'მიწოდება']]) {
    if (value !== undefined && (await Model.exists({}))) throw httpError(409, `${label} ახლა ცალკე განყოფილებაში იმართება`, { code: 'MOVED_TO_MODULE' });
  }
  const before = settings.toObject();
  const assign = (target, source, convert) =>
    Object.keys(settings.toObject()[target]).forEach((k) => {
      if (source?.[k] !== undefined) settings[target][k] = convert(source[k]);
    });
  assign('contact', contact, (v) => text(v, 500));
  if (contact?.mapUrl !== undefined) settings.contact.mapUrl = safeUrl(contact.mapUrl);
  assign('social', social, (v) => (/^https?:\/\//i.test(String(v)) ? text(v, 500) : ''));
  assign('pages', pages, cleanHtml);
  if (topBarText !== undefined) settings.topBarText = text(topBarText, 200);
  if (topBarTextEn !== undefined) settings.topBarTextEn = text(topBarTextEn, 200);
  if (Array.isArray(faq)) {
    settings.faq = faq.map((f) => ({ question: text(f?.question, 300), questionEn: text(f?.questionEn, 300), answer: text(f?.answer, 3000), answerEn: text(f?.answerEn, 3000) })).filter((f) => f.question && f.answer);
  }
  if (Array.isArray(deliveryMethods)) {
    if (!deliveryMethods.some((m) => m.isActive !== false)) throw httpError(400, 'მინიმუმ ერთი მიწოდების მეთოდი უნდა იყოს აქტიური');
    if (new Set(deliveryMethods.map((m) => m.id)).size !== deliveryMethods.length) throw httpError(400, 'მიწოდების მეთოდის კოდი მეორდება');
    settings.deliveryMethods = deliveryMethods.map((m) => ({
      id: text(m.id, 30),
      label: text(m.label, 100),
      labelEn: text(m.labelEn, 100),
      cost: Number(m.cost) || 0,
      freeFrom: m.freeFrom === '' || m.freeFrom === null || m.freeFrom === undefined ? null : Number(m.freeFrom),
      minDays: Number(m.minDays) || 0,
      maxDays: Number(m.maxDays) || 0,
      estimate: text(m.estimate, 100),
      estimateEn: text(m.estimateEn, 100),
      coverage: text(m.coverage, 200),
      coverageEn: text(m.coverageEn, 200),
      isActive: m.isActive !== false,
    }));
  }
  settings.revision = (settings.revision || 0) + 1;
  await settings.save();
  res.locals.audit = auditDiff(before, settings.toObject(), ['contact', 'social', 'topBarText', 'topBarTextEn', 'pages', 'faq', 'deliveryMethods']) || {};
  res.json(settings);
});

module.exports = {
  brandAdmin,
  bannerAdmin,
  promotionAdmin,
  promoCodeAdmin,
  bundleAdmin,
  getBrands,
  getBrand,
  getBanners,
  getCampaigns,
  getSettings,
  getSettingsFull,
  updateSettings,
};
