const asyncHandler = require('express-async-handler');
const InventoryMovement = require('../models/InventoryMovement');
const Order = require('../models/Order');
const Product = require('../models/Product');
const Brand = require('../models/Brand');
const Bundle = require('../models/Bundle');
const Promotion = require('../models/Promotion');
const Review = require('../models/Review');
const {
  computedFieldsStage,
  discountPercentExpr,
  hasDiscountExpr,
  newSinceDate,
  withComputedFields,
} = require('../services/productStats');
const { getBestSellers, getRecommendations } = require('../services/recommendationService');
const { loadCategoryTree } = require('../services/categoryTree');
const { activeNow } = require('../services/schedule');
const { authorizeProductChange, snapshot } = require('../services/productAccess');
const { NUMERIC, attributeKey, byConfiguredOrder, displayValue } = require('../services/attributes');
const { rankStage, searchCondition, wordsOf } = require('../services/search');
const { publicFilter, CARD_POPULATE, LIST_EXCLUDE } = require('../services/productService');
const { activeReservations } = require('../services/inventory');
const { applyProductInput, assertAttributes, loadProduct, storeProduct } = require('../services/productInput');
const { generateSkus, generateVariantSkus, normalizeSku, retireSkus } = require('../services/sku');
const { toPublic } = require('../services/storeSettings');
const { STATUSES } = require('../constants/localization');
const { recordAudit, staffName } = require('../middleware/auth');
const { auditDiff } = require('../utils/auditDiff');
const { inTransaction } = require('../utils/transaction');
const { cleanHtml } = require('../utils/sanitize');
const { escapeRegex, httpError, isId, slugify, text, toId } = require('../utils/helpers');

const NO_MATCH = toId('000000000000000000000000');
// req.staff არსებობს მხოლოდ პანელის endpoint-ებზე (product-admin-*) — საჯარო მისამართი დამალულს არასდროს აჩვენებს
const isStaff = (req) => Boolean(req.staff);

// სორტირების ვარიანტები (?sort=...). _id ბოლოს — სტაბილური თანმიმდევრობა გვერდებს შორის.
// ფასით სორტირება იყენებს `price`-ს — ეს უკვე საბოლოო (ფასდაკლებული) ფასია, oldPrice კი თავდაპირველი.
const SORTS = {
  recommended: { inStock: -1, isFeatured: -1, salesCount: -1, createdAt: -1, _id: -1 },
  popular: { salesCount: -1, reviewCount: -1, createdAt: -1, _id: -1 },
  newest: { createdAt: -1, _id: -1 },
  name_asc: { name: 1, _id: 1 },
  name_desc: { name: -1, _id: 1 },
  price_asc: { price: 1, _id: 1 },
  price_desc: { price: -1, _id: 1 },
  discount_desc: { discountPercent: -1, price: 1, _id: 1 },
  sku_asc: { sku: 1, _id: 1 }, // პანელი
  sku_desc: { sku: -1, _id: 1 },
};

// ---------------------------------------------------------------------------
// ფილტრები: query → MongoDB პირობები. თითო ფილტრი ცალკე პირობაა, რომ facets-მა შეძლოს
// ყველა ფილტრის გამოყენება საკუთარის გარდა (ვარიანტების რაოდენობები მრავალჯერადი არჩევისას).
// ---------------------------------------------------------------------------

const list = (v) =>
  (Array.isArray(v) ? v : v === undefined || v === '' ? [] : [v])
    .filter((x) => typeof x === 'string')
    .slice(0, 50)
    .map((x) => x.trim())
    .filter(Boolean);
const csv = (v) => list(v).flatMap((x) => x.split(',')).filter(Boolean);
const number = (v) => {
  const n = Number(v);
  return v !== undefined && v !== '' && Number.isFinite(n) && n >= 0 ? n : null;
};

/** ?attr.<key>=…, ?attr.<key>.min=…, ?attr.<key>.max=… → Map(key → { values, min, max, params }). key-ში წერტილი აკრძალულია */
const attributeParams = (query) => {
  const result = new Map();
  Object.keys(query)
    .filter((k) => k.startsWith('attr.'))
    .slice(0, 40)
    .forEach((param) => {
      const [, name, bound] = param.split('.');
      const key = attributeKey(name);
      if (!key || (bound !== undefined && !['min', 'max'].includes(bound))) return;
      const entry = result.get(key) || { values: [], min: null, max: null, params: [] };
      if (bound) {
        const n = Number(list(query[param])[0] ?? NaN);
        if (Number.isFinite(n)) entry[bound] = n;
      } else entry.values.push(...list(query[param]));
      entry.params.push(param);
      if (entry.values.length || entry.min !== null || entry.max !== null) result.set(key, entry);
    });
  return result;
};
/** კატეგორიები, სადაც ეს მახასიათებელი მოქმედი ფილტრია */
const categoriesWithFilter = (tree, key) => tree.all.filter((c) => tree.filters(c._id).some((f) => f.key === key)).map((c) => c._id);

const buildConditions = async (query, { tree, staff }) => {
  const c = {};
  c.visibility = staff ? {} : publicFilter(tree);

  const categories = csv(query.category);
  if (categories.length) {
    const ids = categories.flatMap((value) => {
      const found = tree.find(value);
      return found ? tree.descendants(found._id) : [];
    });
    c.category = { category: { $in: ids.length ? ids : [NO_MATCH] } };
  }

  const brands = csv(query.brand);
  if (brands.length) {
    const docs = await Brand.find({ $or: [{ slug: { $in: brands } }, { _id: { $in: brands.filter(isId) } }] }).select('_id').lean();
    c.brand = { brand: { $in: docs.length ? docs.map((b) => b._id) : [NO_MATCH] } };
  }

  const search = searchCondition(query.search);
  if (search) c.search = search;

  const min = number(query.minPrice);
  const max = number(query.maxPrice);
  if (min !== null || max !== null) c.price = { price: { ...(min !== null ? { $gte: min } : {}), ...(max !== null ? { $lte: max } : {}) } };

  if (query.inStock === 'true' || query.inStock === 'false') c.inStock = { inStock: query.inStock === 'true' };
  if (query.discounted === 'true') c.discounted = { $expr: hasDiscountExpr };
  const minDiscount = number(query.minDiscount);
  if (minDiscount !== null) c.minDiscount = { $expr: { $gte: [discountPercentExpr, minDiscount] } };
  if (query.newOnly === 'true') c.newOnly = { createdAt: { $gte: newSinceDate() } };
  if (query.featured === 'true') c.featured = { isFeatured: true };
  const minRating = number(query.minRating);
  if (minRating) c.rating = { rating: { $gte: minRating }, reviewCount: { $gt: 0 } };
  const conditions = csv(query.condition).filter((x) => ['new', 'refurbished', 'used'].includes(x));
  if (conditions.length) c.condition = { condition: { $in: conditions } };

  if (staff) {
    // ჯერ შეუფასებელი (მიგრაციამდელი) ჩანაწერი უთარგმნელად ითვლება
    if (STATUSES.includes(query.translation)) c.translation = { translationStatus: query.translation === 'missing' ? { $in: ['missing', null] } : query.translation };
    const sku = normalizeSku(text(query.sku, 80));
    if (sku) {
      const re = { $regex: escapeRegex(sku), $options: 'i' };
      c.sku = { $or: [{ sku: re }, { 'variants.sku': re }] };
    }
    if (query.active === 'true' || query.active === 'false') c.active = { isActive: query.active === 'true' };
  }

  if (query.campaign) {
    const campaign = await Promotion.findOne({ slug: text(query.campaign, 200), ...activeNow() }).select('products').lean();
    c.campaign = { _id: { $in: campaign?.products || [] } };
  }

  // მახასიათებლები: ?attr.ფერი=შავი&attr.ფერი=თეთრი (ან), სხვადასხვა მახასიათებელი — და; attr.ეკრანი.min=5&attr.ეკრანი.max=6.5
  for (const [key, { values, min: low, max: high }] of attributeParams(query)) {
    const parts = [];
    if (values.length) parts.push({ facets: { $elemMatch: { k: key, v: { $in: values } } } });
    if (low !== null || high !== null) parts.push({ facets: { $elemMatch: { k: key, ...(high !== null ? { n: { $lte: high } } : {}), x: { $gte: low ?? -Infinity } } } });
    c[`attr:${key}`] = { $and: [{ category: { $in: categoriesWithFilter(tree, key) } }, ...parts] };
  }
  return c;
};

/**
 * არჩეული ბრენდები და მახასიათებლები, რომლებიც კატეგორიაში საერთოდ არ არსებობს (მაგ. სხვა კატეგორიიდან გადმოყოლილი).
 * სხვა ფილტრების გამო 0-მდე დასული მნიშვნელობა შეუთავსებელი არ არის.
 */
const incompatibleFilters = async (query, conditions, definitions) => {
  if (!conditions.category) return [];
  const scope = { $and: [conditions.visibility, conditions.category] };
  // დიაპაზონი შეუთავსებელია მხოლოდ მაშინ, როცა კატეგორიას ასეთი ფილტრი არ აქვს; ერთეული მნიშვნელობა — თუ ის არცერთ პროდუქტს აქვს
  const attributes = [...attributeParams(query)].flatMap(([key, { params }]) =>
    params.flatMap((param) => {
      const range = param.split('.').length > 2;
      return list(query[param]).map((value) => ({ param, key, value, range, fits: range === (definitions.get(key)?.type === 'range') }));
    })
  );
  const slugs = csv(query.brand);
  const [facetRows, brandIds] = await Promise.all([
    attributes.length
      ? Product.aggregate([{ $match: scope }, { $unwind: '$facets' }, { $match: { 'facets.k': { $in: attributes.map((a) => a.key) } } }, { $group: { _id: { k: '$facets.k', v: '$facets.v' } } }])
      : [],
    slugs.length ? Product.distinct('brand', scope) : [],
  ]);
  const known = new Set(facetRows.map((r) => `${r._id.k}\u0000${r._id.v}`));
  const brands = slugs.length ? await Brand.find({ _id: { $in: brandIds } }).select('slug').lean() : [];
  const knownBrands = new Set(brands.flatMap((b) => [b.slug, String(b._id)]));
  return [
    ...attributes.filter((a) => !definitions.has(a.key) || !a.fits || (!a.range && !known.has(`${a.key}\u0000${a.value}`))).map(({ param, value }) => ({ key: param, value })),
    ...slugs.filter((s) => !knownBrands.has(s)).map((value) => ({ key: 'brand', value })),
  ];
};

const combine = (conditions, except) => {
  const parts = Object.entries(conditions)
    .filter(([key, value]) => key !== except && Object.keys(value).length)
    .map(([, value]) => value);
  return parts.length ? { $and: parts } : {};
};

/** search — ძიების ტექსტი: შედეგი ჯერ რელევანტურობით ლაგდება, თუ სხვა დალაგება აშკარად არ არის არჩეული (getProducts) */
const queryProducts = async (filter, { sort = SORTS.newest, skip = 0, limit, staff = false, lang, search = '' }) => {
  // ინგლისურ მაღაზიაში სახელით დალაგება იმ სახელით, რომელიც ჩანს
  const byEnglishName = lang === 'en' && sort.name;
  const ranked = wordsOf(search).length > 0;
  const order = byEnglishName ? { sortName: sort.name, _id: 1 } : { ...(ranked ? { relevance: 1 } : {}), ...sort };
  // aggregate, რომ ფასდაკლების პროცენტით სორტირება შესაძლებელი იყოს;
  // collation — სახელით სორტირება რეგისტრის გათვალისწინების გარეშე
  const products = await Product.aggregate([
    { $match: filter },
    computedFieldsStage(Date.now()),
    ...(byEnglishName ? [{ $addFields: { sortName: { $cond: [{ $gt: ['$nameEn', ''] }, '$nameEn', '$name'] } } }] : []),
    ...(ranked ? [rankStage(search)] : []),
    { $sort: order },
    { $skip: skip },
    { $limit: limit },
    { $project: { ...LIST_EXCLUDE, sortName: 0 } },
  ]).collation({ locale: 'en', strength: 2 });
  await Product.populate(products, CARD_POPULATE);
  return staff ? products : toPublic(products);
};

// @desc    პროდუქტების სია: ფილტრები, სორტირება, გვერდები
//          category, brand (slug/id, მძიმით ან განმეორებით), search, minPrice, maxPrice, inStock, discounted,
//          minDiscount, newOnly, featured, minRating, condition, campaign, attr.<key>, attr.<key>.min, attr.<key>.max
//          ძიებისას ნაგულისხმევი დალაგება (sort არ არის ან recommended) რელევანტურობაა
// @route   GET /api/product-list — საჯარო
// @route   GET /api/product-admin-list — პანელი, გამორთული პროდუქტებიც
const getProducts = asyncHandler(async (req, res) => {
  const tree = await loadCategoryTree();
  const filter = combine(await buildConditions(req.query, { tree, staff: isStaff(req) }));
  const pageNum = Math.max(1, Math.floor(Number(req.query.page)) || 1);
  const limitNum = Math.min(100, Math.max(1, Math.floor(Number(req.query.limit)) || 9));
  const chosen = Object.hasOwn(SORTS, String(req.query.sort)) ? req.query.sort : null;
  const relevance = typeof req.query.search === 'string' && (!chosen || chosen === 'recommended');
  const sort = SORTS[chosen || (relevance ? 'recommended' : 'newest')];

  const [products, total] = await Promise.all([
    queryProducts(filter, { sort, skip: (pageNum - 1) * limitNum, limit: limitNum, staff: isStaff(req), lang: req.query.lang, search: relevance ? req.query.search : '' }),
    Product.countDocuments(filter),
  ]);
  res.json({ products, page: pageNum, pages: Math.ceil(total / limitNum), total });
});

// @desc    ხელმისაწვდომი ფილტრები და რაოდენობები მიმდინარე არჩევანისთვის (იგივე პარამეტრები, რაც product-list)
// @route   GET /api/product-facets
// @access  Public
const getProductFacets = asyncHandler(async (req, res) => {
  const tree = await loadCategoryTree();
  const conditions = await buildConditions(req.query, { tree, staff: false });
  const countBy = (field, except) =>
    Product.aggregate([{ $match: combine(conditions, except) }, { $group: { _id: field, count: { $sum: 1 } } }]);
  // category — რომ რაოდენობაში მხოლოდ ის პროდუქტი მოხვდეს, რომლის კატეგორიაშიც ფილტრი მოქმედებს
  const attributePipeline = (except) => [
    { $match: combine(conditions, except) },
    { $unwind: '$facets' },
    { $group: { _id: { k: '$facets.k', v: '$facets.v', c: '$category' }, vEn: { $max: '$facets.vEn' }, n: { $min: '$facets.n' }, x: { $max: '$facets.x' }, count: { $sum: 1 } } },
  ];

  // ფილტრების კონფიგურაცია: არჩეული კატეგორიის (საკუთარი + მშობლების), ან ძიებისას — ყველა კატეგორიის
  const selected = csv(req.query.category).map((v) => tree.find(v)).filter(Boolean);
  // within — გვერდის კატეგორია: ქვეკატეგორიების სია სრული რჩება მაშინაც, როცა რომელიმე მათგანი არჩეულია
  const within = tree.find(text(req.query.within, 200));
  const categoryConditions =
    req.query.within === undefined ? conditions : { ...conditions, category: within ? { category: { $in: tree.descendants(within._id) } } : {} };
  // ჯერ თვითონ არჩეული კატეგორიის განმარტება და რიგითობა, მერე ქვეკატეგორიებისა
  const scope = selected.length ? selected.flatMap((c) => tree.descendants(c._id)) : tree.all.map((c) => c._id);
  const definitions = new Map();
  const filterable = new Map(); // კატეგორია → მასში მოქმედი ფილტრები
  scope.forEach((id) => {
    const filters = tree.filters(id);
    filterable.set(String(id), new Map(filters.map((f) => [f.key, f])));
    filters.forEach((f) => {
      const known = definitions.get(f.key);
      if (!known) definitions.set(f.key, f);
      // ერთი სახელი სხვადასხვა ტიპით: თუ სადმე სიაა, ფილტრიც სიაა
      else if (known.type === 'range' && f.type !== 'range') definitions.set(f.key, { ...known, type: f.type, values: f.values });
      else if (f.values.length) definitions.set(f.key, { ...known, values: [...known.values, ...f.values.filter((v) => !known.values.some((k) => k.value === v.value))] });
    });
  });

  const activeAttrs = Object.keys(conditions).filter((k) => k.startsWith('attr:'));
  const [brandRows, conditionRows, categoryRows, priceRows, flagRows, attrRows, ...ownRows] = await Promise.all([
    countBy('$brand', 'brand'),
    countBy('$condition', 'condition'),
    Product.aggregate([{ $match: combine(categoryConditions) }, { $group: { _id: '$category', count: { $sum: 1 } } }]),
    Product.aggregate([{ $match: combine(conditions, 'price') }, { $group: { _id: null, min: { $min: '$price' }, max: { $max: '$price' } } }]),
    Product.aggregate([
      { $match: combine(conditions) },
      {
        $group: {
          _id: null,
          inStock: { $sum: { $cond: ['$inStock', 1, 0] } },
          discounted: { $sum: { $cond: [hasDiscountExpr, 1, 0] } },
          rated: { $sum: { $cond: [{ $gt: ['$reviewCount', 0] }, 1, 0] } },
        },
      },
    ]),
    definitions.size ? Product.aggregate(attributePipeline(null)) : [],
    ...activeAttrs.map((key) => Product.aggregate(attributePipeline(key))),
  ]);

  const incompatible = await incompatibleFilters(req.query, conditions, definitions);
  const brands = await Brand.find({ _id: { $in: brandRows.map((r) => r._id).filter(Boolean) }, isActive: true }).select('name nameEn slug').sort('name').lean();
  const brandCounts = new Map(brandRows.map((r) => [String(r._id), r.count]));

  const attributes = [...definitions.values()]
    .sort((a, b) => a.filterOrder - b.filterOrder)
    .map((f) => {
      const own = activeAttrs.indexOf(`attr:${f.key}`);
      const rows = (own >= 0 ? ownRows[own] : attrRows).filter((r) => r._id.k === f.key && filterable.get(String(r._id.c))?.has(f.key));
      const shared = { key: f.key, label: f.label, labelEn: f.labelEn, type: f.type, unit: f.unit, unitEn: f.unitEn, values: [] };
      if (f.type === 'range') return { ...shared, ...(rows.length ? { min: Math.min(...rows.map((r) => r.n)), max: Math.max(...rows.map((r) => r.x)) } : {}), active: own >= 0 };
      const values = new Map();
      for (const r of rows) {
        const shown = displayValue(filterable.get(String(r._id.c)).get(f.key), { value: r._id.v, valueEn: r.vEn || '' });
        const known = values.get(r._id.v);
        values.set(r._id.v, { value: r._id.v, label: known?.label || shown.value, labelEn: known?.labelEn || shown.valueEn, count: (known?.count || 0) + r.count });
      }
      return { ...shared, values: [...values.values()].sort(byConfiguredOrder(f)), active: own >= 0 };
    })
    // ცარიელი ფილტრი არ ჩანს; არჩეული რჩება, რომ მისი მოხსნა შეიძლებოდეს
    .filter((f) => f.values.length || f.min !== undefined || f.active)
    .map(({ active, ...f }) => f);

  // ქვეკატეგორიების რაოდენობა შთამომავლების ჩათვლით
  const direct = new Map(categoryRows.map((r) => [String(r._id), r.count]));
  const parentId = req.query.within !== undefined ? within?._id || null : selected.length === 1 ? selected[0]._id : null;
  const categories = tree
    .childrenOf(parentId)
    .map((c) => ({ _id: c._id, name: c.name, nameEn: c.nameEn || '', slug: c.slug, count: tree.descendants(c._id).reduce((s, id) => s + (direct.get(String(id)) || 0), 0) }))
    .filter((c) => c.count > 0);

  res.json({
    categories,
    brands: brands.map((b) => ({ ...b, count: brandCounts.get(String(b._id)) })),
    conditions: conditionRows.filter((r) => r._id).map((r) => ({ value: r._id, count: r.count })),
    price: priceRows[0] ? { min: Math.floor(priceRows[0].min), max: Math.ceil(priceRows[0].max) } : { min: 0, max: 0 },
    inStock: flagRows[0]?.inStock || 0,
    discounted: flagRows[0]?.discounted || 0,
    rated: flagRows[0]?.rated || 0,
    attributes,
    // კატეგორიის შეცვლისას ამ მნიშვნელობებს კლიენტი ხსნის
    incompatible,
  });
});

// @desc    ძიების მინიშნებები (header)
// @route   GET /api/product-suggestions?q=
// @access  Public
const getSuggestions = asyncHandler(async (req, res) => {
  const q = text(req.query.q, 100);
  const condition = q.length >= 2 ? searchCondition(q) : null;
  if (!condition || !wordsOf(q).length) return res.json({ products: [], categories: [], brands: [], total: 0 });

  const tree = await loadCategoryTree();
  const filter = { $and: [publicFilter(tree), condition] };
  const name = { $regex: escapeRegex(q), $options: 'i' };
  const [products, total, brands] = await Promise.all([
    Product.aggregate([
      { $match: filter },
      // ჯერ რელევანტურობა, მერე მარაგი და პოპულარობა
      rankStage(q),
      { $sort: { relevance: 1, inStock: -1, salesCount: -1, _id: -1 } },
      { $limit: 6 },
      { $project: { name: 1, nameEn: 1, slug: 1, price: 1, oldPrice: 1, onSale: 1, inStock: 1, category: 1, brand: 1, image: { $ifNull: ['$image', { $first: '$images' }] } } },
    ]),
    Product.countDocuments(filter),
    Brand.find({ $or: [{ name }, { nameEn: name }], isActive: true }).select('name nameEn slug').limit(3).lean(),
  ]);
  await Product.populate(products, CARD_POPULATE);
  const categories = tree.all
    .filter((c) => !tree.isHidden(c._id) && [c.name, c.nameEn, ...(c.searchAliases || []).flatMap((a) => [a.text, a.textEn])].filter(Boolean).join('\n').toLowerCase().includes(q.toLowerCase()))
    .slice(0, 3)
    .map(({ _id, name: n, nameEn = '', slug }) => ({ _id, name: n, nameEn, slug }));
  res.json({ products, total, categories, brands });
});

const sectionLimit = (value, fallback = 10) => Math.min(24, Math.max(1, Number(value) || fallback));
const splitIds = (value) => (typeof value === 'string' && value ? value.split(',') : []);

/** პროდუქტები id-ებით, მოცემული თანმიმდევრობით (მხოლოდ საჯარო) */
const productsByIds = async (ids, { includeHidden = false } = {}) => {
  const valid = [...new Set(ids.map(String).filter(isId))].slice(0, 100);
  if (!valid.length) return [];
  const filter = { _id: { $in: valid.map(toId) } };
  const tree = await loadCategoryTree();
  const products = await queryProducts(includeHidden ? filter : { $and: [filter, publicFilter(tree)] }, { limit: 100 });
  const byId = new Map(
    products.map((p) => [String(p._id), includeHidden ? { ...p, unavailable: !p.isActive || tree.isHidden(p.category?._id) } : p])
  );
  return valid.map((id) => byId.get(id)).filter(Boolean);
};

// @desc    პროდუქტები სიით (შედარება, სტუმრის სურვილები, ბოლოს ნანახი). მოხსნილი პროდუქტი ბრუნდება unavailable: true-ით
// @route   GET /api/product-by-ids?ids=a,b,c
// @access  Public
const getProductsByIds = asyncHandler(async (req, res) => {
  const products = await productsByIds(splitIds(req.query.ids), { includeHidden: true });
  const tree = await loadCategoryTree();
  // შედარებისთვის: მთავარი კატეგორია — შესადარებელია მხოლოდ ერთი ხის პროდუქტები
  res.json(products.map((p) => ({ ...p, rootCategory: tree.path(p.category?._id)[0]?._id || null })));
});

// @desc    ბესტსელერები (რეალური გაყიდვები + პოპულარობა)
// @route   GET /api/product-best-sellers
// @access  Public
const getBestSellersHandler = asyncHandler(async (req, res) => {
  res.json(await getBestSellers(sectionLimit(req.query.limit)));
});

// @desc    რეკომენდებული პროდუქტები (?viewed=id1,id2&cart=id3 — კლიენტის აქტივობა; ტოკენის შემთხვევაში შეკვეთებიც)
// @route   GET /api/product-recommended
// @access  Public (ავტორიზაცია არასავალდებულოა)
const getRecommendedHandler = asyncHandler(async (req, res) => {
  res.json(
    await getRecommendations({
      userId: req.user?._id,
      viewedIds: splitIds(req.query.viewed),
      cartIds: splitIds(req.query.cart),
      limit: sectionLimit(req.query.limit),
    })
  );
});

const findPublicProduct = async (req, projection) => {
  const { id } = req.params;
  const query = Product.findOne(isId(id) ? { _id: id } : { slug: String(id).toLowerCase() });
  if (projection) query.select(projection);
  const product = await query.populate(CARD_POPULATE);
  const tree = await loadCategoryTree();
  const visible = product && ((product.isActive && !tree.isHidden(product.category?._id)) || isStaff(req));
  if (!visible) throw httpError(404, 'პროდუქტი ვერ მოიძებნა');
  return { product: product.toObject(), tree };
};

// @desc    ერთი პროდუქტის მიღება (id ან slug)
// @route   GET /api/product-details/:id
// @access  Public
const getProductById = asyncHandler(async (req, res) => {
  const { product, tree } = await findPublicProduct(req);
  // პანელი აფრთხილებს SKU-ს შეცვლისას, თუ კოდი უკვე გამოიყენება შეკვეთებში ან მარაგის ისტორიაში
  const skuInUse = isStaff(req) && Boolean((await Order.exists({ 'items.product': product._id })) || (await InventoryMovement.exists({ product: product._id })));
  const breadcrumbs = tree.path(product.category?._id).map(({ _id, name, nameEn = '', slug }) => ({ _id, name, nameEn, slug }));
  const [shown] = isStaff(req) ? [product] : await toPublic([{ ...product, variants: product.variants.filter((v) => v.isActive) }]);
  res.json({
    ...withComputedFields(shown),
    description: cleanHtml(product.description),
    descriptionEn: cleanHtml(product.descriptionEn),
    breadcrumbs,
    rootCategory: breadcrumbs[0]?._id || null,
    ...(isStaff(req) ? { skuInUse } : {}),
  });
});

// @desc    დაკავშირებული: მსგავსი, თავსებადი აქსესუარები, კომპლექტები
// @route   GET /api/product-related/:id
// @access  Public
const getRelated = asyncHandler(async (req, res) => {
  const { product, tree } = await findPublicProduct(req, 'category brand relatedProducts compatibleProducts price isActive');
  const bundles = await Bundle.find({ ...activeNow(), products: product._id }).sort('-discountPercent').limit(3).lean();
  const [manual, compatible, bundleProducts] = await Promise.all([
    productsByIds(product.relatedProducts),
    productsByIds(product.compatibleProducts),
    productsByIds(bundles.flatMap((b) => b.products)),
  ]);

  // ხელით არჩეულები ივსება იმავე კატეგორიის პოპულარულებით
  let related = manual.slice(0, 12);
  if (related.length < 10) {
    const exclude = [product._id, ...related.map((p) => p._id), ...compatible.map((p) => p._id)];
    const parent = tree.path(product.category?._id).at(-2)?._id || product.category?._id;
    const fill = await queryProducts(
      { $and: [publicFilter(tree), { _id: { $nin: exclude }, inStock: true, category: { $in: parent ? tree.descendants(parent) : [] } }] },
      { sort: SORTS.recommended, limit: 10 - related.length }
    );
    related = related.concat(fill);
  }
  const bundleMap = new Map(bundleProducts.map((p) => [String(p._id), p]));
  res.json({
    related,
    compatible,
    // კომპლექტი ჩანს მხოლოდ მაშინ, თუ ყველა პროდუქტი ხელმისაწვდომია
    bundles: bundles
      .map((b) => ({ _id: b._id, title: b.title, titleEn: b.titleEn || '', discountPercent: b.discountPercent, products: b.products.map((id) => bundleMap.get(String(id))) }))
      .filter((b) => b.products.every((p) => p?.inStock)),
  });
});

// ---------------------------------------------------------------------------
// ადმინი
// ---------------------------------------------------------------------------

/** აუდიტში იწერება შეცვლილი ველები ძველი და ახალი მნიშვნელობით; SKU — ცალკე ჩანაწერად */
const AUDIT_FIELDS = ['name', 'nameEn', 'shortDescription', 'shortDescriptionEn', 'description', 'descriptionEn', 'warranty', 'warrantyEn', 'features', 'specifications', 'category', 'brand', 'price', 'oldPrice', 'isActive', 'variants'];
const auditVariants = (p) => ({ ...p, variants: (p.variants || []).map(({ options, price: amount, oldPrice, isActive }) => ({ options, price: amount, oldPrice, isActive })) });
const skuMap = (p) => Object.fromEntries([['product', p.sku || ''], ...(p.variants || []).map((v) => [String(v._id), v.sku || ''])]);
const auditProduct = (req, res, before, product, generated) => {
  const after = snapshot(product);
  res.locals.audit = { target: product._id, details: product.name, ...(before ? auditDiff(auditVariants(before), auditVariants(after), AUDIT_FIELDS) : {}) };
  const values = (p) => (p?.attributes || []).map((a) => [a.key, a.value, a.valueEn].filter(Boolean).join(' | '));
  if (JSON.stringify(values(before)) !== JSON.stringify(values(after))) recordAudit(req, req.staff, 'product-attribute-update', product._id, product.name, { previous: values(before), next: values(after) });
  const fresh = new Set(generated);
  const log = (action, keep) => {
    const [old, now] = [before ? skuMap(before) : {}, skuMap(after)];
    const keys = Object.keys(now).filter((k) => now[k] && now[k] !== (old[k] || '') && keep(now[k], old[k]));
    if (keys.length) recordAudit(req, req.staff, action, product._id, product.name, { previous: Object.fromEntries(keys.map((k) => [k, old[k] || ''])), next: Object.fromEntries(keys.map((k) => [k, now[k]])) });
  };
  log('product-sku-generate', (sku) => fresh.has(sku));
  if (before) log('product-sku-change', (sku) => !fresh.has(sku)); // ახალ პროდუქტზე ხელით მითითებული კოდი შექმნის ნაწილია
};
const stockContext = (req) => ({ source: 'product_form', reason: 'პროდუქტის ფორმა', staff: req.staff._id, staffName: staffName(req.staff) });

// @desc    პროდუქტის შექმნა
// @route   POST /api/product-create — products.create; მარაგი, სურათები, ვარიანტები და გამოქვეყნება ცალკე უფლებებია
const createProduct = asyncHandler(async (req, res) => {
  const { name, category, variants } = req.body;
  if (!name || (req.body.price === undefined && !variants?.length) || !category) {
    throw httpError(400, 'სახელი, ფასი და კატეგორია სავალდებულოა');
  }
  const slug = `${slugify(name, 'product')}-${Date.now().toString(36)}`;
  const { product, generated } = await inTransaction(async (session) => {
    const created = new Product({ slug });
    const before = snapshot(created);
    applyProductInput(created, req.body);
    const tree = await loadCategoryTree(session);
    authorizeProductChange(req, created, before);
    assertAttributes(created, null, tree);
    return { product: created, ...(await storeProduct(created, before, { session, tree, context: stockContext(req) })) };
  });
  auditProduct(req, res, null, product, generated);
  res.status(201).json(product);
});

// @desc    პროდუქტის განახლება
// @route   PUT /api/product-update/:id — თითო ველის ჯგუფს თავისი უფლება აქვს (services/productAccess.js)
const updateProduct = asyncHandler(async (req, res) => {
  const { product, before, generated } = await inTransaction(async (session) => {
    const current = await loadProduct(req.params.id, session);
    const previous = snapshot(current);
    applyProductInput(current, req.body);
    const tree = await loadCategoryTree(session);
    authorizeProductChange(req, current, previous);
    assertAttributes(current, previous, tree);
    return { product: current, before: previous, ...(await storeProduct(current, previous, { session, tree, context: stockContext(req) })) };
  });
  auditProduct(req, res, before, product, generated);
  res.json(product);
});

// @desc    ახალი SKU-ები ფორმისთვის: პროდუქტის (რიგითი ნომერი) ან ვარიანტების (parent-ის კოდიდან). ინახება პროდუქტთან ერთად
// @route   POST /api/product-sku-generate   body: { count?, parent?, exclude? }
// @access  products.sku.manage
const generateSku = asyncHandler(async (req, res) => {
  const count = Math.min(100, Math.max(1, Math.floor(Number(req.body.count)) || 1));
  const { parent, exclude } = req.body;
  const skus = parent ? await generateVariantSkus(text(parent, 80), count, (Array.isArray(exclude) ? exclude : []).slice(0, 200)) : await generateSkus(count);
  res.locals.audit = { details: skus.join(', ') };
  res.json({ skus });
});

// @desc    პროდუქტის წაშლა
// @route   DELETE /api/product-delete/:id
// @access  products.delete
const deleteProduct = asyncHandler(async (req, res) => {
  const product = await inTransaction(async (session) => {
    const found = await loadProduct(req.params.id, session);
    const reserved = activeReservations(found);
    if (reserved) throw httpError(409, `პროდუქტი დაჯავშნილია აქტიურ შეკვეთებში (${reserved} ცალი) - წაშლის ნაცვლად გამორთეთ`, { code: 'STOCK_RESERVED' });
    await retireSkus(found, session); // კოდი სხვა პროდუქტს აღარ მიენიჭება
    await found.deleteOne({ session });
    return found;
  });
  res.locals.audit = { details: [product.name, product.sku].filter(Boolean).join(' - ') };
  await Review.deleteMany({ product: product._id });
  res.json({ message: 'პროდუქტი წაიშალა' });
});

module.exports = {
  getProducts,
  getProductFacets,
  getSuggestions,
  getProductsByIds,
  productsByIds,
  queryProducts,
  getBestSellersHandler,
  getRecommendedHandler,
  getProductById,
  getRelated,
  createProduct,
  updateProduct,
  deleteProduct,
  generateSku,
  buildConditions,
  combine,
  SORTS,
};
