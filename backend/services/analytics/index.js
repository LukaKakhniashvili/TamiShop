const mongoose = require('mongoose');
const Order = require('../../models/Order');
const PaymentTransaction = require('../../models/PaymentTransaction');
const Product = require('../../models/Product');
const Refund = require('../../models/Refund');
const ReturnRequest = require('../../models/ReturnRequest');
const User = require('../../models/User');
const Brand = require('../../models/Brand');
const { PAYMENT_METHODS, PAYMENT_STATUSES } = require('../../constants/checkout');
const { ORDER_STATUSES } = require('../../constants/orderStatus');
const { loadCategoryTree } = require('../categoryTree');
const { RECEIVED } = require('../ledger');
const { httpError, isId, escapeRegex, text } = require('../../utils/helpers');
const { SOLD, PURCHASE, ITEMS_VALUE, DISCOUNT, PAID_VALUE, n, round } = require('./definitions');
const { bucketOf, buckets, within } = require('./range');

/* ანალიტიკის გამოთვლები. განმარტებები: definitions.js; პერიოდი: range.js. ყველაფერი იკითხება, არაფერი იწერება */
const OPTIONS = { maxTimeMS: 30000, allowDiskUse: true };
const HOUR = 60 * 60 * 1000;
const oid = (v) => new mongoose.Types.ObjectId(String(v));
const r2 = (v) => Math.round((v || 0) * 100) / 100;
const run = (Model, stages) => Model.aggregate(stages).option(OPTIONS);
const ratio = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : null);
const change = (now, before) => ({ value: now, previous: before, difference: r2(now - before), percent: before ? Math.round(((now - before) / Math.abs(before)) * 1000) / 10 : null });
const when = (cond, value) => ({ $sum: { $cond: [cond, value, 0] } });

/** 30 წამი: გვერდის რამდენიმე მოთხოვნა ერთსა და იმავე გამოთვლას იყენებს */
const CACHE_MS = process.env.NODE_ENV === 'test' ? 0 : 30 * 1000;
const cache = new Map();
const memo = (name, load) => (...args) => {
  if (!CACHE_MS) return load(...args);
  const key = `${name}:${JSON.stringify(args)}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;
  if (cache.size > 200) cache.clear();
  const value = load(...args);
  cache.set(key, { at: Date.now(), value });
  value.catch(() => cache.delete(key));
  return value;
};

const isSold = { $and: [{ $ne: ['$status', 'cancelled'] }, { $in: ['$payment.status', RECEIVED] }] };
/** შეკვეთაზე დაბრუნებული ნივთების თანხა; refundedTotal დუბლირებული გადახდის დაბრუნებას გამორიცხავს */
const refundedGoods = [
  { $lookup: { from: 'refunds', localField: '_id', foreignField: 'order', as: 'rf', pipeline: [{ $match: { status: 'completed' } }, { $project: { goods: { $subtract: ['$amountMinor', n('$deliveryMinor')] } } }] } },
  { $set: { goodsBack: { $min: [{ $divide: [{ $sum: '$rf.goods' }, 100] }, n('$refundedTotal')] } } },
];

/** შეკვეთების მაჩვენებლები დროის ინტერვალებით; მთლიანი პერიოდი მათი ჯამია */
const ORDER_KEYS = ['orders', 'orderValue', 'completed', 'pending', 'processing', 'cancelled', 'cancelledValue', 'returned', 'sold', 'soldValue', 'gross', 'discounts', 'exchangeCredit', 'refundedGoods', 'shipping', 'awaiting', 'awaitingValue'];
const orderTotals = (range, unit) =>
  run(Order, [
    { $match: { createdAt: within(range) } },
    { $set: { isSold, awaits: { $and: [{ $ne: ['$status', 'cancelled'] }, { $not: [{ $in: ['$payment.status', RECEIVED] }] }] }, itemsValue: ITEMS_VALUE, discount: DISCOUNT } },
    { $group: {
      _id: bucketOf('$createdAt', unit), orders: { $sum: 1 }, orderValue: { $sum: '$totalPrice' },
      completed: when({ $eq: ['$status', 'completed'] }, 1), pending: when({ $eq: ['$status', 'pending'] }, 1), processing: when({ $in: ['$status', ['processing', 'ready', 'shipped']] }, 1),
      cancelled: when({ $eq: ['$status', 'cancelled'] }, 1), cancelledValue: when({ $eq: ['$status', 'cancelled'] }, '$totalPrice'),
      returned: when({ $in: ['$returnStatus', ['returned', 'partially_returned']] }, 1),
      sold: when('$isSold', 1), soldValue: when('$isSold', '$totalPrice'), gross: when('$isSold', '$itemsValue'), discounts: when('$isSold', '$discount'), exchangeCredit: when('$isSold', n('$discounts.exchange')), shipping: when('$isSold', n('$delivery.cost')),
      awaiting: when('$awaits', 1), awaitingValue: when('$awaits', '$totalPrice'),
    } },
  ]);
/** დაბრუნება შეკვეთების მცირე ნაწილს აქვს: refunds მხოლოდ მათთვის იძებნება და არა ყოველ შეკვეთაზე */
const orderSeries = async (range, unit) => {
  const [rows, back] = await Promise.all([
    orderTotals(range, unit),
    run(Order, [{ $match: { ...SOLD, createdAt: within(range), refundedTotal: { $gt: 0 } } }, ...refundedGoods, { $group: { _id: bucketOf('$createdAt', unit), goods: { $sum: '$goodsBack' } } }]),
  ]);
  const goods = new Map(back.map((b) => [b._id, b.goods]));
  return rows.map((r) => ({ ...r, refundedGoods: goods.get(r._id) || 0 }));
};
const moneySeries = async (range, unit) => {
  const [received, refunded] = await Promise.all([
    run(PaymentTransaction, [{ $match: { kind: 'payment', status: { $in: RECEIVED }, paidAt: within(range) } }, { $group: { _id: bucketOf('$paidAt', unit), minor: { $sum: '$paidMinor' }, count: { $sum: 1 } } }]),
    run(Refund, [{ $match: { status: 'completed', completedAt: within(range) } }, { $group: { _id: bucketOf('$completedAt', unit), minor: { $sum: '$amountMinor' }, count: { $sum: 1 } } }]),
  ]);
  return { received: new Map(received.map((x) => [x._id, x])), refunded: new Map(refunded.map((x) => [x._id, x])) };
};
const derive = (row) => ({ ...row, net: r2(row.gross - row.discounts - row.exchangeCredit - row.refundedGoods), averageOrder: row.sold ? r2(row.soldValue / row.sold) : 0 });

/** ერთი პერიოდი: totals და წერტილები გრაფიკისთვის */
const salesPeriod = memo('sales', async (range, unit) => {
  const [orders, money] = await Promise.all([orderSeries(range, unit), moneySeries(range, unit)]);
  const byKey = new Map(orders.map((o) => [o._id, o]));
  const points = buckets(range, unit).map((date) => {
    const o = byKey.get(date) || {};
    return derive({ date, ...Object.fromEntries(ORDER_KEYS.map((k) => [k, r2(o[k])])), received: r2((money.received.get(date)?.minor || 0) / 100), refunded: r2((money.refunded.get(date)?.minor || 0) / 100) });
  });
  const totals = derive(Object.fromEntries([...ORDER_KEYS, 'received', 'refunded'].map((k) => [k, r2(points.reduce((s, p) => s + p[k], 0))])));
  return { totals, points };
});

const compare = (now, before) => Object.fromEntries(Object.keys(now).map((k) => [k, change(now[k], before[k])]));
const sales = async (range) => {
  const [current, previous] = await Promise.all([salesPeriod(range, range.unit), salesPeriod(range.previous, range.unit)]);
  return { totals: compare(current.totals, previous.totals), points: current.points, previousPoints: previous.points.map(({ date, net, orders, received }) => ({ date, net, orders, received })) };
};

const soldWithoutTransaction = async (filter) => {
  const ids = (await Order.find(filter).select('_id').lean()).map((o) => o._id);
  return ids.length - (await PaymentTransaction.distinct('order', { order: { $in: ids } })).length;
};
/** რა მონაცემი აკლია ამ პერიოდს: პანელი გაფრთხილებას აჩვენებს და რიცხვს არ იგონებს */
const limitations = memo('limits', async (range) => {
  const match = { createdAt: within(range) };
  const [withoutTransaction, uncollected, withoutCategory, sandbox] = await Promise.all([
    soldWithoutTransaction({ ...match, ...SOLD, 'payment.method': { $ne: 'exchange' } }),
    Order.countDocuments({ ...match, status: 'completed', 'payment.status': { $nin: RECEIVED } }),
    Order.countDocuments({ ...match, 'items.category': { $exists: false } }),
    PaymentTransaction.countDocuments({ status: { $in: RECEIVED }, mode: 'sandbox', paidAt: within(range) }),
  ]);
  return Object.entries({ PAID_WITHOUT_TRANSACTION: withoutTransaction, COMPLETED_UNPAID: uncollected, ITEMS_WITHOUT_CATEGORY: withoutCategory, SANDBOX_PAYMENTS: sandbox }).filter(([, count]) => count).map(([code, count]) => ({ code, count }));
});

const stockCounts = async () => {
  const { lowStockThreshold = 5 } = await require('../storeSettings').storeConfig();
  const available = { $subtract: ['$stockQuantity', n('$reservedQuantity')] };
  const [row] = await run(Product, [{ $match: { isActive: true } }, { $group: { _id: null, active: { $sum: 1 }, outOfStock: when({ $eq: ['$inStock', false] }, 1), lowStock: when({ $and: [{ $ne: ['$inStock', false] }, { $isNumber: '$stockQuantity' }, { $lte: [available, { $ifNull: ['$lowStockThreshold', lowStockThreshold] }] }] }, 1) } }]);
  return { active: row?.active || 0, outOfStock: row?.outOfStock || 0, lowStock: row?.lowStock || 0 };
};

// ---------------------------------------------------------------- კლიენტები
const buyerRows = (range) => [
  { $match: { ...PURCHASE, user: { $ne: null }, createdAt: { $lt: range.to } } },
  { $group: { _id: '$user', first: { $min: '$createdAt' }, last: { $max: '$createdAt' }, orders: { $sum: 1 }, value: { $sum: PAID_VALUE }, inOrders: when({ $gte: ['$createdAt', range.from] }, 1), inValue: when({ $gte: ['$createdAt', range.from] }, PAID_VALUE) } },
];
const customersPeriod = memo('customers', async (range) => {
  const { inactivityDays } = (await require('../storeSettings').storeConfig()).crm;
  const cutoff = new Date(range.to - inactivityDays * 24 * HOUR);
  const [row, registered, fresh, suspended] = await Promise.all([
    run(Order, [...buyerRows(range), { $group: { _id: null, everBought: { $sum: 1 }, repeat: when({ $gte: ['$orders', 2] }, 1), lifetime: { $sum: '$value' }, active: when({ $gt: ['$inOrders', 0] }, 1), firstTime: when({ $and: [{ $gt: ['$inOrders', 0] }, { $gte: ['$first', range.from] }] }, 1), orders: { $sum: '$inOrders' }, value: { $sum: '$inValue' }, returningValue: when({ $lt: ['$first', range.from] }, '$inValue'), inactive: when({ $lt: ['$last', cutoff] }, 1) } }]),
    User.countDocuments({ ...User.CUSTOMERS, createdAt: { $lt: range.to } }),
    User.countDocuments({ ...User.CUSTOMERS, createdAt: within(range) }),
    User.countDocuments({ ...User.CUSTOMERS, createdAt: { $lt: range.to }, isActive: false }),
  ]);
  const x = row[0] || {};
  const active = x.active || 0;
  return {
    registered, new: fresh, suspended, active, firstTime: x.firstTime || 0, returning: active - (x.firstTime || 0),
    repeatRate: ratio(x.repeat || 0, x.everBought || 0) || 0, averageValue: active ? r2(x.value / active) : 0, frequency: active ? Math.round((x.orders / active) * 100) / 100 : 0,
    returningShare: ratio(x.returningValue || 0, x.value || 0) || 0, lifetimeValue: x.everBought ? r2(x.lifetime / x.everBought) : 0,
    withoutPurchases: Math.max(0, registered - (x.everBought || 0)), inactive: x.inactive || 0,
  };
});
const newCustomerPoints = async (range) => {
  const rows = new Map((await run(User, [{ $match: { ...User.CUSTOMERS, createdAt: within(range) } }, { $group: { _id: bucketOf('$createdAt', range.unit), count: { $sum: 1 } } }])).map((x) => [x._id, x.count]));
  const buyers = await run(Order, [{ $match: { ...PURCHASE, user: { $ne: null }, createdAt: { $lt: range.to } } }, { $group: { _id: '$user', first: { $min: '$createdAt' }, dates: { $push: '$createdAt' } } }, { $unwind: '$dates' }, { $match: { dates: within(range) } }, { $group: { _id: { bucket: bucketOf('$dates', range.unit), user: '$_id' }, first: { $first: '$first' }, at: { $min: '$dates' } } }, { $group: { _id: '$_id.bucket', firstTime: when({ $eq: ['$first', '$at'] }, 1), returning: when({ $ne: ['$first', '$at'] }, 1) } }]);
  const byBucket = new Map(buyers.map((b) => [b._id, b]));
  return buckets(range, range.unit).map((date) => ({ date, new: rows.get(date) || 0, firstTime: byBucket.get(date)?.firstTime || 0, returning: byBucket.get(date)?.returning || 0 }));
};
const customers = async (range) => {
  const [current, previous, points] = await Promise.all([customersPeriod(range), customersPeriod(range.previous), newCustomerPoints(range)]);
  return { totals: compare(current, previous), points };
};
const TOP_SORTS = { value: 'inValue', orders: 'inOrders', lifetime: 'value', last: 'last' };
const topCustomers = async (range, { page, limit, sort = 'value' }) => {
  const field = TOP_SORTS[sort] || TOP_SORTS.value;
  const [result] = await run(Order, [...buyerRows(range), { $match: { inOrders: { $gt: 0 } } }, { $facet: { total: [{ $count: 'n' }], items: [{ $sort: { [field]: -1, _id: 1 } }, { $skip: (page - 1) * limit }, { $limit: limit }, { $lookup: { from: 'users', localField: '_id', foreignField: '_id', as: 'u', pipeline: [{ $project: { firstName: 1, lastName: 1, email: 1 } }] } }, { $project: { orders: '$inOrders', value: round('$inValue'), lifetimeOrders: '$orders', lifetimeValue: round('$value'), last: 1, u: { $first: '$u' } } }] } }]);
  return { items: result.items, total: result.total[0]?.n || 0 };
};

const overview = async (range) => {
  const [s, c, stock, limits] = await Promise.all([sales(range), customers(range), stockCounts(), limitations(range)]);
  return { sales: s, customers: c.totals, products: stock, limitations: limits };
};

// ---------------------------------------------------------------- შეკვეთები
const orders = async (range) => {
  const match = { $match: { createdAt: within(range) } };
  const [byStatus, byPayment, byHour, s, times] = await Promise.all([
    run(Order, [match, { $group: { _id: '$status', count: { $sum: 1 }, value: { $sum: '$totalPrice' } } }]),
    run(Order, [match, { $group: { _id: '$payment.status', count: { $sum: 1 }, value: { $sum: '$totalPrice' } } }]),
    run(Order, [match, { $group: { _id: { $hour: { date: '$createdAt', timezone: '+04:00' } }, count: { $sum: 1 } } }]),
    sales(range),
    run(Order, [match, { $match: { status: { $ne: 'cancelled' } } }, { $group: { _id: null, lines: { $avg: { $size: '$items' } }, units: { $avg: { $sum: '$items.quantity' } } } }]),
  ]);
  const cancelReasons = await run(Order, [match, { $match: { status: 'cancelled' } }, { $set: { h: { $last: { $filter: { input: { $ifNull: ['$statusHistory', []] }, as: 'h', cond: { $eq: ['$$h.status', 'cancelled'] } } } } } }, { $group: { _id: { $ifNull: ['$h.actor', 'unknown'] }, count: { $sum: 1 } } }]);
  const list = (rows, order) => rows.map((r) => ({ key: r._id || 'unknown', count: r.count, value: r2(r.value) })).sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
  const hours = new Map(byHour.map((h) => [h._id, h.count]));
  const { orders: total, sold, completed, pending, processing, cancelled, returned, awaiting, averageOrder } = s.totals;
  return { totals: { orders: total, sold, completed, pending, processing, cancelled, returned, awaiting, averageOrder }, points: s.points.map(({ date, orders: count, completed: done, cancelled: off, averageOrder: avg }) => ({ date, orders: count, completed: done, cancelled: off, averageOrder: avg })), byStatus: list(byStatus, ORDER_STATUSES), byPayment: list(byPayment, PAYMENT_STATUSES), byHour: Array.from({ length: 24 }, (_, hour) => ({ hour, count: hours.get(hour) || 0 })), cancelledBy: cancelReasons.map((c) => ({ key: c._id, count: c.count })), averageLines: r2(times[0]?.lines), averageUnits: r2(times[0]?.units) };
};

// ---------------------------------------------------------------- პროდუქტები, კატეგორიები, ბრენდები
const DIMENSIONS = ['product', 'variant', 'category', 'brand'];
const PRODUCT_SORTS = ['net', 'gross', 'quantity', 'orders', 'discount', 'refundedQuantity', 'cancelledQuantity'];
/**
 * შეკვეთის ხაზები: ღირებულება შეკვეთის ფასით, ფასდაკლება — საკუთარი წილი ან პროპორციულად. კატეგორია და ბრენდი შეკვეთაშია;
 * products იძებნება მხოლოდ მაშინ, როცა საჭიროა და პერიოდში ძველი, მათ გარეშე შენახული ხაზი არის.
 */
const lineStages = async (range, q, extra = {}) => {
  const orderMatch = { createdAt: within(range) };
  if (q.orderStatus) {
    if (!ORDER_STATUSES.includes(String(q.orderStatus))) throw httpError(400, 'არასწორი სტატუსი');
    orderMatch.status = String(q.orderStatus);
  }
  if (q.paymentStatus) {
    if (!PAYMENT_STATUSES.includes(String(q.paymentStatus))) throw httpError(400, 'არასწორი სტატუსი');
    orderMatch['payment.status'] = String(q.paymentStatus);
  }
  const line = {};
  if (q.product) line['items.product'] = isId(String(q.product)) ? oid(q.product) : null;
  const sku = text(q.sku, 60);
  if (sku) line['items.sku'] = { $regex: `^${escapeRegex(sku)}`, $options: 'i' };
  const after = {};
  const needed = ['category', 'brand'].filter((f) => q[f] || q.dimension === f);
  const lookUp = needed.length > 0 && Boolean(await Order.exists({ $and: [orderMatch, { $or: needed.map((f) => ({ items: { $elemMatch: { [f]: null } } })) }] }));
  if (q.category) after.category = { $in: isId(String(q.category)) ? (await loadCategoryTree()).descendants(String(q.category)) : [] };
  if (q.brand) after.brand = isId(String(q.brand)) ? oid(q.brand) : null;
  return [
    { $match: { ...orderMatch, ...extra } },
    { $sort: { createdAt: 1 } }, // ინდექსით; დასახელება ბოლო შეკვეთიდან
    ...(Object.keys(line).length ? [{ $match: line }] : []),
    { $set: { isSold, itemsValue: ITEMS_VALUE, discountTotal: DISCOUNT } },
    { $unwind: { path: '$items', includeArrayIndex: 'line' } },
    ...(Object.keys(line).length ? [{ $match: line }] : []),
    ...(lookUp ? [{ $lookup: { from: 'products', localField: 'items.product', foreignField: '_id', as: 'p', pipeline: [{ $project: { category: 1, brand: 1 } }] } }, { $set: { p: { $first: '$p' } } }] : []),
    { $set: { value: { $multiply: ['$items.price', '$items.quantity'] } } },
    { $set: { category: { $ifNull: ['$items.category', '$p.category'] }, brand: { $ifNull: ['$items.brand', '$p.brand'] }, discount: { $ifNull: ['$items.discount', { $cond: [{ $gt: ['$itemsValue', 0] }, { $multiply: ['$discountTotal', { $divide: ['$value', '$itemsValue'] }] }, 0] }] } } },
    ...(Object.keys(after).length ? [{ $match: after }] : []),
  ];
};
const LINE_KEYS = { product: '$items.product', variant: { product: '$items.product', variant: '$items.variantId' }, category: '$category', brand: '$brand' };
const groupLines = (dimension) => {
  return [
    { $group: { _id: LINE_KEYS[dimension], name: { $last: '$items.name' }, nameEn: { $last: '$items.nameEn' }, variantLabel: { $last: '$items.variantLabel' }, variantLabelEn: { $last: '$items.variantLabelEn' }, sku: { $last: '$items.sku' }, orderIds: { $addToSet: { $cond: ['$isSold', '$_id', null] } }, quantity: when('$isSold', '$items.quantity'), gross: when('$isSold', '$value'), discount: when('$isSold', '$discount'), cancelledQuantity: when({ $eq: ['$status', 'cancelled'] }, '$items.quantity') } },
    { $set: { orders: { $size: { $setDifference: ['$orderIds', [null]] } } } }, { $unset: 'orderIds' },
  ];
};
/** დაბრუნებული ნივთები იმავე ჯგუფებით; მხოლოდ ის შეკვეთები, რომლებსაც დასრულებული დაბრუნება აქვს */
const refundedLines = async (range, q, dimension) => {
  const ids = await Refund.distinct('order', { status: 'completed', createdAt: { $gte: range.from }, 'items.0': { $exists: true } });
  if (!ids.length) return [];
  return run(Order, [
    ...(await lineStages(range, q, { _id: { $in: ids } })), { $match: { isSold: true } },
    { $lookup: { from: 'refunds', localField: '_id', foreignField: 'order', as: 'back', let: { line: { $toInt: '$line' } }, pipeline: [{ $match: { status: 'completed' } }, { $unwind: '$items' }, { $match: { $expr: { $eq: ['$items.line', '$$line'] } } }, { $project: { quantity: '$items.quantity', minor: '$items.amountMinor' } }] } },
    { $group: { _id: LINE_KEYS[dimension], quantity: { $sum: { $sum: '$back.quantity' } }, minor: { $sum: { $sum: '$back.minor' } } } },
  ]);
};
const lineRows = async (range, q, dimension) => {
  const scope = { ...q, dimension };
  const [rows, back] = await Promise.all([lineStages(range, scope).then((stages) => run(Order, [...stages, ...groupLines(dimension)])), refundedLines(range, scope, dimension)]);
  const keyOf = (id) => (dimension === 'variant' ? `${id?.product}/${id?.variant || ''}` : String(id || ''));
  const refunds = new Map(back.map((b) => [keyOf(b._id), b]));
  return rows.map((row) => {
    const b = refunds.get(keyOf(row._id));
    const refunded = (b?.minor || 0) / 100;
    return { ...row, refundedQuantity: b?.quantity || 0, gross: r2(row.gross), discount: r2(row.discount), refunded: r2(refunded), net: r2(row.gross - row.discount - refunded) };
  });
};
/** კატეგორია მშობლების ჩათვლით: მთავარი კატეგორიის ჯამი ქვეკატეგორიებს მოიცავს */
const rollUp = (rows, tree, parent) => {
  const result = new Map();
  for (const row of rows) {
    const path = row._id ? tree.path(row._id) : [];
    const index = parent ? path.findIndex((c) => String(c._id) === String(parent)) + 1 : 0;
    const node = path[index] || path.at(-1);
    const key = String(node?._id || '');
    const sum = result.get(key) || { _id: node?._id || null, name: node?.name || '', nameEn: node?.nameEn || '', hasChildren: Boolean(node && tree.childrenOf(node._id).length && String(node._id) !== String(parent)) };
    for (const f of ['quantity', 'gross', 'discount', 'refundedQuantity', 'refunded', 'cancelledQuantity', 'orders', 'net']) sum[f] = r2((sum[f] || 0) + row[f]);
    result.set(key, sum);
  }
  return [...result.values()];
};
const products = async (range, q, { page, limit }) => {
  const dimension = DIMENSIONS.includes(q.dimension) ? q.dimension : 'product';
  const sort = PRODUCT_SORTS.includes(q.sort) ? q.sort : 'net';
  const direction = q.direction === 'asc' ? 1 : -1;
  let rows = await lineRows(range, q, dimension);
  if (dimension === 'category') rows = rollUp(rows, await loadCategoryTree(), isId(String(q.category || '')) ? q.category : null);
  if (dimension === 'brand') {
    const names = new Map((await Brand.find({ _id: { $in: rows.map((r) => r._id).filter(Boolean) } }).select('name').lean()).map((b) => [String(b._id), b]));
    rows = rows.map((r) => ({ ...r, name: names.get(String(r._id))?.name || '', nameEn: '' }));
  }
  const totals = Object.fromEntries(['quantity', 'gross', 'discount', 'refundedQuantity', 'refunded', 'cancelledQuantity', 'net'].map((k) => [k, r2(rows.reduce((s, x) => s + x[k], 0))]));
  const search = text(q.search, 100).toLowerCase();
  if (search) rows = rows.filter((x) => [x.name, x.nameEn, x.sku].some((v) => String(v || '').toLowerCase().includes(search)));
  rows.sort((a, b) => direction * (a[sort] - b[sort]) || String(a.name).localeCompare(String(b.name), 'ka'));
  const items = rows.slice((page - 1) * limit, page * limit).map(({ _id, ...x }) => ({ id: String(_id?.product || _id || ''), variantId: _id?.variant ? String(_id.variant) : null, ...x, share: ratio(x.net, totals.net), averagePrice: x.quantity ? r2(x.gross / x.quantity) : 0 }));
  if (['product', 'variant'].includes(dimension)) {
    const stock = new Map((await Product.find({ _id: { $in: items.map((i) => i.id).filter(isId) } }).select('isActive inStock stockQuantity reservedQuantity variants._id variants.stockQuantity variants.reservedQuantity variants.inStock').lean()).map((p) => [String(p._id), p]));
    for (const i of items) {
      const p = stock.get(i.id);
      const target = i.variantId ? p?.variants.find((v) => String(v._id) === i.variantId) : p;
      i.stock = !target ? { status: 'deleted' } : { status: p.isActive === false ? 'inactive' : target.inStock === false || target.stockQuantity === 0 ? 'out_of_stock' : 'available', available: typeof target.stockQuantity === 'number' ? Math.max(0, target.stockQuantity - (target.reservedQuantity || 0)) : null };
    }
  }
  return { dimension, sort, totals, items, total: rows.length };
};
/** აქტიური პროდუქტები, რომლებიც პერიოდში არ გაყიდულა */
const unsold = async (range, { page, limit }) => {
  const sold = await Order.distinct('items.product', { ...SOLD, createdAt: within(range) });
  const filter = { isActive: true, _id: { $nin: sold } };
  const [items, total] = await Promise.all([Product.find(filter).select('name nameEn sku price inStock stockQuantity createdAt').sort('createdAt _id').skip((page - 1) * limit).limit(limit).lean(), Product.countDocuments(filter)]);
  return { items, total };
};

// ---------------------------------------------------------------- გადახდები
const payments = async (range) => {
  const match = { $match: { kind: 'payment', createdAt: within(range) } };
  const [byMethod, points, refunds, failures, exceptions] = await Promise.all([
    run(PaymentTransaction, [match, { $group: { _id: { method: '$method', provider: '$provider', status: '$status' }, count: { $sum: 1 }, expected: { $sum: '$expectedMinor' }, paid: { $sum: '$paidMinor' } } }]),
    moneySeries(range, range.unit),
    run(Refund, [{ $match: { createdAt: within(range) } }, { $group: { _id: { status: '$status', channel: '$channel' }, count: { $sum: 1 }, minor: { $sum: '$amountMinor' } } }]),
    run(PaymentTransaction, [match, { $match: { status: { $in: ['failed', 'cancelled', 'expired'] } } }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
    PaymentTransaction.countDocuments({ 'exception.at': { $exists: true }, 'exception.resolvedAt': null }),
  ]);
  const methods = new Map();
  for (const { _id, count, expected, paid } of byMethod) {
    const key = `${_id.method}/${_id.provider || ''}`;
    const m = methods.get(key) || { method: _id.method, provider: _id.provider || null, label: PAYMENT_METHODS[_id.method]?.label || _id.method, attempts: 0, paid: 0, pending: 0, failed: 0, cancelled: 0, expired: 0, paidAmount: 0, pendingAmount: 0 };
    m.attempts += count;
    if (RECEIVED.includes(_id.status)) { m.paid += count; m.paidAmount = r2(m.paidAmount + paid / 100); }
    else if (['pending', 'processing'].includes(_id.status)) { m.pending += count; m.pendingAmount = r2(m.pendingAmount + expected / 100); }
    else m[_id.status] += count;
    methods.set(key, m);
  }
  const list = [...methods.values()].map((m) => ({ ...m, successRate: ratio(m.paid, m.attempts - m.pending) })).sort((a, b) => b.paidAmount - a.paidAmount);
  const sum = (k) => r2(list.reduce((s, m) => s + m[k], 0));
  const totals = Object.fromEntries(['attempts', 'paid', 'pending', 'failed', 'cancelled', 'expired', 'paidAmount', 'pendingAmount'].map((k) => [k, sum(k)]));
  return {
    totals: { ...totals, successRate: ratio(totals.paid, totals.attempts - totals.pending), openExceptions: exceptions }, methods: list,
    points: buckets(range, range.unit).map((date) => ({ date, received: r2((points.received.get(date)?.minor || 0) / 100), refunded: r2((points.refunded.get(date)?.minor || 0) / 100) })),
    refunds: refunds.map((x) => ({ ...x._id, count: x.count, amount: r2(x.minor / 100) })), failures: failures.map((f) => ({ key: f._id, count: f.count })),
  };
};

// ---------------------------------------------------------------- მიწოდება
const delivery = async (range) => {
  const hours = (to, from) => ({ $cond: [{ $and: [{ $eq: [{ $type: to }, 'date'] }, { $eq: [{ $type: from }, 'date'] }, { $gte: [to, from] }] }, { $divide: [{ $subtract: [to, from] }, HOUR] }, null] });
  const base = [{ $match: { createdAt: within(range), status: { $ne: 'cancelled' } } }, { $set: { ship: hours('$fulfillment.dispatchedAt', '$createdAt'), arrive: hours('$fulfillment.deliveredAt', '$fulfillment.dispatchedAt') } }];
  const group = (id, extra = {}) => ({ $group: { _id: id, orders: { $sum: 1 }, value: { $sum: '$totalPrice' }, fees: { $sum: n('$delivery.cost') }, free: when({ $eq: [n('$delivery.cost'), 0] }, 1), delivered: when({ $eq: ['$status', 'completed'] }, 1), fulfillmentHours: { $avg: '$ship' }, fulfillmentSample: when({ $ne: ['$ship', null] }, 1), deliveryHours: { $avg: '$arrive' }, deliverySample: when({ $ne: ['$arrive', null] }, 1), ...extra } });
  const place = (field, en) => [...base, { $match: { 'delivery.type': { $ne: 'pickup' } } }, group(field, { nameEn: { $last: en } }), { $sort: { orders: -1, _id: 1 } }, { $limit: 100 }];
  const [totals, methods, cities, regions, pickups] = await Promise.all([
    run(Order, [...base, group(null, { pickup: when({ $eq: ['$delivery.type', 'pickup'] }, 1) })]),
    run(Order, [...base, group({ $ifNull: ['$delivery.method', 'unknown'] }, { name: { $last: '$delivery.label' }, nameEn: { $last: '$delivery.labelEn' }, type: { $last: '$delivery.type' } }), { $sort: { orders: -1 } }]),
    run(Order, place('$customerInfo.address.city', '$customerInfo.address.cityEn')),
    run(Order, place('$customerInfo.address.region', '$customerInfo.address.regionEn')),
    run(Order, [...base, { $match: { 'delivery.type': 'pickup' } }, group('$delivery.pickup.name', { nameEn: { $last: '$delivery.pickup.nameEn' } }), { $sort: { orders: -1 } }]),
  ]);
  const clean = ({ _id, fulfillmentHours, deliveryHours, ...x }) => ({ key: _id || '', name: x.name || _id || '', ...x, value: r2(x.value), fees: r2(x.fees), fulfillmentHours: x.fulfillmentSample ? Math.round(fulfillmentHours * 10) / 10 : null, deliveryHours: x.deliverySample ? Math.round(deliveryHours * 10) / 10 : null });
  const all = totals[0] ? clean(totals[0]) : { orders: 0, value: 0, fees: 0, free: 0, delivered: 0, pickup: 0, fulfillmentHours: null, fulfillmentSample: 0, deliveryHours: null, deliverySample: 0 };
  return { totals: all, methods: methods.map(clean), cities: cities.map(clean), regions: regions.map(clean), pickups: pickups.map(clean) };
};

// ---------------------------------------------------------------- დაბრუნებები
const returns = async (range) => {
  const match = { $match: { createdAt: within(range) } };
  const ACCEPTED = { $not: [{ $in: ['$status', ['rejected', 'cancelled']] }] };
  const [totals, byStatus, reasons, items, refunds, sold, points] = await Promise.all([
    run(ReturnRequest, [match, { $group: { _id: null, requests: { $sum: 1 }, exchanges: when({ $eq: ['$type', 'exchange'] }, 1), completed: when({ $eq: ['$status', 'completed'] }, 1), rejected: when({ $eq: ['$status', 'rejected'] }, 1), units: { $sum: { $sum: '$items.quantity' } }, value: { $sum: { $sum: '$items.valueMinor' } } } }]),
    run(ReturnRequest, [match, { $group: { _id: '$status', count: { $sum: 1 } } }]),
    run(ReturnRequest, [match, { $group: { _id: '$reason.id', name: { $last: '$reason.name' }, nameEn: { $last: '$reason.nameEn' }, count: { $sum: 1 } } }, { $sort: { count: -1 } }, { $limit: 20 }]),
    run(ReturnRequest, [match, { $match: { $expr: ACCEPTED } }, { $unwind: '$items' }, { $group: { _id: '$items.product', name: { $last: '$items.name' }, nameEn: { $last: '$items.nameEn' }, sku: { $last: '$items.sku' }, quantity: { $sum: '$items.quantity' }, minor: { $sum: '$items.valueMinor' } } }, { $sort: { quantity: -1, _id: 1 } }]),
    run(Refund, [{ $match: { status: 'completed', completedAt: within(range) } }, { $group: { _id: null, count: { $sum: 1 }, minor: { $sum: '$amountMinor' } } }]),
    run(Order, [{ $match: { ...SOLD, createdAt: within(range) } }, { $unwind: '$items' }, { $group: { _id: '$items.product', quantity: { $sum: '$items.quantity' }, category: { $last: '$items.category' } } }]),
    run(ReturnRequest, [match, { $group: { _id: bucketOf('$createdAt', range.unit), count: { $sum: 1 } } }]),
  ]);
  const tree = await loadCategoryTree();
  const soldBy = new Map(sold.map((s) => [String(s._id), s]));
  const categoryOf = new Map(sold.map((s) => [String(s._id), s.category]));
  const missing = [...sold, ...items].filter((i) => !categoryOf.get(String(i._id))).map((i) => i._id);
  for (const p of await Product.find({ _id: { $in: missing } }).select('category').lean()) categoryOf.set(String(p._id), p.category);
  const categories = new Map();
  const add = (id, field, quantity) => {
    const top = id ? tree.path(id)[0] : null;
    const key = String(top?._id || '');
    const c = categories.get(key) || { id: key, name: top?.name || '', nameEn: top?.nameEn || '', sold: 0, returned: 0 };
    c[field] += quantity;
    categories.set(key, c);
  };
  sold.forEach((s) => add(categoryOf.get(String(s._id)), 'sold', s.quantity));
  items.forEach((i) => add(categoryOf.get(String(i._id)), 'returned', i.quantity));
  const t = totals[0] || {};
  const soldUnits = sold.reduce((s, x) => s + x.quantity, 0);
  const returnedUnits = items.reduce((s, x) => s + x.quantity, 0);
  const byDate = new Map(points.map((p) => [p._id, p.count]));
  return {
    totals: { requests: t.requests || 0, exchanges: t.exchanges || 0, completed: t.completed || 0, rejected: t.rejected || 0, units: t.units || 0, value: r2((t.value || 0) / 100), refunds: refunds[0]?.count || 0, refunded: r2((refunds[0]?.minor || 0) / 100), rate: ratio(returnedUnits, soldUnits) },
    points: buckets(range, range.unit).map((date) => ({ date, requests: byDate.get(date) || 0 })),
    byStatus: byStatus.map((s) => ({ key: s._id, count: s.count })), reasons: reasons.map(({ _id, ...x }) => ({ key: String(_id || ''), ...x })),
    products: items.slice(0, 50).map((i) => ({ id: String(i._id), name: i.name, nameEn: i.nameEn, sku: i.sku, returned: i.quantity, value: r2(i.minor / 100), sold: soldBy.get(String(i._id))?.quantity || 0, rate: ratio(i.quantity, soldBy.get(String(i._id))?.quantity || 0) })),
    categories: [...categories.values()].filter((c) => c.returned).map((c) => ({ ...c, rate: ratio(c.returned, c.sold) })).sort((a, b) => b.returned - a.returned || b.sold - a.sold || a.id.localeCompare(b.id)),
  };
};

module.exports = { DIMENSIONS, overview, sales, orders, products, unsold, customers, topCustomers, buyerRows, payments, delivery, returns, limitations, stockCounts, lineStages, groupLines };
