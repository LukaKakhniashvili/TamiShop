const Order = require('../models/Order');
const PaymentTransaction = require('../models/PaymentTransaction');
const { CURRENCY } = require('../constants/checkout');
const { documentNumber } = require('../utils/numbers');
const { toMinor } = require('../utils/money');

/*
 * გადახდის ჟურნალი. ტრანზაქციის სტატუსი მხოლოდ აქედან იცვლება, პირობითი განახლებით: ვადაგადაცილებული ან განმეორებული შეტყობინება
 * უკან ვერ დააბრუნებს.
 *
 *   pending     → processing | paid | failed | cancelled | expired
 *   processing  → paid | failed | cancelled | expired
 *   failed, cancelled, expired → paid   მხოლოდ პროვაიდერის დადასტურებით: თანხა რეალურად მივიდა და არ უნდა დაიკარგოს
 *   paid        → partially_refunded → refunded
 */
const FROM = {
  processing: ['pending'],
  paid: ['pending', 'processing'],
  failed: ['pending', 'processing'],
  cancelled: ['pending', 'processing'],
  expired: ['pending', 'processing'],
  partially_refunded: ['paid', 'partially_refunded'],
  refunded: ['paid', 'partially_refunded'],
};
const PROVIDER_CONFIRMED = [...FROM.paid, 'failed', 'cancelled', 'expired'];
const RECEIVED = ['paid', 'partially_refunded', 'refunded']; // თანხა ჩარიცხულია
const OPEN = ['pending', 'processing'];

const createTransaction = async (order, fields, session) => {
  const [created] = await PaymentTransaction.create(
    [{
      number: documentNumber('PT'), order: order._id, orderNumber: order.orderNumber || '', user: order.user, method: order.payment.method, provider: order.payment.provider,
      expectedMinor: toMinor(order.totalPrice), currency: CURRENCY, status: 'pending', ...fields,
      history: [{ status: fields.status || 'pending', source: fields.source || 'checkout' }],
    }],
    { session }
  );
  return created;
};

/** პირობითი გადასვლა; null — სტატუსი უკვე სხვაა და გადასვლა დაუშვებელია */
const transition = async (id, to, { source, set = {}, from = FROM[to] }, session) => {
  const current = await PaymentTransaction.findById(id).session(session || null).select('status').lean();
  if (!current || !from.includes(current.status)) return null;
  return PaymentTransaction.findOneAndUpdate(
    { _id: id, status: current.status },
    { $set: { status: to, ...set }, $push: { history: { from: current.status, status: to, source, at: new Date() } } },
    { returnDocument: 'after', session }
  );
};

/** ღია (გადაუხდელი) ტრანზაქციების დახურვა შეკვეთის გაუქმებისას */
const closeOpen = async (orderId, to, source, session) => {
  for (const t of await PaymentTransaction.find({ order: orderId, status: { $in: OPEN } }).select('_id').session(session || null).lean()) await transition(t._id, to, { source }, session);
};

/** კურიერთან გადახდა და სხვა ხელით დადასტურებული: მიმდინარე ღია ტრანზაქცია → paid. ძველ შეკვეთას ჩანაწერი აქ ექმნება */
const markPaid = async (order, { source, manual, paidAt = new Date() }, session) => {
  const open = (await PaymentTransaction.findOne({ order: order._id, status: { $in: OPEN } }).sort('-createdAt').session(session || null)) || (await createTransaction(order, { source }, session));
  return transition(open._id, 'paid', { source, set: { paidMinor: open.expectedMinor, paidAt, ...(manual ? { manual } : {}) } }, session);
};

/** ბანკის სესიის ტრანზაქცია; ამ რელიზამდე დაწყებულ გადახდას ჩანაწერი პირველივე შემოწმებისას ექმნება */
const transactionOfSession = async (sessionId, provider) => {
  const found = await PaymentTransaction.findOne({ sessionId, ...(provider ? { provider } : {}) });
  if (found) return found;
  const order = await Order.findOne({ 'payment.sessionId': sessionId, ...(provider ? { 'payment.provider': provider } : {}) });
  if (!order || !['pending', 'failed', 'cancelled'].includes(order.payment.status)) return null;
  try {
    return await createTransaction(order, { sessionId, mode: order.payment.mode || 'live', status: order.payment.status, source: 'legacy' });
  } catch (err) {
    if (err.code === 11000) return PaymentTransaction.findOne({ sessionId });
    throw err;
  }
};

const setException = (id, type, session) => PaymentTransaction.updateOne({ _id: id, 'exception.at': null }, { $set: { exception: { type, at: new Date() } } }, { session });

/** რამდენის დაბრუნება შეიძლება კიდევ (თეთრი) */
const refundable = (t) => (RECEIVED.includes(t.status) ? t.paidMinor - t.refundedMinor - t.refundPendingMinor - t.creditedMinor : 0);

module.exports = { FROM, PROVIDER_CONFIRMED, RECEIVED, OPEN, createTransaction, transition, closeOpen, markPaid, transactionOfSession, setException, refundable };
