const asyncHandler = require('express-async-handler');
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
const { refreshDerived, publicFilter, CARD_POPULATE, LIST_EXCLUDE } = require('../services/productService');
const { cleanHtml, safeImage } = require('../utils/sanitize');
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

/** ყველა სიტყვა უნდა მოიძებნოს სახელში, ბრენდში, SKU-ში, კატეგორიაში ან მახასიათებლებში */
const searchCondition = (search, { withDescription = false } = {}) => {
  const words = text(search, 100).toLowerCase().split(/\s+/).filter(Boolean).slice(0, 8);
  if (!words.length) return null;
  return {
    $and: words.map((w) => {
      const re = { $regex: escapeRegex(w), $options: 'i' };
      return { $or: [{ searchText: re }, { name: re }, ...(withDescription ? [{ description: re }] : [])] };
    }),
  };
};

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

  const search = searchCondition(query.search, { withDescription: true });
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

  if (query.campaign) {
    const campaign = await Promotion.findOne({ slug: text(query.campaign, 200), ...activeNow() }).select('products').lean();
    c.campaign = { _id: { $in: campaign?.products || [] } };
  }

  // მახასიათებლები: ?attr.ფერი=შავი&attr.ფერი=თეთრი
  Object.keys(query)
    .filter((k) => k.startsWith('attr.'))
    .slice(0, 20)
    .forEach((param) => {
      const key = param.slice(5).toLowerCase();
      const values = list(query[param]);
      if (key && values.length) c[`attr:${key}`] = { facets: { $elemMatch: { k: key, v: { $in: values } } } };
    });
  return c;
};

/**
 * არჩეული ბრენდები და მახასიათებლები, რომლებიც კატეგორიაში საერთოდ არ არსებობს (მაგ. სხვა კატეგორიიდან გადმოყოლილი).
 * სხვა ფილტრების გამო 0-მდე დასული მნიშვნელობა შეუთავსებელი არ არის.
 */
const incompatibleFilters = async (query, conditions, definitions) => {
  if (!conditions.category) return [];
  const scope = { $and: [conditions.visibility, conditions.category] };
  const attributes = Object.keys(query)
    .filter((k) => k.startsWith('attr.'))
    .slice(0, 20)
    .flatMap((param) => list(query[param]).map((value) => ({ param, key: param.slice(5).toLowerCase(), value })));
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
    ...attributes.filter((a) => !definitions.has(a.key) || !known.has(`${a.key}\u0000${a.value}`)).map(({ param, value }) => ({ key: param, value })),
    ...slugs.filter((s) => !knownBrands.has(s)).map((value) => ({ key: 'brand', value })),
  ];
};

const combine = (conditions, except) => {
  const parts = Object.entries(conditions)
    .filter(([key, value]) => key !== except && Object.keys(value).length)
    .map(([, value]) => value);
  return parts.length ? { $and: parts } : {};
};

const queryProducts = async (filter, { sort = SORTS.newest, skip = 0, limit }) => {
  // aggregate, რომ ფასდაკლების პროცენტით სორტირება შესაძლებელი იყოს;
  // collation — სახელით სორტირება რეგისტრის გათვალისწინების გარეშე
  const products = await Product.aggregate([
    { $match: filter },
    computedFieldsStage(Date.now()),
    { $sort: sort },
    { $skip: skip },
    { $limit: limit },
    { $project: LIST_EXCLUDE },
  ]).collation({ locale: 'en', strength: 2 });
  return Product.populate(products, CARD_POPULATE);
};

// @desc    პროდუქტების სია: ფილტრები, სორტირება, გვერდები
//          category, brand (slug/id, მძიმით ან განმეორებით), search, minPrice, maxPrice, inStock, discounted,
//          minDiscount, newOnly, featured, minRating, condition, campaign, attr.<key>
// @route   GET /api/product-list — საჯარო
// @route   GET /api/product-admin-list — პანელი, გამორთული პროდუქტებიც
const getProducts = asyncHandler(async (req, res) => {
  const tree = await loadCategoryTree();
  const filter = combine(await buildConditions(req.query, { tree, staff: isStaff(req) }));
  const pageNum = Math.max(1, Math.floor(Number(req.query.page)) || 1);
  const limitNum = Math.min(100, Math.max(1, Math.floor(Number(req.query.limit)) || 9));
  const sort = Object.hasOwn(SORTS, String(req.query.sort)) ? SORTS[req.query.sort] : SORTS.newest;

  const [products, total] = await Promise.all([
    queryProducts(filter, { sort, skip: (pageNum - 1) * limitNum, limit: limitNum }),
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
  const attributePipeline = (except) => [
    { $match: combine(conditions, except) },
    { $unwind: '$facets' },
    { $group: { _id: { k: '$facets.k', v: '$facets.v' }, count: { $sum: 1 } } },
  ];

  // ფილტრების კონფიგურაცია: არჩეული კატეგორიის (საკუთარი + მშობლების), ან ძიებისას — ყველა კატეგორიის
  const selected = csv(req.query.category).map((v) => tree.find(v)).filter(Boolean);
  // within — გვერდის კატეგორია: ქვეკატეგორიების სია სრული რჩება მაშინაც, როცა რომელიმე მათგანი არჩეულია
  const within = tree.find(text(req.query.within, 200));
  const categoryConditions =
    req.query.within === undefined ? conditions : { ...conditions, category: within ? { category: { $in: tree.descendants(within._id) } } : {} };
  const scope = selected.length ? selected.flatMap((c) => tree.descendants(c._id)) : tree.all.map((c) => c._id);
  const definitions = new Map();
  scope.forEach((id) => tree.filters(id).forEach((f) => definitions.set(f.key, f)));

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
  const brands = await Brand.find({ _id: { $in: brandRows.map((r) => r._id).filter(Boolean) }, isActive: true }).select('name slug').sort('name').lean();
  const brandCounts = new Map(brandRows.map((r) => [String(r._id), r.count]));

  const attributes = [...definitions.values()]
    .map((f) => {
      const own = activeAttrs.indexOf(`attr:${f.key}`);
      const rows = (own >= 0 ? ownRows[own] : attrRows).filter((r) => r._id.k === f.key);
      return {
        key: f.key,
        label: f.label,
        unit: f.unit,
        values: rows
          .map((r) => ({ value: r._id.v, count: r.count }))
          .sort((a, b) => a.value.localeCompare(b.value, 'ka', { numeric: true })),
      };
    })
    .filter((f) => f.values.length);

  // ქვეკატეგორიების რაოდენობა შთამომავლების ჩათვლით
  const direct = new Map(categoryRows.map((r) => [String(r._id), r.count]));
  const parentId = req.query.within !== undefined ? within?._id || null : selected.length === 1 ? selected[0]._id : null;
  const categories = tree
    .childrenOf(parentId)
    .map((c) => ({ _id: c._id, name: c.name, slug: c.slug, count: tree.descendants(c._id).reduce((s, id) => s + (direct.get(String(id)) || 0), 0) }))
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
  if (!condition) return res.json({ products: [], categories: [], brands: [], total: 0 });

  const tree = await loadCategoryTree();
  const filter = { $and: [publicFilter(tree), condition] };
  const name = { $regex: escapeRegex(q), $options: 'i' };
  const [products, total, brands] = await Promise.all([
    Product.aggregate([
      { $match: filter },
      // ჯერ სახელში დამთხვევა, მერე მარაგი და პოპულარობა
      { $addFields: { rank: { $indexOfCP: [{ $toLower: '$name' }, q.toLowerCase().split(/\s+/)[0]] } } },
      { $addFields: { rank: { $cond: [{ $eq: ['$rank', 0] }, 0, { $cond: [{ $gt: ['$rank', 0] }, 1, 2] }] } } },
      { $sort: { rank: 1, inStock: -1, salesCount: -1, _id: -1 } },
      { $limit: 6 },
      { $project: { name: 1, slug: 1, price: 1, oldPrice: 1, onSale: 1, inStock: 1, category: 1, brand: 1, image: { $ifNull: ['$image', { $first: '$images' }] } } },
    ]),
    Product.countDocuments(filter),
    Brand.find({ name, isActive: true }).select('name slug').limit(3).lean(),
  ]);
  await Product.populate(products, CARD_POPULATE);
  const categories = tree.all
    .filter((c) => !tree.isHidden(c._id) && c.name.toLowerCase().includes(q.toLowerCase()))
    .slice(0, 3)
    .map(({ _id, name: n, slug }) => ({ _id, name: n, slug }));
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
  const breadcrumbs = tree.path(product.category?._id).map(({ _id, name, slug }) => ({ _id, name, slug }));
  res.json({
    ...withComputedFields(product),
    description: cleanHtml(product.description),
    variants: isStaff(req) ? product.variants : product.variants.filter((v) => v.isActive),
    breadcrumbs,
    rootCategory: breadcrumbs[0]?._id || null,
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
      .map((b) => ({ _id: b._id, title: b.title, discountPercent: b.discountPercent, products: b.products.map((id) => bundleMap.get(String(id))) }))
      .filter((b) => b.products.every((p) => p?.inStock)),
  });
});

// ---------------------------------------------------------------------------
// ადმინი
// ---------------------------------------------------------------------------

const pairs = (value) =>
  (Array.isArray(value) ? value : []).map((x) => ({ key: text(x?.key, 80), value: text(x?.value, 500) })).filter((x) => x.key && x.value);
const imageList = (value) => (Array.isArray(value) ? value : []).map(safeImage).filter(Boolean);
const idList = (value) => [...new Set((Array.isArray(value) ? value : []).map((x) => String(x?._id || x)).filter(isId))];
const price = (value) => (value === '' || value === null || value === undefined ? null : Number(value));

/** მარაგის რედაქტირება: თუ ადმინს რაოდენობა არ შეუცვლია, რჩება ბაზის მიმდინარე (გაყიდვებით შეცვლილი) მნიშვნელობა */
const editedStock = (incoming, before, current) => {
  const next = price(incoming);
  return before !== undefined && price(before) === next && current !== undefined ? current : next;
};

const applyProductInput = (product, body) => {
  const set = (field, convert = (v) => v) => {
    if (body[field] !== undefined) product[field] = convert(body[field]);
  };
  set('name', (v) => text(v, 300));
  set('description', cleanHtml);
  set('price', Number);
  set('oldPrice', price);
  set('onSale', Boolean);
  set('sku', (v) => text(v, 80) || undefined);
  set('brand', (v) => (isId(String(v?._id || v)) ? String(v?._id || v) : null));
  set('category');
  set('specifications', pairs);
  set('attributes', pairs);
  set('image', safeImage);
  set('images', imageList);
  set('inStock', Boolean);
  set('isActive', Boolean);
  set('isFeatured', Boolean);
  set('condition');
  set('warranty', (v) => text(v, 300));
  set('relatedProducts', idList);
  set('compatibleProducts', idList);
  if (body.stockQuantity !== undefined) {
    product.stockQuantity = editedStock(body.stockQuantity, body.stockQuantityBefore, product.isNew ? undefined : product.stockQuantity);
  }
  if (Array.isArray(body.variants)) {
    const existing = new Map((product.variants || []).map((v) => [String(v._id), v]));
    // არსებულ ვარიანტს გამოტოვებული ველი უცვლელი რჩება — პანელი არ აგზავნის იმას, რისი შეცვლის უფლებაც არ აქვს
    product.variants = body.variants.map((v) => {
      const old = existing.get(String(v._id));
      const field = (name, convert) => (v[name] === undefined && old ? old[name] : convert(v[name]));
      return {
        ...(isId(String(v._id)) ? { _id: v._id } : {}),
        sku: field('sku', (x) => text(x, 80)),
        options: field('options', pairs),
        price: field('price', Number),
        oldPrice: field('oldPrice', price),
        stockQuantity: field('stockQuantity', (x) => editedStock(x, v.stockQuantityBefore, old?.stockQuantity) ?? 0),
        images: field('images', imageList),
        isActive: field('isActive', (x) => x !== false),
      };
    });
    const keys = product.variants.map((v) => v.options.map((o) => `${o.key}=${o.value}`).sort().join('|'));
    if (keys.some((k) => !k)) throw httpError(400, 'თითოეულ ვარიანტს უნდა ჰქონდეს მინიმუმ ერთი მახასიათებელი');
    if (new Set(keys).size !== keys.length) throw httpError(400, 'ვარიანტები მეორდება');
  }
  if (product.onSale && !(product.oldPrice > product.price) && !product.variants?.length) {
    throw httpError(400, 'ძველი ფასი უნდა აღემატებოდეს მიმდინარეს');
  }
};

const saveProduct = async (product) => {
  const tree = await loadCategoryTree();
  if (!tree.find(product.category)) throw httpError(400, 'აირჩიეთ კატეგორია');
  await refreshDerived(product, tree);
  return product.save();
};

// @desc    პროდუქტის შექმნა
// @route   POST /api/product-create — products.create; მარაგი, სურათები, ვარიანტები და გამოქვეყნება ცალკე უფლებებია
const createProduct = asyncHandler(async (req, res) => {
  const { name, category, variants } = req.body;
  if (!name || (req.body.price === undefined && !variants?.length) || !category) {
    throw httpError(400, 'სახელი, ფასი და კატეგორია სავალდებულოა');
  }
  const product = new Product({ slug: `${slugify(name, 'product')}-${Date.now().toString(36)}` });
  const before = snapshot(product);
  applyProductInput(product, req.body);
  authorizeProductChange(req, product, before);
  res.status(201).json(await saveProduct(product));
});

// @desc    პროდუქტის განახლება
// @route   PUT /api/product-update/:id — თითო ველის ჯგუფს თავისი უფლება აქვს (services/productAccess.js)
const updateProduct = asyncHandler(async (req, res) => {
  const product = isId(req.params.id) ? await Product.findById(req.params.id) : null;
  if (!product) throw httpError(404, 'პროდუქტი ვერ მოიძებნა');
  const before = snapshot(product);
  applyProductInput(product, req.body);
  authorizeProductChange(req, product, before);
  res.json(await saveProduct(product));
});

// @desc    პროდუქტის წაშლა
// @route   DELETE /api/product-delete/:id
// @access  products.delete
const deleteProduct = asyncHandler(async (req, res) => {
  const product = isId(req.params.id) ? await Product.findById(req.params.id) : null;
  if (!product) throw httpError(404, 'პროდუქტი ვერ მოიძებნა');
  await product.deleteOne();
  await Review.deleteMany({ product: product._id });
  res.json({ message: 'პროდუქტი წაიშალა' });
});

module.exports = {
  getProducts,
  getProductFacets,
  getSuggestions,
  getProductsByIds,
  productsByIds,
  getBestSellersHandler,
  getRecommendedHandler,
  getProductById,
  getRelated,
  createProduct,
  updateProduct,
  deleteProduct,
};
