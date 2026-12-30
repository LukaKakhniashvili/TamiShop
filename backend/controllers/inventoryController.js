/* მარაგების მართვა (პანელი): სია, კორექტირება, აღრიცხვის რეჟიმი, ზღვარი და ისტორია */
const asyncHandler = require('express-async-handler');
const Brand = require('../models/Brand');
const InventoryMovement = require('../models/InventoryMovement');
const Product = require('../models/Product');
const { assertPermission, recordAudit, staffName } = require('../middleware/auth');
const { loadCategoryTree } = require('../services/categoryTree');
const { adjustStock, availableOf, disableTracking, displayName, isTracked, loadTarget, reservedOf, stockStatus, thresholdOf } = require('../services/inventory');
const { getStoreSettings } = require('../services/storeSettings');
const { ADJUSTMENTS, MAX_STOCK, MOVEMENTS, STOCK_STATUSES } = require('../constants/inventory');
const { sendCsv, csvDate } = require('../utils/csv');
const { escapeRegex, httpError, isId, text, toId } = require('../utils/helpers');
const { inTransaction } = require('../utils/transaction');

const SORTS = {
  name: { name: 1, label: 1, _id: 1 },
  sku: { sku: 1, _id: 1 },
  available: { tracked: -1, available: 1, _id: 1 },
  available_desc: { available: -1, _id: 1 },
  on_hand: { tracked: -1, onHand: 1, _id: 1 },
  on_hand_desc: { onHand: -1, _id: 1 },
  updated: { stockUpdatedAt: -1, _id: 1 },
};
const joined = (field) => ({
  $reduce: { input: '$variant.options', initialValue: '', in: { $concat: ['$$value', { $cond: [{ $eq: ['$$value', ''] }, '', ' / '] }, field] } },
});

/** ერთი სტრიქონი — ერთი გასაყიდი ერთეული: მარტივი პროდუქტი ან აქტიური ვარიანტი. მშობელი ცალკე არ ითვლება */
const itemsPipeline = async (query, storeThreshold) => {
  const match = {};
  const tree = await loadCategoryTree();
  if (query.category) match.category = { $in: tree.find(query.category) ? tree.descendants(tree.find(query.category)._id) : [] };
  if (isId(query.brand)) match.brand = toId(query.brand);
  if (isId(query.product)) match._id = toId(query.product);
  const words = text(query.search, 100).split(/\s+/).filter(Boolean).slice(0, 6).map((w) => ({ $regex: escapeRegex(w), $options: 'i' }));
  const sku = text(query.sku, 80);
  const own = (field, fallback) => ({ $cond: [{ $ifNull: ['$variant', false] }, `$variant.${field}`, fallback ?? `$${field}`] });
  return [
    { $match: match },
    {
      $project: {
        name: 1, nameEn: 1, slug: 1, sku: 1, image: 1, images: { $slice: ['$images', 1] }, category: 1, brand: 1, isActive: 1, stockQuantity: 1, reservedQuantity: 1, lowStockThreshold: 1, stockUpdatedAt: 1, inStock: 1,
        hasVariants: { $gt: [{ $size: { $ifNull: ['$variants', []] } }, 0] },
        variant: { $filter: { input: { $ifNull: ['$variants', []] }, as: 'v', cond: { $ne: ['$$v.isActive', false] } } },
      },
    },
    { $unwind: { path: '$variant', preserveNullAndEmptyArrays: true } },
    { $match: { $or: [{ hasVariants: false }, { variant: { $exists: true } }] } },
    {
      $project: {
        _id: { $concat: [{ $toString: '$_id' }, ':', { $ifNull: [{ $toString: '$variant._id' }, ''] }] },
        product: '$_id', variantId: { $ifNull: ['$variant._id', null] }, name: 1, nameEn: 1, slug: 1, category: 1, brand: 1, isActive: 1, productSku: '$sku',
        label: { $cond: [{ $ifNull: ['$variant', false] }, joined('$$this.value'), ''] },
        labelEn: { $cond: [{ $ifNull: ['$variant', false] }, joined({ $cond: [{ $gt: ['$$this.valueEn', ''] }, '$$this.valueEn', '$$this.value'] }), ''] },
        sku: { $ifNull: [own('sku'), ''] },
        image: { $ifNull: [{ $first: '$variant.images' }, { $cond: [{ $gt: ['$image', ''] }, '$image', { $first: '$images' }] }] },
        onHand: { $ifNull: [own('stockQuantity'), null] },
        reserved: { $ifNull: [own('reservedQuantity'), 0] },
        ownThreshold: { $ifNull: [own('lowStockThreshold'), null] },
        lowStockThreshold: { $ifNull: ['$variant.lowStockThreshold', { $ifNull: ['$lowStockThreshold', storeThreshold] }] },
        inStock: { $ne: [own('inStock'), false] },
        stockUpdatedAt: { $ifNull: [own('stockUpdatedAt'), null] },
      },
    },
    { $addFields: { tracked: { $ne: ['$onHand', null] }, available: { $cond: [{ $eq: ['$onHand', null] }, null, { $max: [0, { $subtract: ['$onHand', '$reserved'] }] }] } } },
    {
      $addFields: {
        status: {
          $switch: { branches: [{ case: { $not: ['$tracked'] }, then: 'not_tracked' }, { case: { $lte: ['$available', 0] }, then: 'out_of_stock' }, { case: { $lte: ['$available', '$lowStockThreshold'] }, then: 'low_stock' }], default: 'in_stock' },
        },
      },
    },
    ...(words.length ? [{ $match: { $and: words.map((re) => ({ $or: ['name', 'nameEn', 'label', 'labelEn', 'sku', 'productSku'].map((f) => ({ [f]: re })) })) } }] : []),
    ...(sku ? [{ $match: { $or: ['sku', 'productSku'].map((f) => ({ [f]: { $regex: escapeRegex(sku), $options: 'i' } })) } }] : []),
  ];
};
const statusStage = (status) => (Object.hasOwn(STOCK_STATUSES, String(status)) ? [{ $match: { status } }] : []);
const count = (condition) => ({ $sum: { $cond: [condition, 1, 0] } });
const statusCount = (status) => count({ $eq: ['$status', status] });
const SUMMARY = {
  $group: {
    _id: null, total: { $sum: 1 }, tracked: count('$tracked'), untracked: statusCount('not_tracked'),
    // დაბალი მარაგიც მარაგშია, ამიტომ in_stock ორივეს მოიცავს
    inStock: count({ $in: ['$status', ['in_stock', 'low_stock']] }), lowStock: statusCount('low_stock'), outOfStock: statusCount('out_of_stock'), available: { $sum: { $ifNull: ['$available', 0] } },
  },
};
const EMPTY_SUMMARY = { total: 0, tracked: 0, untracked: 0, inStock: 0, lowStock: 0, outOfStock: 0, available: 0 };
const summaryOf = ([row]) => {
  const { _id, ...rest } = row || EMPTY_SUMMARY;
  return rest;
};
/** მთავარი გვერდისთვის */
const inventorySummary = async () => summaryOf(await Product.aggregate([...(await itemsPipeline({}, (await getStoreSettings()).lowStockThreshold)), SUMMARY]));

const withNames = async (items) => {
  const tree = await loadCategoryTree();
  const brands = new Map((await Brand.find({ _id: { $in: items.map((i) => i.brand).filter(Boolean) } }).select('name nameEn').lean()).map((b) => [String(b._id), b]));
  const brief = (x) => (x ? { _id: x._id, name: x.name, nameEn: x.nameEn || '' } : null);
  return items.map((i) => ({ ...i, category: brief(tree.byId.get(String(i.category))), brand: brief(brands.get(String(i.brand))) }));
};

// @route GET /api/inventory-list?search=&sku=&category=&brand=&status=&product=&sort=&page=&limit= — inventory.view
const listInventory = asyncHandler(async (req, res) => {
  const { lowStockThreshold } = await getStoreSettings();
  const base = await itemsPipeline(req.query, lowStockThreshold);
  const filtered = [...base, ...statusStage(req.query.status)];
  const limit = Math.min(100, Math.max(1, Math.floor(Number(req.query.limit)) || 30));
  const page = Math.max(1, Math.floor(Number(req.query.page)) || 1);
  const sort = Object.hasOwn(SORTS, String(req.query.sort)) ? SORTS[req.query.sort] : SORTS.name;
  const [items, totals, summary] = await Promise.all([
    Product.aggregate([...filtered, { $sort: sort }, { $skip: (page - 1) * limit }, { $limit: limit }]).collation({ locale: 'en', strength: 2, numericOrdering: true }),
    Product.aggregate([...filtered, { $count: 'n' }]),
    Product.aggregate([...base, SUMMARY]), // სტატუსის ფილტრის გარეშე, რომ ბარათები ფილტრებადაც გამოდგეს
  ]);
  const total = totals[0]?.n || 0;
  res.json({ items: await withNames(items), total, page, pages: Math.max(1, Math.ceil(total / limit)), summary: summaryOf(summary), lowStockThreshold });
});

const EXPORT_COLUMNS = (tree, brands) => [
  ['Product ID', (i) => String(i.product)], ['Variant ID', (i) => (i.variantId ? String(i.variantId) : '')], ['SKU', (i) => i.sku], ['დასახელება', (i) => i.name], ['Name (EN)', (i) => i.nameEn], ['ვარიანტი', (i) => i.label],
  ['კატეგორია', (i) => tree.byId.get(String(i.category))?.name], ['ბრენდი', (i) => brands.get(String(i.brand))], ['აღრიცხვა', (i) => (i.tracked ? 'რაოდენობით' : 'მხოლოდ ხელმისაწვდომობა')],
  ['ფაქტობრივი', (i) => i.onHand], ['დაჯავშნილი', (i) => i.reserved], ['ხელმისაწვდომი', (i) => i.available], ['დაბალი მარაგის ზღვარი', (i) => i.lowStockThreshold],
  ['სტატუსი', (i) => STOCK_STATUSES[i.status].ka], ['ბოლო განახლება', (i) => csvDate(i.stockUpdatedAt)],
];
// @route GET /api/inventory-export (იგივე ფილტრები) — inventory.export
const exportInventory = asyncHandler(async (req, res) => {
  const [{ lowStockThreshold }, tree, brandList] = await Promise.all([getStoreSettings(), loadCategoryTree(), Brand.find().select('name').lean()]);
  const cursor = Product.aggregate([...(await itemsPipeline(req.query, lowStockThreshold)), ...statusStage(req.query.status), { $sort: SORTS.name }]).cursor();
  await sendCsv(res, { name: 'arigato_inventory', columns: EXPORT_COLUMNS(tree, new Map(brandList.map((b) => [String(b._id), b.name]))), cursor });
});

const itemResponse = async (product, variant) => {
  const item = variant || product;
  const { lowStockThreshold } = await getStoreSettings();
  const threshold = thresholdOf(item, product, lowStockThreshold);
  return { product: product._id, variantId: variant?._id || null, sku: item.sku || '', name: displayName(product, variant), tracked: isTracked(item), onHand: item.stockQuantity ?? null, reserved: reservedOf(item), available: availableOf(item), ownThreshold: item.lowStockThreshold ?? null, lowStockThreshold: threshold, status: stockStatus(item, threshold), stockUpdatedAt: item.stockUpdatedAt };
};
const targetOf = (req) => {
  const { variantId } = req.body;
  if (!isId(req.params.id) || (variantId && !isId(variantId))) throw httpError(404, 'პროდუქტი ვერ მოიძებნა');
  return { productId: req.params.id, variantId: variantId || null };
};
const integer = (value) => (value === '' || value === null || typeof value === 'boolean' ? NaN : Number(value));
const actorOf = (req) => ({ source: 'panel', staff: req.staff._id, staffName: staffName(req.staff) });
const quantities = (m) => ({ previous: { quantity: m.previousQuantity, reserved: m.previousReserved }, next: { quantity: m.newQuantity, reserved: m.newReserved } });

/** ერთი და იგივე მოთხოვნა ორჯერ (ორმაგი დაჭერა, ქსელის გამეორება) ერთხელ სრულდება */
const once = async (req, prefix, run) => {
  const key = /^[\w-]{16,64}$/.test(String(req.body.idempotencyKey || '')) ? `${prefix}:${req.staff._id}:${req.body.idempotencyKey}` : undefined;
  const previous = () => (key ? InventoryMovement.findOne({ idempotencyKey: key }).lean() : null);
  if (await previous()) return null;
  try {
    return await inTransaction((session) => run(session, key));
  } catch (err) {
    if (err.code === 11000 && (await previous())) return null;
    throw err;
  }
};
const respond = async (req, res, target, result, audit) => {
  if (result) res.locals.audit = audit(result);
  else recordAudit(req, req.staff, 'inventory-repeat', target.productId); // მეორედ არ შესრულდა
  const { product, variant } = result || (await loadTarget(target, null));
  res.json({ item: await itemResponse(product, variant), movement: result?.movement || null, repeated: !result });
};

// @desc  ხელით კორექტირება
// @route POST /api/inventory-adjust/:id   body: { variantId?, type, quantity, reason, comment?, expected?, idempotencyKey? }
//        expected — რა რაოდენობას ხედავდა თანამშრომელი; თუ ამასობაში შეიცვალა — 409
// @access inventory.adjust; საწყისი მარაგი აღრიცხვას რთავს — inventory.tracking.manage
const adjust = asyncHandler(async (req, res) => {
  const target = targetOf(req);
  const type = String(req.body.type || '');
  if (!Object.hasOwn(ADJUSTMENTS, type)) throw httpError(400, 'აირჩიეთ კორექტირების ტიპი', { code: 'STOCK_INVALID' });
  if (type === 'opening') assertPermission(req, 'inventory.tracking.manage');
  const reason = text(req.body.reason, 200);
  if (reason.length < 2) throw httpError(400, 'მიუთითეთ კორექტირების მიზეზი', { code: 'REASON_REQUIRED' });
  const change = { type, quantity: integer(req.body.quantity), expected: req.body.expected === undefined ? undefined : req.body.expected };
  const context = { ...actorOf(req), reason, comment: text(req.body.comment, 500) };
  const result = await once(req, 'adjust', (session, idempotencyKey) => adjustStock(target, change, { ...context, idempotencyKey }, session));
  await respond(req, res, target, result, ({ movement: m }) => ({ details: `${m.sku || m.name}: ${ADJUSTMENTS[type].ka} ${m.change > 0 ? '+' : ''}${m.change} (${reason})`, ...quantities(m) }));
});

// @desc  აღრიცხვის ჩართვა საწყისი რაოდენობით ან გამორთვა
// @route PUT /api/inventory-tracking-update/:id   body: { variantId?, enabled, quantity?, reason?, idempotencyKey? }
// @access inventory.tracking.manage
const updateTracking = asyncHandler(async (req, res) => {
  const target = targetOf(req);
  const enabled = req.body.enabled === true;
  const context = { ...actorOf(req), reason: text(req.body.reason, 200) || (enabled ? 'აღრიცხვის ჩართვა' : 'აღრიცხვის გამორთვა') };
  const result = await once(req, 'tracking', (session, idempotencyKey) =>
    enabled ? adjustStock(target, { type: 'opening', quantity: integer(req.body.quantity) }, { ...context, idempotencyKey }, session) : disableTracking(target, { ...context, idempotencyKey }, session));
  await respond(req, res, target, result, ({ movement: m }) => ({ details: `${m?.sku || m?.name || ''}: ${enabled ? 'აღრიცხვა ჩაირთო' : 'აღრიცხვა გამოირთო'}`, ...(m ? quantities(m) : {}) }));
});

const thresholdValue = (value) => {
  if (value === null || value === '') return null;
  const n = integer(value);
  if (!Number.isInteger(n) || n < 0 || n > MAX_STOCK) throw httpError(400, 'ზღვარი უნდა იყოს მთელი არაუარყოფითი რიცხვი', { code: 'STOCK_INVALID' });
  return n;
};
// @route PUT /api/inventory-threshold-update/:id   body: { variantId?, lowStockThreshold: number | null } — null: საერთო ზღვარი
// @access inventory.threshold.manage
const updateThreshold = asyncHandler(async (req, res) => {
  const target = targetOf(req);
  const next = thresholdValue(req.body.lowStockThreshold);
  const { product, variant, previous } = await inTransaction(async (session) => {
    const loaded = await loadTarget(target, session);
    const old = loaded.item.lowStockThreshold ?? null;
    loaded.item.lowStockThreshold = next;
    await loaded.product.save({ session, timestamps: false, validateModifiedOnly: true });
    return { ...loaded, previous: old };
  });
  res.locals.audit = { details: displayName(product, variant), previous: { lowStockThreshold: previous }, next: { lowStockThreshold: next } };
  res.json({ item: await itemResponse(product, variant) });
});
// @route PUT /api/inventory-settings-update   body: { lowStockThreshold } — მაღაზიის საერთო ზღვარი
const updateInventorySettings = asyncHandler(async (req, res) => {
  const next = thresholdValue(req.body.lowStockThreshold);
  if (next === null) throw httpError(400, 'მიუთითეთ ზღვარი', { code: 'STOCK_INVALID' });
  const settings = await getStoreSettings();
  const previous = settings.lowStockThreshold;
  settings.lowStockThreshold = next;
  await settings.save();
  res.locals.audit = { previous: { lowStockThreshold: previous }, next: { lowStockThreshold: next } };
  res.json({ lowStockThreshold: next });
});

// @route GET /api/inventory-movement-list?product=&variant=&sku=&type=&from=&to=&staff=&order=&batch=&page= — inventory.history.view; ისტორია მხოლოდ იკითხება
const listMovements = asyncHandler(async (req, res) => {
  const { query } = req;
  const filter = {};
  if (isId(query.product)) filter.product = query.product;
  if (isId(query.variant)) filter.variant = query.variant;
  if (isId(query.staff)) filter.staff = query.staff;
  if (isId(query.batch)) filter.importBatch = query.batch;
  if (Object.hasOwn(MOVEMENTS, String(query.type))) filter.type = query.type;
  const search = text(query.search, 100);
  if (search) filter.$or = ['sku', 'name'].map((f) => ({ [f]: { $regex: escapeRegex(search), $options: 'i' } }));
  const sku = text(query.sku, 80);
  if (sku) filter.sku = { $regex: escapeRegex(sku), $options: 'i' };
  const order = text(query.order, 60);
  if (order) Object.assign(filter, isId(order) ? { order } : { orderNumber: { $regex: escapeRegex(order), $options: 'i' } });
  const day = (value, time) => (/^\d{4}-\d{2}-\d{2}$/.test(String(value || '')) ? new Date(`${value}T${time}+04:00`) : null);
  const [from, to] = [day(query.from, '00:00:00.000'), day(query.to, '23:59:59.999')];
  if (from || to) filter.createdAt = { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) };

  const limit = Math.min(100, Math.max(1, Math.floor(Number(query.limit)) || 30));
  const page = Math.max(1, Math.floor(Number(query.page)) || 1);
  const [items, total, staff] = await Promise.all([
    InventoryMovement.find(filter).sort('-createdAt -_id').skip((page - 1) * limit).limit(limit).select('-idempotencyKey').lean(),
    InventoryMovement.countDocuments(filter),
    InventoryMovement.aggregate([{ $match: { staff: { $ne: null } } }, { $group: { _id: '$staff', name: { $last: '$staffName' } } }, { $sort: { name: 1 } }]),
  ]);
  res.json({ items, total, page, pages: Math.max(1, Math.ceil(total / limit)), staff });
});

module.exports = { listInventory, exportInventory, adjust, updateTracking, updateThreshold, updateInventorySettings, listMovements, inventorySummary };
