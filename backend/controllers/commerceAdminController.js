/* პანელი: ტრანზაქციები, თანხის დაბრუნება, დაბრუნების მოთხოვნები და გაცვლა */
const asyncHandler = require('express-async-handler');
const Order = require('../models/Order');
const PaymentTransaction = require('../models/PaymentTransaction');
const Refund = require('../models/Refund');
const ReturnRequest = require('../models/ReturnRequest');
const PaymentEvent = require('../models/PaymentEvent');
const { PAYMENT_METHODS } = require('../constants/checkout');
const { RETURN_LABELS, RETURN_TRANSITIONS } = require('../constants/returns');
const { assertPermission, hasPermission, staffName } = require('../middleware/auth');
const { confirmOperation } = require('../services/confirmation');
const { confirmManualPayment, syncTransaction } = require('../services/orderPayments');
const { refundable } = require('../services/ledger');
const refunds = require('../services/refunds');
const returns = require('../services/returns');
const { sendCsv, csvDate } = require('../utils/csv');
const { escapeRegex, httpError, isId, text } = require('../utils/helpers');
const { fromMinor } = require('../utils/money');
const { sendXlsx } = require('../utils/xlsxResponse');

const actorOf = (req) => ({ _id: req.staff._id, staff: req.staff._id, name: staffName(req.staff) });
const paging = (q, max = 100) => ({ limit: Math.min(max, Math.max(1, Number(q.limit) || 20)), page: Math.max(1, Number(q.page) || 1) });
const pageOf = (items, total, { page, limit }) => ({ items, total, page, pages: Math.max(1, Math.ceil(total / limit)) });
const load = async (Model, id, message) => {
  const doc = isId(String(id)) ? await Model.findById(id) : null;
  if (!doc) throw httpError(404, message);
  return doc;
};
const dateRange = (q) => (q.from || q.to ? { createdAt: { ...(q.from ? { $gte: new Date(`${text(q.from, 10)}T00:00:00.000+04:00`) } : {}), ...(q.to ? { $lte: new Date(`${text(q.to, 10)}T23:59:59.999+04:00`) } : {}) } } : {});
const contains = (value) => ({ $regex: escapeRegex(text(value, 100)), $options: 'i' });

// ---------------------------------------------------------------- ტრანზაქციები
const TRANSACTION_LABELS = { pending: 'მოლოდინში', processing: 'მუშავდება', paid: 'გადახდილია', failed: 'წარუმატებელი', cancelled: 'გაუქმებული', expired: 'ვადაგასული', partially_refunded: 'ნაწილობრივ დაბრუნებული', refunded: 'დაბრუნებული' };
const EXCEPTION_LABELS = { late_payment: 'დაგვიანებული გადახდა', duplicate_payment: 'განმეორებული გადახდა', amount_mismatch: 'თანხა არ ემთხვევა', currency_mismatch: 'ვალუტა არ ემთხვევა', reference_mismatch: 'შეკვეთა არ ემთხვევა' };

const transactionFilter = (q) => ({
  ...(q.search ? { $or: ['number', 'orderNumber', 'providerReference'].map((f) => ({ [f]: contains(q.search) })) } : {}),
  ...(q.status ? { status: String(q.status) } : {}),
  ...(q.method ? { method: String(q.method) } : {}),
  ...(q.provider ? { provider: String(q.provider) } : {}),
  ...(q.exceptions === 'open' ? { 'exception.at': { $exists: true }, 'exception.resolvedAt': { $exists: false } } : {}),
  ...dateRange(q),
});
/** თანხები ლარში; ბანკის სესიის იდენტიფიკატორი პანელშიც არ ჩანს */
const transactionView = (t) => {
  const { sessionId, expectedMinor, paidMinor, refundedMinor, refundPendingMinor, creditedMinor, __v, ...rest } = t.toObject ? t.toObject() : t;
  return { ...rest, expected: fromMinor(expectedMinor), paid: fromMinor(paidMinor), refunded: fromMinor(refundedMinor), refundPending: fromMinor(refundPendingMinor), credited: fromMinor(creditedMinor), refundable: fromMinor(refundable(t)), canConfirm: t.method === 'bank_transfer' && ['pending', 'processing'].includes(t.status), canSync: t.method === 'card' && Boolean(sessionId) && !['paid', 'partially_refunded', 'refunded'].includes(t.status) };
};

// @route GET /api/transaction-list?search=&status=&method=&provider=&exceptions=open&from=&to=&page=&limit=
const listTransactions = asyncHandler(async (req, res) => {
  const p = paging(req.query);
  const filter = transactionFilter(req.query);
  const [items, total, openExceptions] = await Promise.all([
    PaymentTransaction.find(filter).select('-history').sort('-createdAt').skip((p.page - 1) * p.limit).limit(p.limit).lean(),
    PaymentTransaction.countDocuments(filter),
    PaymentTransaction.countDocuments(transactionFilter({ exceptions: 'open' })),
  ]);
  res.json({ ...pageOf(items.map(transactionView), total, p), openExceptions });
});
// @route GET /api/transaction-details/:id
const getTransaction = asyncHandler(async (req, res) => {
  const t = await load(PaymentTransaction, req.params.id, 'ტრანზაქცია ვერ მოიძებნა');
  const [order, related, callbacks] = await Promise.all([
    Order.findById(t.order).select('orderNumber status payment.status totalPrice customerInfo.firstName customerInfo.lastName').lean(),
    hasPermission(req, 'refunds.view') ? Refund.find({ transaction: t._id }).select('number amountMinor status reason createdAt').sort('-createdAt').lean() : null,
    t.sessionId ? PaymentEvent.find({ sessionId: t.sessionId }).select('result count createdAt lastAt').sort('-lastAt').limit(20).lean() : [],
  ]);
  res.json({ ...transactionView(t), orderInfo: order, refunds: related?.map((r) => ({ ...r, amount: fromMinor(r.amountMinor) })) ?? null, callbacks: callbacks.map(({ _id, ...e }) => e) });
});
const TRANSACTION_COLUMNS = [
  ['ტრანზაქცია', (t) => t.number], ['შეკვეთა', (t) => t.orderNumber], ['თარიღი', (t) => csvDate(t.createdAt)], ['მეთოდი', (t) => PAYMENT_METHODS[t.method]?.label || 'გაცვლა'], ['პროვაიდერი', (t) => t.provider || ''], ['რეჟიმი', (t) => t.mode || ''],
  ['სტატუსი', (t) => TRANSACTION_LABELS[t.status]], ['მოსალოდნელი', (t) => fromMinor(t.expectedMinor)], ['მიღებული', (t) => fromMinor(t.paidMinor)], ['დაბრუნებული', (t) => fromMinor(t.refundedMinor)], ['ვალუტა', (t) => t.currency],
  ['გადახდის დრო', (t) => csvDate(t.paidAt)], ['პროვაიდერის ნომერი', (t) => t.providerReference], ['გამონაკლისი', (t) => EXCEPTION_LABELS[t.exception?.type] || ''],
];
const MAX_XLSX = 10000;
// @route GET /api/transaction-export?format=csv|xlsx — იგივე ფილტრები
const exportTransactions = asyncHandler(async (req, res) => {
  const query = PaymentTransaction.find(transactionFilter(req.query)).select('-history').sort('-createdAt').lean();
  if (req.query.format !== 'xlsx') return sendCsv(res, { name: 'arigato_transactions', columns: TRANSACTION_COLUMNS, cursor: query.cursor() });
  const rows = await query.limit(MAX_XLSX + 1);
  if (rows.length > MAX_XLSX) throw httpError(400, `XLSX ფაილში მაქსიმუმ ${MAX_XLSX} სტრიქონია - შეამცირეთ პერიოდი ან აირჩიეთ CSV`, { code: 'EXPORT_TOO_LARGE' });
  sendXlsx(res, { name: 'arigato_transactions', columns: TRANSACTION_COLUMNS, rows });
});
// @desc  საბანკო გადარიცხვის მიღების დადასტურება  body: { reason, stepUp }
const confirmTransaction = asyncHandler(async (req, res) => {
  const reason = text(req.body.reason, 300);
  if (reason.length < 3) throw httpError(400, 'მიუთითეთ, რის საფუძველზე დადასტურდა (მაგ. ამონაწერის ნომერი)', { code: 'REASON_REQUIRED' });
  const t = await load(PaymentTransaction, req.params.id, 'ტრანზაქცია ვერ მოიძებნა');
  await confirmOperation(req, 'transaction-confirm');
  await confirmManualPayment(t._id, { staff: actorOf(req), reason });
  res.locals.audit = { details: `${t.number}, ${fromMinor(t.expectedMinor)} ₾: ${reason}` };
  res.json(transactionView(await PaymentTransaction.findById(t._id)));
});
// @desc  ბანკთან ხელახლა გადამოწმება
const syncTransactionStatus = asyncHandler(async (req, res) => {
  const t = await load(PaymentTransaction, req.params.id, 'ტრანზაქცია ვერ მოიძებნა');
  let result;
  try {
    result = await syncTransaction(t);
  } catch (err) {
    console.error(`[payments] manual sync failed for ${t.number}:`, err.status || err.message);
    throw httpError(502, 'ბანკთან დაკავშირება ვერ მოხერხდა. სცადეთ თავიდან.', { code: 'PROVIDER_UNAVAILABLE' });
  }
  res.locals.audit = { details: `${t.number}: ${result}` };
  res.json({ result, transaction: transactionView(await PaymentTransaction.findById(t._id)) });
});
// @desc  გამონაკლისის დახურვა ახსნით. თანხას არ ცვლის  body: { resolution }
const resolveException = asyncHandler(async (req, res) => {
  const resolution = text(req.body.resolution, 300);
  if (resolution.length < 3) throw httpError(400, 'აღწერეთ, როგორ გადაწყდა', { code: 'REASON_REQUIRED' });
  const updated = isId(req.params.id) ? await PaymentTransaction.findOneAndUpdate({ _id: req.params.id, 'exception.at': { $exists: true }, 'exception.resolvedAt': { $exists: false } }, { $set: { 'exception.resolvedAt': new Date(), 'exception.resolvedBy': req.staff._id, 'exception.resolvedByName': staffName(req.staff), 'exception.resolution': resolution } }, { returnDocument: 'after' }) : null;
  if (!updated) throw httpError(409, 'გამონაკლისი ვერ მოიძებნა ან უკვე დახურულია', { code: 'EXCEPTION_CLOSED' });
  res.locals.audit = { details: `${updated.number}: ${resolution}` };
  res.json(transactionView(updated));
});

// ---------------------------------------------------------------- თანხის დაბრუნება
const refundView = (r) => {
  const { idempotencyKey, amountMinor, deliveryMinor, otherMinor, items, __v, ...rest } = r.toObject ? r.toObject() : r;
  return { ...rest, amount: fromMinor(amountMinor), delivery: fromMinor(deliveryMinor), other: fromMinor(otherMinor), items: items.map((i) => ({ ...i, amount: fromMinor(i.amountMinor) })) };
};
const listRefunds = asyncHandler(async (req, res) => {
  const p = paging(req.query);
  const filter = { ...(req.query.search ? { $or: ['number', 'orderNumber', 'returnNumber', 'providerReference'].map((f) => ({ [f]: contains(req.query.search) })) } : {}), ...(req.query.status ? { status: String(req.query.status) } : {}), ...dateRange(req.query) };
  const [items, total] = await Promise.all([Refund.find(filter).sort('-createdAt').skip((p.page - 1) * p.limit).limit(p.limit).lean(), Refund.countDocuments(filter)]);
  res.json(pageOf(items.map(refundView), total, p));
});
const getRefund = asyncHandler(async (req, res) => res.json(refundView(await load(Refund, req.params.id, 'დაბრუნება ვერ მოიძებნა'))));
// @route GET /api/refund-options/:orderId
const getRefundOptions = asyncHandler(async (req, res) => res.json(await refunds.refundOptions(await load(Order, req.params.orderId, 'შეკვეთა ვერ მოიძებნა'))));
// @route POST /api/refund-create/:orderId  body: { transactionId, returnId?, items, delivery?, other?, reason, idempotencyKey, stepUp }
const createRefund = asyncHandler(async (req, res) => {
  const order = await load(Order, req.params.orderId, 'შეკვეთა ვერ მოიძებნა');
  await confirmOperation(req, 'refund-create');
  const { refund, created } = await refunds.createRefund(order._id, req.body, actorOf(req));
  res.locals.audit = { target: String(refund._id), details: `${refund.number}, შეკვეთა ${order.orderNumber}: ${fromMinor(refund.amountMinor)} ₾, ${refund.reason}` };
  res.status(created ? 201 : 200).json(refundView(refund));
});
// @route POST /api/refund-confirm/:id  body: { reference, stepUp }
const confirmRefund = asyncHandler(async (req, res) => {
  await load(Refund, req.params.id, 'დაბრუნება ვერ მოიძებნა');
  await confirmOperation(req, 'refund-confirm');
  const refund = await refunds.confirmRefund(req.params.id, req.body, actorOf(req));
  res.locals.audit = { details: `${refund.number}: ${fromMinor(refund.amountMinor)} ₾, ${refund.providerReference}` };
  res.json(refundView(refund));
});
// @route POST /api/refund-cancel/:id  body: { reason } — ჯერ შეუსრულებელი ან ბანკში ვერ შესრულებული
const cancelRefund = asyncHandler(async (req, res) => {
  const refund = await refunds.failRefund(req.params.id, req.body, actorOf(req));
  res.locals.audit = { details: `${refund.number}: ${text(req.body.reason, 200)}` };
  res.json(refundView(refund));
});

// ---------------------------------------------------------------- მოთხოვნები
const DECISION_PERMISSION = { under_review: 'returns.review', approved: 'returns.approve', rejected: 'returns.reject', awaiting_goods: 'returns.review', received: 'returns.receive', cancelled: 'returns.review', completed: 'returns.complete' };
const returnView = (req, r) => {
  const { idempotencyKey, __v, ...rest } = r.toObject ? r.toObject() : r;
  return {
    ...rest,
    items: rest.items.map((i) => ({ ...i, value: fromMinor(i.valueMinor) })),
    exchange: rest.exchange ? { ...rest.exchange, difference: fromMinor(rest.exchange.differenceMinor), credit: fromMinor(rest.exchange.creditMinor) } : null,
    allowedTransitions: RETURN_TRANSITIONS[rest.status].filter((s) => DECISION_PERMISSION[s] && hasPermission(req, DECISION_PERMISSION[s])),
    canInspect: rest.status === 'received' && hasPermission(req, 'returns.receive'),
    canExchange: rest.type === 'exchange' && rest.status === 'inspected' && !rest.exchange && hasPermission(req, 'returns.exchange'),
    canRefund: ['inspected', 'refund_pending'].includes(rest.status) && hasPermission(req, 'refunds.create'),
  };
};
const listReturns = asyncHandler(async (req, res) => {
  const p = paging(req.query);
  const { search, status, type } = req.query;
  const filter = { ...(search ? { $or: ['number', 'orderNumber'].map((f) => ({ [f]: contains(search) })) } : {}), ...(status ? { status: String(status) } : {}), ...(type ? { type: String(type) } : {}), ...dateRange(req.query) };
  const [items, total] = await Promise.all([
    ReturnRequest.find(filter).select('number orderNumber order type status items.name items.quantity reason createdAt user').populate('user', 'firstName lastName').sort('-createdAt').skip((p.page - 1) * p.limit).limit(p.limit).lean(),
    ReturnRequest.countDocuments(filter),
  ]);
  res.json(pageOf(items, total, p));
});
const returnDetails = async (req, id) => {
  const request = await load(ReturnRequest, id, 'მოთხოვნა ვერ მოიძებნა');
  await request.populate('user', 'firstName lastName email phone');
  const related = hasPermission(req, 'refunds.view') ? (await Refund.find({ returnRequest: request._id }).sort('createdAt').lean()).map(refundView) : null;
  return { ...returnView(req, request), refunds: related };
};
const getReturn = asyncHandler(async (req, res) => res.json(await returnDetails(req, req.params.id)));
// @route PUT /api/return-status-update/:id  body: { status, currentStatus?, reason? }
const updateReturnStatus = asyncHandler(async (req, res) => {
  const { status } = req.body;
  if (!Object.hasOwn(DECISION_PERMISSION, String(status))) throw httpError(400, 'არასწორი სტატუსი', { code: 'INVALID_RETURN_TRANSITION' });
  assertPermission(req, DECISION_PERMISSION[status]);
  const before = await load(ReturnRequest, req.params.id, 'მოთხოვნა ვერ მოიძებნა');
  await returns.changeReturnStatus(before._id, req.body, { type: 'admin', ...actorOf(req) });
  res.locals.audit = { details: `${before.number}: ${RETURN_LABELS[before.status]} → ${RETURN_LABELS[status]}` };
  res.json(await returnDetails(req, req.params.id));
});
// @route POST /api/return-inspect/:id  body: { items: [{ line, disposition, note? }] }
const inspectReturn = asyncHandler(async (req, res) => {
  const { request, untracked } = await returns.inspectReturn(req.params.id, req.body, { type: 'admin', ...actorOf(req) }, { canRestock: hasPermission(req, 'returns.restock') });
  res.locals.audit = { details: `${request.number}: ${request.items.map((i) => `${i.sku || i.name} ${i.disposition}`).join(', ')}` };
  res.json({ ...(await returnDetails(req, req.params.id)), untracked });
});
const addReturnNote = asyncHandler(async (req, res) => {
  await returns.addReturnNote(req.params.id, req.body, actorOf(req));
  res.locals.audit = { details: req.body.visibility === 'customer' ? 'შენიშვნა კლიენტისთვის' : 'შიდა შენიშვნა' };
  res.json(await returnDetails(req, req.params.id));
});
// @route POST /api/return-exchange-quote/:id  body: { items } — მხოლოდ გათვლა
const quoteExchange = asyncHandler(async (req, res) => {
  const { quote, creditMinor, totalMinor, differenceMinor } = await returns.quoteExchange(req.params.id, req.body);
  res.locals.audit = false;
  res.json({ lines: quote.lines, credit: fromMinor(creditMinor), total: fromMinor(totalMinor), difference: fromMinor(differenceMinor) });
});
// @route POST /api/return-exchange-create/:id  body: { items, paymentMethod?, bank?, expectedDifference?, stepUp }
const createExchange = asyncHandler(async (req, res) => {
  const request = await load(ReturnRequest, req.params.id, 'მოთხოვნა ვერ მოიძებნა');
  await confirmOperation(req, 'return-exchange-create');
  const order = await returns.createExchange(req.params.id, req.body, { staff: req.staff._id, name: staffName(req.staff) });
  res.locals.audit = { details: `${request.number} → შეკვეთა ${order.orderNumber}` };
  res.status(201).json(await returnDetails(req, req.params.id));
});

module.exports = {
  listTransactions, getTransaction, exportTransactions, confirmTransaction, syncTransactionStatus, resolveException,
  listRefunds, getRefund, getRefundOptions, createRefund, confirmRefund, cancelRefund,
  listReturns, getReturn, updateReturnStatus, inspectReturn, addReturnNote, quoteExchange, createExchange,
};
