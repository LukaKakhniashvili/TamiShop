const asyncHandler = require('express-async-handler');
const Order = require('../models/Order');
const PaymentTransaction = require('../models/PaymentTransaction');
const Refund = require('../models/Refund');
const ReturnRequest = require('../models/ReturnRequest');
const StaffUser = require('../models/StaffUser');
const { PAYMENT_METHODS, PAYMENT_STATUS_LABELS, CURRENCY } = require('../constants/checkout');
const { ORDER_STATUSES, ORDER_STATUS_LABELS, FULFILLMENT_LABELS, FULFILLMENT_TRANSITIONS, fulfillmentOf } = require('../constants/orderStatus');
const { orderTotals } = require('../services/orderStats');
const orderStatus = require('../services/orderStatus');
const { orderPdf, sendPdf } = require('../services/orderDocuments');
const { RECEIVED } = require('../services/ledger');
const { resolveAccess } = require('../services/staffAccess');
const { sendCsv, csvDate, csvPhone } = require('../utils/csv');
const { assertPermission, hasPermission, recordAudit, staffName } = require('../middleware/auth');
const { httpError, text, escapeRegex, isId } = require('../utils/helpers');

/* შეკვეთები სამართავ პანელში. წესები — services/orderStatus.js */

const actorOf = (req) => ({ staff: req.staff._id, name: staffName(req.staff) });

// ადმინის ფილტრები -> MongoDB query. ყველა ფილტრი ერთად მუშაობს (AND).
const buildAdminOrderFilter = (q) => {
  const filter = {};
  const and = [];

  // შეკვეთის ნომერი: "AR-261001-89A95", "ar 261001 89a95", "89A95" ან ძველი ფორმატი "#A1B2C3" (ID-ის ბოლო 6 სიმბოლო)
  const raw = String(q.orderNumber || '').trim().toUpperCase().replace(/^#/, '');
  if (raw) {
    const normalized = raw.replace(/[\s_]+/g, '-');
    const or = [{ orderNumber: { $regex: escapeRegex(normalized), $options: 'i' } }];
    if (/^[0-9A-F]{4,24}$/.test(raw)) {
      or.push({ $expr: { $regexMatch: { input: { $toString: '$_id' }, regex: `${raw.toLowerCase()}$` } } });
    }
    and.push({ $or: or });
  }
  if (q.phone) {
    // ციფრებს შორის გამყოფს მნიშვნელობა არ აქვს: "599 12 34 56" პოულობს "+995599123456"-ს და პირიქით
    const digits = String(q.phone).replace(/[^\d+]/g, '');
    if (digits) filter['customerInfo.phone'] = { $regex: [...digits].map(escapeRegex).join('[\\s-]*') };
  }
  // კლიენტი: ყველა სიტყვა უნდა იყოს სახელში, გვარში ან ელ. ფოსტაში
  text(q.customer, 100).split(/\s+/).filter(Boolean).slice(0, 5).forEach((word) => {
    const re = { $regex: escapeRegex(word), $options: 'i' };
    and.push({ $or: ['firstName', 'lastName', 'email'].map((f) => ({ [`customerInfo.${f}`]: re })) });
  });
  if (q.status) filter.status = String(q.status);
  // გადაუხდელი ონლაინ შეკვეთა, რომელსაც ავტომატური ვადა არ აქვს (ძველი) ან ვადა დიდი ხნის გასულია: წყვეტს თანამშრომელი
  if (q.stale === 'true') and.push({ status: 'pending', 'payment.method': { $in: ['card', 'bank_transfer'] }, 'payment.status': { $nin: RECEIVED }, $or: [{ reservationExpiresAt: { $exists: false } }, { reservationExpiresAt: { $lt: new Date(Date.now() - 30 * 60 * 1000) } }] });
  if (q.paymentMethod) filter['payment.method'] = String(q.paymentMethod);
  if (q.paymentStatus) filter['payment.status'] = String(q.paymentStatus);
  if (q.minPrice || q.maxPrice) {
    filter.totalPrice = {};
    if (q.minPrice !== undefined && q.minPrice !== '') filter.totalPrice.$gte = Number(q.minPrice);
    if (q.maxPrice !== undefined && q.maxPrice !== '') filter.totalPrice.$lte = Number(q.maxPrice);
  }
  if (q.from || q.to) {
    filter.createdAt = {};
    if (q.from) filter.createdAt.$gte = new Date(`${q.from}T00:00:00.000+04:00`);
    if (q.to) filter.createdAt.$lte = new Date(`${q.to}T23:59:59.999+04:00`);
  }
  if (q.fulfillment) filter['fulfillment.status'] = String(q.fulfillment);
  if (q.deliveryType) filter['delivery.type'] = q.deliveryType === 'pickup' ? 'pickup' : { $ne: 'pickup' };
  if (q.returnStatus) filter.returnStatus = q.returnStatus === 'any' ? { $exists: true, $ne: null } : String(q.returnStatus);
  if (q.assignee) filter['assignee.staff'] = q.assignee === 'none' ? null : isId(String(q.assignee)) ? String(q.assignee) : null;
  if (q.attention === 'true') and.push({ $or: [{ 'payment.refundRequired': true }, { 'inventory.reviewReason': { $exists: true } }, { 'fulfillment.status': 'failed' }] });
  if (and.length) filter.$and = and;
  return filter;
};

// @desc    შეკვეთების სია — ფილტრაცია და გვერდები სერვერზე
// @route   GET /api/order-list?orderNumber=&customer=&phone=&status=&paymentMethod=&paymentStatus=&fulfillment=&deliveryType=&returnStatus=&assignee=<id|none>&attention=true&minPrice=&maxPrice=&from=YYYY-MM-DD&to=YYYY-MM-DD&page=1&limit=20
// პასუხი: { orders, total, page, pages, stats: { total, pending, revenue } }
const getOrders = asyncHandler(async (req, res) => {
  const filter = buildAdminOrderFilter(req.query);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
  const page = Math.max(1, Number(req.query.page) || 1);
  const [orders, total, stats] = await Promise.all([
    Order.find(filter).select('-notes -statusHistory -fulfillment.internalNote -idempotencyKey').populate('user', 'firstName lastName email').sort('-createdAt').skip((page - 1) * limit).limit(limit).lean(),
    Order.countDocuments(filter),
    orderTotals(), // ფილტრის გარეშე
  ]);
  res.json({ orders: orders.map((o) => ({ ...o, fulfillment: { ...o.fulfillment, status: fulfillmentOf(o) } })), total, page, pages: Math.max(1, Math.ceil(total / limit)), stats });
});

/** სრული ინფორმაცია: ტრანზაქციები და დაბრუნებები მხოლოდ შესაბამისი უფლებით */
const adminOrder = async (req, order) => {
  await order.populate('user', 'firstName lastName email');
  const { idempotencyKey, salesCounted, stockReserved, __v, ...rest } = order.toObject();
  const may = (p) => hasPermission(req, p);
  const [transactions, refunds, returns] = await Promise.all([
    may('transactions.view') ? PaymentTransaction.find({ order: order._id }).select('number kind method provider mode status expectedMinor paidMinor refundedMinor creditedMinor currency exception paidAt createdAt').sort('createdAt').lean() : null,
    may('refunds.view') ? Refund.find({ order: order._id }).select('number amountMinor currency status channel reason createdAt completedAt').sort('createdAt').lean() : null,
    may('returns.view') ? ReturnRequest.find({ order: order._id }).select('number type status items.name items.quantity createdAt exchange').sort('createdAt').lean() : null,
  ]);
  const current = fulfillmentOf(order);
  return {
    ...rest,
    fulfillment: { ...rest.fulfillment, status: current },
    // რა არის შესაძლებელი და რისი უფლება აქვს ამ თანამშრომელს
    allowedTransitions: orderStatus.availableTransitions(order).filter((s) => may(orderStatus.statusPermission(s))),
    allowedFulfillment: order.status === 'shipped' && may('orders.shipping.manage') ? FULFILLMENT_TRANSITIONS[current] || [] : [],
    awaitsPayment: order.status !== 'cancelled' && orderStatus.awaitsPayment(order),
    transactions, refunds, returns,
  };
};
const respond = async (req, res) => res.json(await adminOrder(req, await orderStatus.findOrder(req.params.id)));

// @route   GET /api/order-admin-details/:id   orders.details.view
const getOrderAdminDetails = asyncHandler(respond);

// @desc    სტატუსის განახლება — მხოლოდ დაშვებული გადასვლა
// @route   PUT /api/order-status-update/:id   body: { status, currentStatus?, stockReturned?, reason? }
//          currentStatus — რას ხედავს თანამშრომელი; თუ ამასობაში შეიცვალა — 409
//          stockReturned — გაგზავნილის გაუქმებისას: საქონელი ფაქტობრივად დაბრუნდა საწყობში
const updateOrderStatus = asyncHandler(async (req, res) => {
  const { status } = req.body;
  if (!ORDER_STATUSES.includes(status)) throw httpError(400, 'არასწორი სტატუსი');
  if (status !== 'pending') assertPermission(req, orderStatus.statusPermission(status)); // მოლოდინში დაბრუნება არავის შეუძლია — სერვისი უარყოფს
  const { previous, returned } = await orderStatus.changeStatus(req.params.id, req.body, actorOf(req));
  res.locals.audit = { details: `${ORDER_STATUS_LABELS[previous]} → ${ORDER_STATUS_LABELS[status]}${status === 'cancelled' && !returned ? ' (საქონელი არ დაბრუნებულა)' : ''}` };
  await respond(req, res);
});

// @route   PUT /api/order-shipping-update/:id   body: { status?, courier?, trackingNumber?, trackingUrl?, dispatchedAt?, estimatedAt?, deliveredAt?, internalNote?, customerNote? }
const updateShipping = asyncHandler(async (req, res) => {
  const { before, after } = await orderStatus.updateFulfillment(req.params.id, req.body, actorOf(req));
  const changed = ['status', 'courier', 'trackingNumber', 'trackingUrl', 'dispatchedAt', 'estimatedAt', 'deliveredAt', 'internalNote', 'customerNote'].filter((k) => String(before[k] ?? '') !== String(after[k] ?? ''));
  // შენიშვნის ტექსტი აუდიტში არ იწერება — შეიძლება პირად მონაცემს შეიცავდეს
  res.locals.audit = { details: `მიწოდება: ${after.status !== before.status && before.status ? `${FULFILLMENT_LABELS[before.status]} → ${FULFILLMENT_LABELS[after.status]}; ` : ''}ველები: ${changed.join(', ') || '-'}` };
  await respond(req, res);
});

// @route   GET /api/order-assignee-list — თანამშრომლები, რომლებსაც შეკვეთა შეიძლება დაეკისროს
const listAssignees = asyncHandler(async (req, res) => {
  const staff = await StaffUser.find({ isActive: true }).select('firstName lastName email role roleId').limit(200);
  const rows = await Promise.all(staff.map(async (s) => ((await resolveAccess(s))?.permissions.has('orders.view') ? { id: s._id, name: staffName(s) } : null)));
  res.json(rows.filter(Boolean).sort((a, b) => a.name.localeCompare(b.name, 'ka')));
});

// @route   PUT /api/order-assign/:id   body: { staffId | null }
const assignOrder = asyncHandler(async (req, res) => {
  const assignee = await orderStatus.resolveAssignee(req.body.staffId ?? null);
  const previous = await orderStatus.assignOrder(req.params.id, assignee);
  res.locals.audit = { details: `პასუხისმგებელი: ${previous.assignee?.name || '-'} → ${assignee?.name || '-'}` };
  await respond(req, res);
});

// @route   POST /api/order-note-create/:id   body: { text, visibility: 'internal' | 'customer' }
const addNote = asyncHandler(async (req, res) => {
  const note = text(req.body.text, 1000);
  const { visibility } = req.body;
  if (!note) throw httpError(400, 'შეიყვანეთ შენიშვნა');
  if (!['internal', 'customer'].includes(visibility)) throw httpError(400, 'მიუთითეთ, ვინ ხედავს შენიშვნას');
  if (!isId(req.params.id)) throw httpError(404, 'შეკვეთა ვერ მოიძებნა');
  const updated = await Order.findOneAndUpdate(
    { _id: req.params.id, 'notes.99': { $exists: false } },
    { $push: { notes: { text: note, visibility, staff: req.staff._id, staffName: staffName(req.staff), at: new Date() } } },
    { returnDocument: 'after' }
  );
  if (!updated) throw httpError(409, 'შეკვეთა ვერ მოიძებნა ან შენიშვნების ლიმიტი ამოწურულია');
  res.locals.audit = { details: visibility === 'customer' ? 'შენიშვნა კლიენტისთვის' : 'შიდა შენიშვნა' };
  await respond(req, res);
});

const auditBulk = (req, action, report, details) => Promise.all(report.results.filter((r) => r.ok).map((r) => recordAudit(req, req.staff, action, r.id, details)));

// @route   POST /api/order-bulk-assign   body: { ids: [], staffId | null }
const bulkAssign = asyncHandler(async (req, res) => {
  const assignee = await orderStatus.resolveAssignee(req.body.staffId ?? null);
  const report = await orderStatus.bulk(req.body.ids, (id) => orderStatus.assignOrder(id, assignee));
  await auditBulk(req, 'order-assign', report, `მასობრივად: ${assignee?.name || '-'}`);
  res.locals.audit = { details: `${report.succeeded}/${report.total}` };
  res.json(report);
});

// @desc    ყოველი შეკვეთა ცალკე მოწმდება; გაუქმება მასობრივად არ ხდება
// @route   POST /api/order-bulk-status   body: { ids: [], status }
const bulkStatus = asyncHandler(async (req, res) => {
  const { status } = req.body;
  if (!ORDER_STATUSES.includes(status) || ['pending', 'cancelled'].includes(status)) throw httpError(400, 'ეს სტატუსი მასობრივად ვერ მიენიჭება', { code: 'BULK_STATUS_INVALID' });
  assertPermission(req, orderStatus.statusPermission(status));
  const actor = actorOf(req);
  const report = await orderStatus.bulk(req.body.ids, (id) => orderStatus.changeStatus(id, { status }, actor));
  await auditBulk(req, 'order-status-update', report, `მასობრივად → ${ORDER_STATUS_LABELS[status]}`);
  res.locals.audit = { details: `${ORDER_STATUS_LABELS[status]}: ${report.succeeded}/${report.total}` };
  res.json(report);
});

const money = (n) => Number((n || 0).toFixed(2));
const discountTotal = (o) => money((o.discounts?.bundle || 0) + (o.discounts?.promo || 0) + (o.discounts?.exchange || 0));
const ORDER_COLUMNS = [
  ['შეკვეთის ID', (o) => String(o._id)],
  ['შეკვეთის ნომერი', (o) => o.orderNumber || `#${String(o._id).slice(-6).toUpperCase()}`],
  ['შექმნის თარიღი', (o) => csvDate(o.createdAt)],
  ['სახელი', (o) => o.customerInfo.firstName],
  ['გვარი', (o) => o.customerInfo.lastName],
  ['ელ. ფოსტა', (o) => o.customerInfo.email || o.user?.email],
  ['ტელეფონი', (o) => csvPhone(o.customerInfo.phone)],
  ['ქალაქი', (o) => o.customerInfo.address?.city],
  ['მისამართი', (o) => [o.customerInfo.address?.street, o.customerInfo.address?.building, o.customerInfo.address?.apartment, o.customerInfo.address?.details, o.customerInfo.address?.postalCode].filter(Boolean).join(', ')],
  ['პროდუქტები', (o) => o.items.map((i) => `${i.name}${i.variantLabel ? ` (${i.variantLabel})` : ''}${i.sku ? ` [${i.sku}]` : ''} × ${i.quantity} - ${money(i.price * i.quantity)} ₾`).join('; ')],
  ['ნივთების რაოდენობა', (o) => o.items.reduce((s, i) => s + i.quantity, 0)],
  ['ქვეჯამი', (o) => money(o.itemsTotal ?? o.items.reduce((s, i) => s + i.price * i.quantity, 0))],
  ['ფასდაკლება', discountTotal],
  ['მიწოდების საფასური', (o) => money(o.delivery?.cost)],
  ['სულ', (o) => money(o.totalPrice)],
  ['ვალუტა', () => CURRENCY],
  ['გადახდის მეთოდი', (o) => o.payment?.label || PAYMENT_METHODS[o.payment?.method]?.label],
  ['გადახდის სტატუსი', (o) => PAYMENT_STATUS_LABELS[o.payment?.status] || o.payment?.status],
  ['შეკვეთის სტატუსი', (o) => ORDER_STATUS_LABELS[o.status] || o.status],
  ['მიწოდების მეთოდი', (o) => o.delivery?.label],
  ['მიწოდების სტატუსი', (o) => FULFILLMENT_LABELS[fulfillmentOf(o)]],
  ['თვალყურის ნომერი', (o) => o.fulfillment?.trackingNumber],
  ['პასუხისმგებელი', (o) => o.assignee?.name],
  ['დაბრუნებული თანხა', (o) => money(o.refundedTotal)],
  ['ბოლო განახლება', (o) => csvDate(o.updatedAt)],
];

// @desc    ექსპორტი CSV-ში: მონიშნული (ids=…,…) ან ყველა გაფილტრული შეკვეთა
// @route   GET /api/order-export
// @access  orders.export
const exportOrders = asyncHandler(async (req, res) => {
  const ids = req.query.ids === undefined ? null : [...new Set(String(req.query.ids).split(',').filter(isId))].slice(0, orderStatus.MAX_BULK);
  const cursor = Order.find(ids ? { _id: { $in: ids } } : buildAdminOrderFilter(req.query)).populate('user', 'email').sort('-createdAt').lean().cursor();
  await sendCsv(res, { name: 'arigato_orders', columns: ORDER_COLUMNS, cursor });
});

// @route   GET /api/order-admin-document/:id?lang=ka|en — PDF
const getOrderDocument = asyncHandler(async (req, res) => sendPdf(res, await orderStatus.findOrder(req.params.id), req.query.lang === 'en' ? 'en' : 'ka', orderPdf));

module.exports = { getOrders, getOrderAdminDetails, updateOrderStatus, updateShipping, listAssignees, assignOrder, addNote, bulkAssign, bulkStatus, exportOrders, getOrderDocument };
