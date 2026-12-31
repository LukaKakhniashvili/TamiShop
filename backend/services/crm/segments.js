const mongoose = require('mongoose');
const Brand = require('../../models/Brand');
const CustomerSegment = require('../../models/CustomerSegment');
const CustomerTag = require('../../models/CustomerTag');
const Product = require('../../models/Product');
const User = require('../../models/User');
const { loadCategoryTree } = require('../categoryTree');
const { KEYS } = require('../marketing/consent');
const { PURCHASE, PAID_VALUE, round } = require('../analytics/definitions');
const { httpError, isId, text } = require('../../utils/helpers');

/*
 * სეგმენტის წესები. მოთხოვნიდან მხოლოდ ველის სახელი, ოპერატორი და მნიშვნელობა მიიღება და სამივე ამ სიით მოწმდება:
 * ბაზის ოპერატორი ან კოდი წესში ვერ მოხვდება.
 */
const DAY = 24 * 60 * 60 * 1000;
const MAX_RULES = 10;
const MAX_VALUES = 50;
const NUMBER = ['gte', 'lte'];
const LIST = ['in', 'not_in'];
const FIELDS = {
  registeredAt: { type: 'date', ops: ['after', 'before'], ka: 'რეგისტრაციის თარიღი', en: 'Registration date' },
  registeredDays: { type: 'number', ops: NUMBER, ka: 'დღე რეგისტრაციიდან', en: 'Days since registration' },
  orderCount: { type: 'number', ops: [...NUMBER, 'eq'], orders: true, ka: 'შესყიდვების რაოდენობა', en: 'Number of purchases' },
  totalValue: { type: 'number', ops: NUMBER, orders: true, ka: 'შესყიდვების თანხა (₾)', en: 'Purchase value (GEL)' },
  averageValue: { type: 'number', ops: NUMBER, orders: true, ka: 'საშუალო შეკვეთა (₾)', en: 'Average order value (GEL)' },
  lastPurchaseDays: { type: 'number', ops: NUMBER, orders: true, ka: 'დღე ბოლო შესყიდვიდან', en: 'Days since last purchase' },
  purchaseInterval: { type: 'number', ops: NUMBER, orders: true, ka: 'საშუალო დღე შესყიდვებს შორის', en: 'Average days between purchases' },
  category: { type: 'category', ops: LIST, orders: true, ka: 'შეძენილი კატეგორია', en: 'Purchased category' },
  brand: { type: 'brand', ops: LIST, orders: true, ka: 'შეძენილი ბრენდი', en: 'Purchased brand' },
  tag: { type: 'tag', ops: LIST, ka: 'ჭდე', en: 'Tag' },
  status: { type: 'status', ops: ['eq'], ka: 'ანგარიშის სტატუსი', en: 'Account status' },
  consent: { type: 'consent', ops: ['in', 'not_in'], ka: 'მარკეტინგული თანხმობა', en: 'Marketing consent' },
  city: { type: 'text', ops: LIST, orders: true, ka: 'ქალაქი', en: 'City' },
  region: { type: 'text', ops: LIST, orders: true, ka: 'რეგიონი', en: 'Region' },
};
const invalid = (message, details) => httpError(400, message, { code: 'SEGMENT_INVALID', ...details });

const cleanRules = async (rules) => {
  if (!Array.isArray(rules) || !rules.length) throw invalid('დაამატეთ მინიმუმ ერთი წესი');
  if (rules.length > MAX_RULES) throw invalid(`დასაშვებია მაქსიმუმ ${MAX_RULES} წესი`);
  const result = [];
  for (const [index, rule] of rules.entries()) {
    const field = Object.hasOwn(FIELDS, String(rule?.field)) ? FIELDS[rule.field] : null;
    const bad = () => invalid(`წესი ${index + 1}: მნიშვნელობა არასწორია`, { rule: index });
    if (!field || !field.ops.includes(rule.op)) throw bad();
    let value;
    if (field.type === 'number') {
      value = Number(rule.value);
      if (rule.value === '' || rule.value === null || !Number.isFinite(value) || value < 0 || value > 1e9) throw bad();
    } else if (field.type === 'date') {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(rule.value)) || Number.isNaN(Date.parse(rule.value))) throw bad();
      value = String(rule.value);
    } else if (field.type === 'status') {
      value = String(rule.value);
      if (!['active', 'inactive'].includes(value)) throw bad();
    } else {
      value = [...new Set((Array.isArray(rule.value) ? rule.value : [rule.value]).map((v) => text(v, 100)).filter(Boolean))];
      if (!value.length || value.length > MAX_VALUES) throw bad();
      if (field.type === 'consent' && value.some((v) => !KEYS.includes(v))) throw bad();
      const Model = { category: mongoose.model('Category'), brand: Brand, tag: CustomerTag }[field.type];
      if (Model && (value.some((v) => !isId(v)) || (await Model.countDocuments({ _id: { $in: value } })) !== value.length)) throw bad();
    }
    result.push({ field: rule.field, op: rule.op, value });
  }
  return result;
};

const oid = (v) => new mongoose.Types.ObjectId(String(v));
const compare = (field, op, value) => ({ [field]: { [`$${op}`]: value } });
const negate = (op, condition) => (op === 'not_in' ? { $nor: [condition] } : condition);

const conditionOf = async ({ field, op, value }, now) => {
  switch (field) {
    case 'registeredAt': {
      const at = new Date(`${value}T00:00:00.000+04:00`);
      return { createdAt: op === 'after' ? { $gte: at } : { $lt: at } };
    }
    // „მინიმუმ 30 დღე" — თარიღი 30 დღის წინ ან უფრო ადრე
    case 'registeredDays': return { createdAt: { [op === 'gte' ? '$lte' : '$gte']: new Date(now - value * DAY) } };
    case 'lastPurchaseDays': return { 'm.last': { [op === 'gte' ? '$lte' : '$gte']: new Date(now - value * DAY), $ne: null } };
    case 'orderCount': return compare('m.count', op, value);
    case 'totalValue': return compare('m.value', op, value);
    case 'averageValue': return { $and: [{ 'm.count': { $gt: 0 } }, compare('m.average', op, value)] };
    case 'purchaseInterval': return { $and: [{ 'm.count': { $gte: 2 } }, compare('m.interval', op, value)] };
    case 'category': {
      const tree = await loadCategoryTree();
      const ids = value.flatMap((id) => tree.descendants(id));
      const products = await Product.find({ category: { $in: ids } }).distinct('_id');
      return negate(op, { $or: [{ 'orders.items': { $elemMatch: { category: { $in: ids } } } }, { 'orders.items': { $elemMatch: { category: null, product: { $in: products } } } }] });
    }
    case 'brand': {
      const ids = value.map(oid);
      const products = await Product.find({ brand: { $in: ids } }).distinct('_id');
      return negate(op, { $or: [{ 'orders.items': { $elemMatch: { brand: { $in: ids } } } }, { 'orders.items': { $elemMatch: { brand: null, product: { $in: products } } } }] });
    }
    case 'tag': return negate(op, { 'crm.tags': { $in: value.map(oid) } });
    case 'status': return { isActive: value === 'active' ? { $ne: false } : false };
    case 'consent': return op === 'in' ? { $and: value.map((k) => ({ [`marketingConsent.${k}.granted`]: true })) } : { $and: value.map((k) => ({ [`marketingConsent.${k}.granted`]: { $ne: true } })) };
    case 'city': return negate(op, { $or: [{ 'addresses.city': { $in: value } }, { 'address.city': { $in: value } }, { 'orders.city': { $in: value } }] });
    case 'region': return negate(op, { $or: [{ 'addresses.region': { $in: value } }, { 'orders.region': { $in: value } }] });
    default: throw invalid('უცნობი წესი');
  }
};

/** კლიენტის შესყიდვების შეჯამება aggregation-ში: m.count, m.value, m.average, m.first, m.last, m.interval (დღე) */
const metricStages = ({ items = false } = {}) => [
  { $lookup: { from: 'orders', let: { u: '$_id' }, as: 'orders', pipeline: [{ $match: { $expr: { $eq: ['$user', '$$u'] }, ...PURCHASE } }, { $project: { createdAt: 1, value: PAID_VALUE, city: '$customerInfo.address.city', region: '$customerInfo.address.region', ...(items ? { 'items.product': 1, 'items.category': 1, 'items.brand': 1 } : {}) } }] } },
  { $set: { m: { count: { $size: '$orders' }, value: round({ $sum: '$orders.value' }), first: { $min: '$orders.createdAt' }, last: { $max: '$orders.createdAt' } } } },
  { $set: { 'm.average': { $cond: ['$m.count', round({ $divide: ['$m.value', '$m.count'] }), 0] }, 'm.interval': { $cond: [{ $gt: ['$m.count', 1] }, { $round: [{ $divide: [{ $subtract: ['$m.last', '$m.first'] }, { $multiply: [DAY, { $subtract: ['$m.count', 1] }] }] }, 1] }, null] } } },
];
// შეკვეთები მომხმარებელზე ჩაშენებულია მასივად: items-ის გაშლილი სია ადვილად იძებნება
const flatten = { $set: { orders: { items: { $reduce: { input: '$orders.items', initialValue: [], in: { $concatArrays: ['$$value', { $ifNull: ['$$this', []] }] } } }, city: '$orders.city', region: '$orders.region' } } };

/** სეგმენტის pipeline; extra — დამატებითი ფილტრი კლიენტზე (მაგ. ერთი _id ან თანხმობა) */
const segmentStages = async (segment, extra = {}) => {
  const base = { ...User.CUSTOMERS, ...extra };
  if (segment.kind === 'manual') return [{ $match: { $and: [base, { _id: { $in: (segment.members || []).map(oid) } }] } }];
  const now = Date.now();
  const conditions = await Promise.all(segment.rules.map((r) => conditionOf(r, now)));
  if (!conditions.length) return [{ $match: { _id: null } }];
  const needsOrders = segment.rules.some((r) => FIELDS[r.field].orders);
  return [{ $match: base }, ...(needsOrders ? [...metricStages({ items: true }), flatten] : []), { $match: { [segment.match === 'any' ? '$or' : '$and']: conditions } }];
};
const OPTIONS = { maxTimeMS: 20000 };
const countSegment = async (segment, extra) => (await User.aggregate([...(await segmentStages(segment, extra)), { $count: 'n' }]).option(OPTIONS))[0]?.n || 0;
/** ერთი კლიენტი ეკუთვნის თუ არა სეგმენტს */
const matchesSegment = async (segment, userId) => Boolean(segment?.isActive) && (await countSegment(segment, { _id: oid(userId) })) > 0;
const matchesAny = async (segmentIds, userId) => {
  for (const segment of await CustomerSegment.find({ _id: { $in: segmentIds }, isActive: true }).lean()) if (await matchesSegment(segment, userId)) return true;
  return false;
};
const recalculate = async (segment) => {
  const count = await countSegment(segment);
  await CustomerSegment.updateOne({ _id: segment._id }, { $set: { count, countedAt: new Date() } }, { timestamps: false });
  return count;
};

/** საწყისი მაგალითები: ზღვრები სავარაუდოა და მაღაზიამ უნდა დააზუსტოს. ჩასმა — npm run migrate:business */
const DEFAULT_SEGMENTS = [
  { key: 'new', name: 'ახალი კლიენტები', nameEn: 'New customers', match: 'all', rules: [{ field: 'registeredDays', op: 'lte', value: 30 }] },
  { key: 'first_time', name: 'პირველი შესყიდვა', nameEn: 'First-time buyers', match: 'all', rules: [{ field: 'orderCount', op: 'eq', value: 1 }] },
  { key: 'returning', name: 'დაბრუნებული კლიენტები', nameEn: 'Returning customers', match: 'all', rules: [{ field: 'orderCount', op: 'gte', value: 2 }] },
  { key: 'loyal', name: 'ლოიალური კლიენტები', nameEn: 'Loyal customers', match: 'all', rules: [{ field: 'orderCount', op: 'gte', value: 5 }] },
  { key: 'vip', name: 'VIP კლიენტები', nameEn: 'VIP customers', match: 'all', rules: [{ field: 'totalValue', op: 'gte', value: 1000 }] },
  { key: 'inactive', name: 'უმოქმედო კლიენტები', nameEn: 'Inactive customers', match: 'all', rules: [{ field: 'lastPurchaseDays', op: 'gte', value: 180 }] },
  { key: 'no_purchases', name: 'შესყიდვის გარეშე', nameEn: 'Customers without purchases', match: 'all', rules: [{ field: 'orderCount', op: 'eq', value: 0 }] },
];

module.exports = { FIELDS, DEFAULT_SEGMENTS, cleanRules, metricStages, segmentStages, countSegment, matchesSegment, matchesAny, recalculate, OPTIONS };
