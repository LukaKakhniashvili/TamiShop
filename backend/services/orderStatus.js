const Order = require('../models/Order');
const StaffUser = require('../models/StaffUser');
const { ORDER_STATUSES, ORDER_STATUS_LABELS, transitionsOf, FULFILLMENT_LABELS, FULFILLMENT_OF_STATUS, FULFILLMENT_TRANSITIONS, fulfillmentOf } = require('../constants/orderStatus');
const { deductOrder, releaseOrderResources } = require('./orderInventory');
const { emit, kick } = require('./notifications/outbox');
const { resolveAccess } = require('./staffAccess');
const ledger = require('./ledger');
const { httpError, isId, text } = require('../utils/helpers');
const { inTransaction } = require('../utils/transaction');

/*
 * შეკვეთის ეტაპები, მიწოდება და პასუხისმგებელი — ერთი შეკვეთისთვისაც და მასობრივი მოქმედებისთვისაც ერთი და იგივე წესები.
 * actor: { staff, name, can(permission) }. უფლებას გამომძახებელი ამოწმებს can-ით: მასობრივ მოქმედებაში ერთი უარყოფილი შეკვეთა დანარჩენს არ აჩერებს.
 */

/** თითო სტატუსს თავისი უფლება აქვს; გაუქმება დამოუკიდებელია */
const statusPermission = (status) => (status === 'cancelled' ? 'orders.cancel' : `orders.status.${status}`);
// ამ ეტაპიდან საქონელი უკვე გასულია საწყობიდან
const AFTER_DISPATCH = ['shipped'];
/** ონლაინ გადასახდელი შეკვეთა გადახდამდე არ მუშავდება */
const awaitsPayment = (order) => ['card', 'bank_transfer'].includes(order.payment?.method) && !ledger.RECEIVED.includes(order.payment.status);

const findOrder = async (id) => {
  const order = isId(id) ? await Order.findById(id) : null;
  if (!order) throw httpError(404, 'შეკვეთა ვერ მოიძებნა');
  return order;
};
const conflict = () => httpError(409, 'შეკვეთის სტატუსი უკვე შეიცვალა. განაახლეთ მონაცემები და სცადეთ თავიდან.', { code: 'ORDER_STATUS_CONFLICT' });

/** რა გადასვლებია ახლა შესაძლებელი (უფლებების გარეშე) */
const availableTransitions = (order) => transitionsOf(order).filter((s) => s === 'cancelled' || !awaitsPayment(order));

/** @returns {{ order, previous, returned }} */
const changeStatus = async (id, { status, currentStatus, stockReturned, reason }, actor) => {
  if (!ORDER_STATUSES.includes(status)) throw httpError(400, 'არასწორი სტატუსი');
  const order = await findOrder(id);
  const previous = order.status;
  if (previous === 'cancelled') throw httpError(409, 'შეკვეთა გაუქმებულია და მისი სტატუსი აღარ იცვლება', { code: 'ORDER_CANCELLED' });
  if (currentStatus !== undefined && currentStatus !== previous) throw conflict();
  if (!transitionsOf(order).includes(status)) {
    const hint = previous === 'completed' && status === 'cancelled' ? '. დასრულებული შეკვეთისთვის გამოიყენეთ დაბრუნების პროცესი' : '';
    throw httpError(409, `სტატუსის ცვლილება დაუშვებელია: ${ORDER_STATUS_LABELS[previous]} → ${ORDER_STATUS_LABELS[status]}${hint}`, { code: 'INVALID_STATUS_TRANSITION' });
  }
  if (status !== 'cancelled' && awaitsPayment(order)) throw httpError(409, 'შეკვეთა გადახდას ელოდება - დამუშავება გადახდის დადასტურების შემდეგ შეიძლება', { code: 'PAYMENT_REQUIRED' });

  const now = new Date();
  const cancelled = status === 'cancelled';
  // კურიერთან გადახდა ითვლება გადახდილად, როცა შეკვეთა ჩაბარდა; სხვა შემთხვევაში გადახდის სტატუსი დამოუკიდებელია
  const collected = status === 'completed' && order.payment?.method === 'cod' && order.payment.status === 'pay_on_delivery';
  const returned = !AFTER_DISPATCH.includes(previous) || stockReturned === true;
  const set = {
    status,
    'fulfillment.status': cancelled && previous === 'shipped' && returned ? 'returned' : FULFILLMENT_OF_STATUS[status],
    'fulfillment.at': now,
    ...(status === 'shipped' && !order.fulfillment?.dispatchedAt ? { 'fulfillment.dispatchedAt': now } : {}),
    ...(status === 'completed' && !order.fulfillment?.deliveredAt ? { 'fulfillment.deliveredAt': now } : {}),
    ...(collected ? { 'payment.status': 'paid', 'payment.paidAt': now } : {}),
    // თანხა უკვე მიღებულია: გაუქმება მას ავტომატურად არ აბრუნებს
    ...(cancelled && ledger.RECEIVED.includes(order.payment?.status) && order.payment.status !== 'refunded' && order.payment.method !== 'exchange' ? { 'payment.refundRequired': true } : {}),
  };
  const by = { staff: actor.staff, staffName: actor.name, source: 'order' };
  const updated = await inTransaction(async (session) => {
    // ატომურად: სტატუსი იცვლება მხოლოდ მაშინ, თუ ბაზაში ჯერ კიდევ previous-ია — პარალელური მოთხოვნებიდან ერთი სრულდება
    const changed = await Order.findOneAndUpdate(
      { _id: order._id, status: previous, ...(status !== 'cancelled' ? { 'payment.status': order.payment?.status } : {}) },
      { $set: set, $push: { statusHistory: { from: previous, status, actor: 'admin', admin: actor.staff, adminName: actor.name, ...(text(reason, 300) ? { reason: text(reason, 300) } : {}) } } },
      { returnDocument: 'after', session }
    );
    if (!changed) throw conflict();
    if (cancelled) {
      await releaseOrderResources(order._id, { ...by, returned }, session);
      await ledger.closeOpen(order._id, 'cancelled', 'staff', session);
      if (order.exchangeOf?.returnNumber) await require('./returns').releaseExchangeCredit(order, session);
    } else await deductOrder(order._id, { ...by, reason: ORDER_STATUS_LABELS[status] }, session); // უკვე ჩამოწერილს არაფერი ემატება
    if (collected) await ledger.markPaid(changed, { source: 'delivery', paidAt: now }, session);
    await emit(`order.${status}`, { key: `order-status/${order._id}/${status}`, order: order._id, user: order.user }, session);
    return changed;
  });
  kick();
  return { order: updated, previous, returned };
};

const dateField = (value, label) => {
  if (value === null || value === '') return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime()) || date.getFullYear() < 2015 || date.getFullYear() > 2100) throw httpError(400, `${label}: თარიღი არასწორია`, { code: 'DATE_INVALID' });
  return date;
};
const trackingUrl = (value) => {
  const url = text(value, 500);
  if (!url) return '';
  try {
    const parsed = new URL(url);
    if (['http:', 'https:'].includes(parsed.protocol) && !parsed.username && !parsed.password) return parsed.href;
  } catch { /* ქვემოთ */ }
  throw httpError(400, 'თვალყურის ბმული უნდა იწყებოდეს http:// ან https://-ით', { code: 'TRACKING_URL_INVALID' });
};

/** მიწოდების დეტალები და მდგომარეობა. შეკვეთის სტატუსს არ ცვლის */
const updateFulfillment = async (id, body, actor) => {
  const order = await findOrder(id);
  if (order.status === 'cancelled') throw httpError(409, 'შეკვეთა გაუქმებულია', { code: 'ORDER_CANCELLED' });
  const before = order.toObject().fulfillment || {};
  const set = {};
  for (const [field, max] of [['courier', 100], ['trackingNumber', 100], ['internalNote', 500], ['customerNote', 500]]) if (body[field] !== undefined) set[field] = text(body[field], max);
  if (body.trackingUrl !== undefined) set.trackingUrl = trackingUrl(body.trackingUrl);
  for (const [field, label] of [['dispatchedAt', 'გაგზავნა'], ['estimatedAt', 'სავარაუდო ჩაბარება'], ['deliveredAt', 'ჩაბარება']]) if (body[field] !== undefined) set[field] = dateField(body[field], label);
  const current = fulfillmentOf(order);
  const { status } = body;
  const changes = status !== undefined && status !== current;
  if (changes) {
    if (order.status !== 'shipped' || !FULFILLMENT_TRANSITIONS[current]?.includes(status)) {
      throw httpError(409, `მიწოდების სტატუსის ცვლილება დაუშვებელია: ${FULFILLMENT_LABELS[current]} → ${FULFILLMENT_LABELS[status] || status}`, { code: 'INVALID_FULFILLMENT_TRANSITION' });
    }
    Object.assign(set, { status, at: new Date() });
    if (status === 'delivered' && !set.deliveredAt && !before.deliveredAt) set.deliveredAt = new Date();
  }
  const dispatched = set.dispatchedAt ?? before.dispatchedAt;
  const delivered = set.deliveredAt ?? before.deliveredAt;
  if (dispatched && delivered && delivered < dispatched) throw httpError(400, 'ჩაბარების თარიღი გაგზავნამდე ვერ იქნება', { code: 'DATE_INVALID' });

  const updated = await inTransaction(async (session) => {
    const result = await Order.findOneAndUpdate(
      { _id: order._id, status: order.status, updatedAt: order.updatedAt },
      { $set: Object.fromEntries(Object.entries(set).map(([k, v]) => [`fulfillment.${k}`, v])) },
      { returnDocument: 'after', session }
    );
    if (!result) throw conflict();
    // ხელახლა ცდის შემდეგ მეორე „ვერ ჩაბარდა" ახალი მოვლენაა — გასაღებში დროა
    if (changes && status === 'delivered') await emit('order.delivered', { key: `fulfillment/${order._id}/delivered`, order: order._id, user: order.user }, session);
    if (changes && status === 'failed') await emit('staff.delivery_issue', { key: `fulfillment/${order._id}/failed/${set.at.getTime()}`, order: order._id, data: { orderNumber: order.orderNumber } }, session);
    return result;
  });
  kick();
  return { order: updated, before, after: updated.toObject().fulfillment, actor };
};

/** პასუხისმგებელი: მოქმედი თანამშრომელი, რომელსაც შეკვეთების ნახვა შეუძლია; null — მოხსნა */
const resolveAssignee = async (staffId) => {
  if (staffId === null) return null;
  const staff = isId(staffId) ? await StaffUser.findOne({ _id: staffId, isActive: true }).select('firstName lastName email role roleId') : null;
  const access = staff && (await resolveAccess(staff));
  if (!access?.permissions.has('orders.view')) throw httpError(400, 'თანამშრომელი ვერ მოიძებნა ან შეკვეთების უფლება არ აქვს', { code: 'ASSIGNEE_INVALID' });
  return { staff: staff._id, name: `${staff.firstName || ''} ${staff.lastName || ''}`.trim() || staff.email, at: new Date() };
};
const assignOrder = async (id, assignee) => {
  if (!isId(id)) throw httpError(404, 'შეკვეთა ვერ მოიძებნა');
  const previous = await Order.findOneAndUpdate({ _id: id }, assignee ? { $set: { assignee } } : { $unset: { assignee: 1 } }, { returnDocument: 'before' }).select('orderNumber assignee');
  if (!previous) throw httpError(404, 'შეკვეთა ვერ მოიძებნა');
  return previous;
};

const MAX_BULK = 100;
/** ყველა შეკვეთა დამოუკიდებლად: ერთის შეცდომა დანარჩენს არ აჩერებს, ანგარიში კი ყველას შედეგს აჩვენებს */
const bulk = async (ids, run) => {
  const unique = [...new Set((Array.isArray(ids) ? ids : []).map(String))];
  if (!unique.length || unique.some((id) => !isId(id))) throw httpError(400, 'მონიშნეთ შეკვეთები', { code: 'BULK_EMPTY' });
  if (unique.length > MAX_BULK) throw httpError(400, `ერთდროულად მაქსიმუმ ${MAX_BULK} შეკვეთა`, { code: 'BULK_LIMIT' });
  const numbers = new Map((await Order.find({ _id: { $in: unique } }).select('orderNumber').lean()).map((o) => [String(o._id), o.orderNumber || `#${String(o._id).slice(-6).toUpperCase()}`]));
  const results = [];
  for (const id of unique) {
    try {
      await run(id);
      results.push({ id, orderNumber: numbers.get(id), ok: true });
    } catch (err) {
      if (!err.statusCode) console.error('[orders] bulk item failed:', err.message);
      results.push({ id, orderNumber: numbers.get(id) || id, ok: false, code: err.details?.code || 'ERROR', message: err.statusCode ? err.message : 'მოქმედება ვერ შესრულდა' });
    }
  }
  const succeeded = results.filter((r) => r.ok).length;
  return { total: results.length, succeeded, failed: results.length - succeeded, results };
};

module.exports = { statusPermission, awaitsPayment, availableTransitions, findOrder, changeStatus, updateFulfillment, resolveAssignee, assignOrder, bulk, MAX_BULK };
