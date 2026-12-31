/* კლიენტების მართვა პანელიდან (customers.* უფლებები). თანამშრომლები: staffController.js */
const asyncHandler = require('express-async-handler');
const CustomerSegment = require('../models/CustomerSegment');
const User = require('../models/User');
const Order = require('../models/Order');
const { assertPermission, hasPermission } = require('../middleware/auth');
const { sendCsv, csvDate, csvPhone } = require('../utils/csv');
const { PURCHASE, PAID_VALUE } = require('../services/analytics/definitions');
const segments = require('../services/crm/segments');
const { escapeRegex, httpError, isId, text, toId } = require('../utils/helpers');

const FIELDS = 'firstName lastName email phone phoneVerified phoneVerifiedAt address addresses isActive avatar createdAt updatedAt';

/** სიისა და ექსპორტის საერთო ფილტრი */
const customerFilter = (q) => {
  const filter = { ...User.CUSTOMERS };
  const search = text(q.search, 100);
  if (search) filter.$or = ['firstName', 'lastName', 'email', 'phone'].map((f) => ({ [f]: { $regex: escapeRegex(search), $options: 'i' } }));
  if (q.status === 'active') filter.isActive = { $ne: false };
  if (q.status === 'inactive') filter.isActive = false;
  if (q.from || q.to) {
    filter.createdAt = {
      ...(q.from ? { $gte: new Date(`${q.from}T00:00:00.000+04:00`) } : {}),
      ...(q.to ? { $lte: new Date(`${q.to}T23:59:59.999+04:00`) } : {}),
    };
  }
  return filter;
};
const SORTS = { newest: { createdAt: -1, _id: 1 }, name: { firstName: 1, _id: 1 }, active: { lastActiveAt: -1, _id: 1 } };
// @route   GET /api/customer-list — page-ის გარეშე ძველი ფორმატი: სრული მასივი
//          ?page=&limit=&search=&status=&from=&to=&tag=&segment=&sort=newest|name|active — გვერდებად; ჭდე და სეგმენტი crm.view-ს ითხოვს
const listCustomers = asyncHandler(async (req, res) => {
  if (req.query.page === undefined) return res.json(await User.find(User.CUSTOMERS).select(FIELDS).sort('-createdAt').lean());
  const { tag, segment } = req.query;
  if (tag || segment) assertPermission(req, 'crm.view');
  const filter = customerFilter(req.query);
  if (tag) filter['crm.tags'] = isId(String(tag)) ? toId(tag) : null;
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
  const page = Math.max(1, Number(req.query.page) || 1);
  let stages = [{ $match: filter }];
  if (segment) {
    const doc = isId(String(segment)) ? await CustomerSegment.findById(segment).lean() : null;
    if (!doc) throw httpError(404, 'სეგმენტი ვერ მოიძებნა');
    stages = await segments.segmentStages(doc, filter);
  }
  const crm = hasPermission(req, 'crm.view');
  const project = Object.fromEntries(['firstName', 'lastName', 'email', 'phone', 'phoneVerified', 'isActive', 'createdAt', 'lastActiveAt', ...(crm ? ['tags'] : [])].map((f) => [f, 1]));
  const [result] = await User.aggregate([...stages, { $facet: { total: [{ $count: 'n' }], items: [{ $sort: SORTS[req.query.sort] || SORTS.newest }, { $skip: (page - 1) * limit }, { $limit: limit }, ...(crm ? [{ $lookup: { from: 'customer_tags', localField: 'crm.tags', foreignField: '_id', as: 'tags', pipeline: [{ $project: { name: 1, nameEn: 1, color: 1 } }] } }] : []), { $project: project }] } }]).option(segments.OPTIONS);
  let { items } = result;
  if (hasPermission(req, 'orders.view') && items.length) {
    const metrics = new Map((await Order.aggregate([{ $match: { user: { $in: items.map((i) => i._id) }, ...PURCHASE } }, { $group: { _id: '$user', orders: { $sum: 1 }, value: { $sum: PAID_VALUE }, last: { $max: '$createdAt' } } }])).map((m) => [String(m._id), m]));
    items = items.map((i) => { const m = metrics.get(String(i._id)); return { ...i, orders: m?.orders || 0, value: Math.round((m?.value || 0) * 100) / 100, lastPurchase: m?.last || null }; });
  }
  const total = result.total[0]?.n || 0;
  return res.json({ items, total, page, pages: Math.max(1, Math.ceil(total / limit)) });
});

const findCustomer = async (id) => {
  const customer = isId(id) ? await User.findOne({ _id: id, ...User.CUSTOMERS }).select(FIELDS) : null;
  if (!customer) throw httpError(404, 'კლიენტი ვერ მოიძებნა');
  return customer;
};

// @desc    კლიენტი და (orders.view უფლებით) მისი ბოლო შეკვეთები
// @route   GET /api/customer-details/:id
const getCustomer = asyncHandler(async (req, res) => {
  const customer = await findCustomer(req.params.id);
  if (!hasPermission(req, 'orders.view')) return res.json({ ...customer.toObject(), orders: null, orderCount: null });
  const [orders, orderCount] = await Promise.all([
    Order.find({ user: customer._id }).sort('-createdAt').limit(20).select('orderNumber status totalPrice createdAt').lean(),
    Order.countDocuments({ user: customer._id }),
  ]);
  return res.json({ ...customer.toObject(), orders, orderCount });
});

// @desc    ანგარიშის გათიშვა/გააქტიურება. გათიშულის ტოკენი მაშინვე აღარ მოქმედებს (middleware/auth.js)
// @route   PUT /api/customer-status-update/:id   body: { isActive: boolean }
const updateCustomerStatus = asyncHandler(async (req, res) => {
  if (typeof req.body.isActive !== 'boolean') throw httpError(400, 'არასწორი სტატუსი');
  assertPermission(req, req.body.isActive ? 'customers.activate' : 'customers.deactivate');
  const customer = await findCustomer(req.params.id);
  customer.isActive = req.body.isActive;
  await customer.save();
  res.json({ _id: customer._id, isActive: customer.isActive });
});

const CUSTOMER_COLUMNS = [
  ['კლიენტის ID', (u) => String(u._id)],
  ['სახელი', (u) => u.firstName],
  ['გვარი', (u) => u.lastName],
  ['ელ. ფოსტა', (u) => u.email],
  ['ტელეფონი', (u) => csvPhone(u.phone)],
  ['ტელეფონი დადასტურებულია', (u) => (u.phone ? (u.phoneVerified ? 'დიახ' : 'არა') : '')],
  ['ანგარიშის სტატუსი', (u) => (u.isActive === false ? 'გამორთული' : 'აქტიური')],
  ['რეგისტრაციის თარიღი', (u) => csvDate(u.createdAt)],
  ['ბოლო განახლება', (u) => csvDate(u.updatedAt)],
];

// @desc    კლიენტების ექსპორტი CSV-ში — თანამშრომლები სხვა კოლექციაშია და აქ არასდროს ხვდება
// @route   GET /api/customer-export?search=&status=active|inactive&from=YYYY-MM-DD&to=YYYY-MM-DD
// @access  customers.export
const exportCustomers = asyncHandler(async (req, res) => {
  const filter = customerFilter(req.query);
  // მხოლოდ საჭირო ველები — პაროლის ჰეში, ტოკენები და სხვა ბაზიდანაც არ იკითხება
  const cursor = User.find(filter).select('firstName lastName email phone phoneVerified isActive createdAt updatedAt').sort('-createdAt').lean().cursor();
  await sendCsv(res, { name: 'arigato_customers', columns: CUSTOMER_COLUMNS, cursor });
});

module.exports = { listCustomers, getCustomer, updateCustomerStatus, exportCustomers };
