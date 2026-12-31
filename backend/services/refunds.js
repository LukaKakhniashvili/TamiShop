const Order = require('../models/Order');
const PaymentTransaction = require('../models/PaymentTransaction');
const Refund = require('../models/Refund');
const ReturnRequest = require('../models/ReturnRequest');
const { getPaymentProvider } = require('./payments');
const ledger = require('./ledger');
const { emit, kick } = require('./notifications/outbox');
const { allocate, fromMinor, isMoney, toMinor } = require('../utils/money');
const { documentNumber } = require('../utils/numbers');
const { httpError, isId, text } = require('../utils/helpers');
const { inTransaction } = require('../utils/transaction');

/*
 * თანხის დაბრუნება. მარაგს არასდროს ცვლის — საქონელი დაბრუნების შემოწმებისას ბრუნდება (services/returns.js).
 *
 *   1. თანხა ტრანზაქციაზე იჯავშნება (refundPendingMinor) პირობითი განახლებით: პარალელური მოთხოვნები მიღებულზე მეტს ვერ დააბრუნებს.
 *   2. provider — ბანკის API (ახლა მხოლოდ სატესტო რეჟიმი); manual — თანამშრომელი ბანკის კაბინეტში აბრუნებს და აქ ადასტურებს.
 *   3. completed — თანხა დაბრუნდა; failed/cancelled — დაჯავშნილი თანხა თავისუფლდება.
 * პროვაიდერმა პასუხი თუ ვერ დააბრუნა, დაბრუნება processing-ში რჩება: შედეგი უცნობია და თანხა არ თავისუფლდება, სანამ თანამშრომელი არ გადაამოწმებს.
 */

/** შეკვეთის ხაზების ღირებულება ფასდაკლებების შემდეგ (თეთრი). გაცვლის კრედიტი ფასდაკლება არ არის */
const lineValues = (order) => {
  const gross = order.items.map((i) => toMinor(i.price) * i.quantity);
  // შეთავაზება მხოლოდ ზოგ ნივთს ეხებოდა: თითო ხაზს საკუთარი წილი აქვს
  if (order.items.length && order.items.every((i) => typeof i.discount === 'number')) return gross.map((g, i) => Math.max(0, g - toMinor(order.items[i].discount)));
  const discount = Math.min(toMinor(order.discounts?.bundle || 0) + toMinor(order.discounts?.promo || 0), gross.reduce((a, b) => a + b, 0));
  const shares = allocate(discount, gross);
  return gross.map((g, i) => g - shares[i]);
};
/** ერთი ხაზის from-დან quantity ცალის ღირებულება; ნაწილების ჯამი ყოველთვის ზუსტად ხაზის ღირებულებაა */
const unitsValue = (lineValue, purchased, from, quantity) => allocate(lineValue, Array(purchased).fill(1)).slice(from, from + quantity).reduce((a, b) => a + b, 0);

const OPEN_REFUNDS = ['pending', 'processing'];
const COUNTED = [...OPEN_REFUNDS, 'completed'];

/** რა არის უკვე დაბრუნებული ან პროცესში */
const refundedSoFar = async (orderId, session) => {
  const refunds = await Refund.find({ order: orderId, status: { $in: COUNTED } }).session(session || null).lean();
  const quantities = new Map();
  refunds.forEach((r) => r.items.forEach((i) => quantities.set(i.line, (quantities.get(i.line) || 0) + i.quantity)));
  return { quantities, deliveryMinor: refunds.reduce((s, r) => s + (r.deliveryMinor || 0), 0) };
};

/** ამ რელიზამდე გადახდილ შეკვეთას ჩანაწერი მისივე order.payment-იდან ექმნება; გადაუხდელს — არა */
const ensureTransaction = async (order, session) => {
  if (await PaymentTransaction.exists({ order: order._id }).session(session || null)) return;
  const p = order.payment || {};
  if (p.status !== 'paid') return;
  const total = toMinor(order.totalPrice);
  await ledger.createTransaction(order, { status: 'paid', paidMinor: total, paidAt: p.paidAt, sessionId: p.sessionId, mode: p.mode, providerReference: p.transactionId || '', origin: 'migration', source: 'legacy' }, session);
};

/** ფორმისთვის: რისი და რამდენის დაბრუნება შეიძლება */
const refundOptions = async (order) => {
  await ensureTransaction(order);
  const [transactions, done] = await Promise.all([PaymentTransaction.find({ order: order._id, status: { $in: ledger.RECEIVED } }).sort('createdAt').lean(), refundedSoFar(order._id)]);
  const values = lineValues(order);
  return {
    transactions: transactions.map((t) => ({ id: t._id, number: t.number, method: t.method, mode: t.mode, kind: t.kind, exception: t.exception?.type, paid: fromMinor(t.paidMinor), refundable: fromMinor(ledger.refundable(t)) })),
    items: order.items.map((item, line) => {
      const used = done.quantities.get(line) || 0;
      const units = allocate(values[line], Array(item.quantity).fill(1)).slice(used).map(fromMinor);
      return { line, name: item.name, variantLabel: item.variantLabel, sku: item.sku, purchased: item.quantity, available: item.quantity - used, units };
    }),
    delivery: fromMinor(Math.max(0, toMinor(order.delivery?.cost || 0) - done.deliveryMinor)),
  };
};

const channelOf = (transaction) => {
  if (transaction.kind !== 'payment' || transaction.method !== 'card' || !transaction.provider) return 'manual';
  try {
    return getPaymentProvider(transaction.provider, transaction.mode).refundPayment ? 'provider' : 'manual';
  } catch {
    return 'manual'; // ამ გარემოში პროვაიდერი მიუწვდომელია
  }
};

const amountField = (value, label) => {
  if (value === undefined || value === null || value === '') return 0;
  const n = Number(value);
  if (!isMoney(n)) throw httpError(400, `${label}: თანხა არასწორია`, { code: 'AMOUNT_INVALID' });
  return toMinor(n);
};

/** body: { transactionId, returnId?, items?: [{ line, quantity }], delivery?, other?, reason, idempotencyKey } — თანხები ლარში */
const createRefund = async (orderId, body, staff) => {
  const idempotencyKey = String(body.idempotencyKey || '');
  if (!/^[\w-]{16,64}$/.test(idempotencyKey)) throw httpError(400, 'მოთხოვნის გასაღები არასწორია', { code: 'IDEMPOTENCY_KEY_REQUIRED' });
  const reason = text(body.reason, 300);
  if (reason.length < 3) throw httpError(400, 'მიუთითეთ დაბრუნების მიზეზი', { code: 'REASON_REQUIRED' });
  const same = (r) => {
    if (String(r.order) !== String(orderId)) throw httpError(409, 'მოთხოვნის გასაღები უკვე გამოყენებულია', { code: 'IDEMPOTENCY_KEY_USED' });
    return { refund: r, created: false };
  };
  const existing = await Refund.findOne({ idempotencyKey });
  if (existing) return same(existing);

  let refund;
  try {
    refund = await inTransaction(async (session) => {
      const order = isId(String(orderId)) ? await Order.findById(orderId).session(session) : null;
      if (!order) throw httpError(404, 'შეკვეთა ვერ მოიძებნა');
      await Order.updateOne({ _id: order._id }, { $set: { updatedAt: new Date() } }, { session }); // ერთი შეკვეთის დაბრუნებები რიგრიგობით იქმნება
      await ensureTransaction(order, session);
      const transaction = isId(String(body.transactionId || '')) ? await PaymentTransaction.findOne({ _id: body.transactionId, order: order._id }).session(session) : null;
      if (!transaction) throw httpError(404, 'ტრანზაქცია ვერ მოიძებნა');

      const done = await refundedSoFar(order._id, session);
      const values = lineValues(order);
      const requested = new Map();
      for (const i of Array.isArray(body.items) ? body.items : []) {
        const [line, quantity] = [Number(i?.line), Number(i?.quantity)];
        if (!order.items[line] || !Number.isInteger(quantity) || quantity < 0 || requested.has(line)) throw httpError(400, 'ნივთების სია არასწორია', { code: 'REFUND_ITEMS_INVALID' });
        if (quantity) requested.set(line, quantity);
      }
      const items = [...requested].map(([line, quantity]) => {
        const item = order.items[line];
        const used = done.quantities.get(line) || 0;
        if (used + quantity > item.quantity) throw httpError(409, `${item.name}: დაბრუნება შეიძლება მხოლოდ ${item.quantity - used} ცალზე`, { code: 'REFUND_QUANTITY' });
        return { line, name: item.name, sku: item.sku, quantity, amountMinor: unitsValue(values[line], item.quantity, used, quantity) };
      });
      const deliveryMinor = amountField(body.delivery, 'მიწოდება');
      if (done.deliveryMinor + deliveryMinor > toMinor(order.delivery?.cost || 0)) throw httpError(409, 'მიწოდების თანხა გადახდილზე მეტია', { code: 'REFUND_DELIVERY' });
      const otherMinor = amountField(body.other, 'სხვა თანხა');
      const amountMinor = items.reduce((s, i) => s + i.amountMinor, 0) + deliveryMinor + otherMinor;
      if (amountMinor <= 0) throw httpError(400, 'მიუთითეთ დასაბრუნებელი თანხა', { code: 'AMOUNT_REQUIRED' });

      const reserved = await PaymentTransaction.findOneAndUpdate(
        { _id: transaction._id, status: { $in: ledger.RECEIVED }, $expr: { $gte: [{ $subtract: ['$paidMinor', { $add: ['$refundedMinor', '$refundPendingMinor', '$creditedMinor'] }] }, amountMinor] } },
        { $inc: { refundPendingMinor: amountMinor } },
        { session, returnDocument: 'after' }
      );
      if (!reserved) throw httpError(409, `თანხა აღემატება დასაბრუნებელ ნაშთს (${fromMinor(ledger.refundable(transaction))} ₾)`, { code: 'REFUND_EXCEEDS', refundable: fromMinor(ledger.refundable(transaction)) });

      let returnRequest = null;
      if (body.returnId) {
        returnRequest = isId(String(body.returnId)) ? await ReturnRequest.findOne({ _id: body.returnId, order: order._id }).session(session) : null;
        if (!returnRequest) throw httpError(404, 'დაბრუნების მოთხოვნა ვერ მოიძებნა');
        if (!['inspected', 'refund_pending'].includes(returnRequest.status)) throw httpError(409, 'თანხა საქონლის შემოწმების შემდეგ ბრუნდება', { code: 'RETURN_NOT_INSPECTED' });
        if (returnRequest.status === 'inspected') {
          returnRequest.status = 'refund_pending';
          returnRequest.statusHistory.push({ from: 'inspected', status: 'refund_pending', actor: 'admin', staff: staff._id, staffName: staff.name });
          await returnRequest.save({ session });
        }
      }
      const [created] = await Refund.create([{
        number: documentNumber('RF'), idempotencyKey, order: order._id, orderNumber: order.orderNumber, transaction: transaction._id, returnRequest: returnRequest?._id, returnNumber: returnRequest?.number, user: order.user,
        channel: channelOf(transaction), mode: transaction.mode, amountMinor, items, deliveryMinor, otherMinor, reason, history: [{ status: 'pending', staffName: staff.name }], createdBy: { staff: staff._id, name: staff.name },
      }], { session });
      return created;
    });
  } catch (err) {
    // იგივე მოთხოვნა პარალელურად უკვე შესრულდა (დუბლირებული გასაღები ან უკვე დაჯავშნილი თანხა)
    const parallel = await Refund.findOne({ idempotencyKey });
    if (parallel) return same(parallel);
    throw err;
  }
  if (refund.channel === 'provider') refund = await sendToProvider(refund);
  return { refund, created: true };
};

const sendToProvider = async (refund) => {
  const claimed = await Refund.findOneAndUpdate({ _id: refund._id, status: 'pending' }, { $set: { status: 'processing' }, $push: { history: { from: 'pending', status: 'processing', at: new Date() } } }, { returnDocument: 'after' });
  if (!claimed) return Refund.findById(refund._id);
  const transaction = await PaymentTransaction.findById(refund.transaction).lean();
  try {
    const result = await getPaymentProvider(transaction.provider, transaction.mode).refundPayment({ sessionId: transaction.sessionId, amountMinor: refund.amountMinor, currency: refund.currency, refundNumber: refund.number });
    if (result.status === 'completed') return await finish(refund._id, 'completed', { reference: result.reference });
    if (result.status === 'failed') return await finish(refund._id, 'failed', { failure: result.message });
  } catch (err) {
    // შედეგი უცნობია: შესაძლოა თანხა უკვე დაბრუნდა. თანამშრომელი ბანკში ამოწმებს და ხელით ადასტურებს
    console.error(`[refunds] ${refund.number} provider call failed:`, err.name);
    await Refund.updateOne({ _id: refund._id }, { $set: { failure: 'პროვაიდერის პასუხი ვერ მივიღეთ - გადაამოწმეთ ბანკში' } });
  }
  return Refund.findById(refund._id);
};

/** შეკვეთის შეჯამება ყველა ტრანზაქციიდან: დუბლირებული გადახდის დაბრუნება შეკვეთას „დაბრუნებულად" არ აქცევს */
const summarize = async (orderId, session) => {
  const [order, transactions] = await Promise.all([Order.findById(orderId).session(session), PaymentTransaction.find({ order: orderId, status: { $in: ledger.RECEIVED }, kind: 'payment' }).session(session).lean()]);
  const net = transactions.reduce((s, t) => s + t.paidMinor - t.refundedMinor, 0);
  const total = toMinor(order.totalPrice);
  const refunded = Math.max(0, total - net);
  const settled = net <= (order.status === 'cancelled' ? 0 : total);
  await Order.updateOne({ _id: orderId }, { $set: { refundedTotal: fromMinor(refunded), 'payment.status': net <= 0 ? 'refunded' : refunded ? 'partially_refunded' : 'paid' }, ...(settled ? { $unset: { 'payment.refundRequired': 1 } } : {}) }, { session });
  return order;
};

/** საბოლოო მდგომარეობა — ერთხელ. outcome: completed | failed | cancelled */
const finish = async (refundId, outcome, { staff, reference = '', failure = '' } = {}) => {
  const from = outcome === 'cancelled' ? ['pending'] : OPEN_REFUNDS;
  const refund = await inTransaction(async (session) => {
    const current = await Refund.findById(refundId).session(session);
    if (!current || !from.includes(current.status)) return null;
    const { amountMinor } = current;
    current.history.push({ from: current.status, status: outcome, staffName: staff?.name });
    current.status = outcome;
    if (reference) current.providerReference = text(reference, 100);
    current.failure = text(failure, 200);
    if (staff) current.confirmedBy = { staff: staff._id, name: staff.name, at: new Date() };
    if (outcome === 'completed') current.completedAt = new Date();
    await current.save({ session });

    const transaction = await PaymentTransaction.findOneAndUpdate({ _id: current.transaction, refundPendingMinor: { $gte: amountMinor } }, { $inc: { refundPendingMinor: -amountMinor, ...(outcome === 'completed' ? { refundedMinor: amountMinor } : {}) } }, { session, returnDocument: 'after' });
    if (!transaction) throw httpError(409, 'ტრანზაქციის თანხა დაბრუნებას არ ემთხვევა', { code: 'LEDGER_MISMATCH' });
    if (outcome === 'completed') {
      const full = transaction.refundedMinor >= transaction.paidMinor;
      const resolve = full && transaction.exception?.at && !transaction.exception.resolvedAt;
      await ledger.transition(transaction._id, full ? 'refunded' : 'partially_refunded', { source: 'refund', set: resolve ? { 'exception.resolvedAt': new Date(), 'exception.resolution': `თანხა დაბრუნდა: ${current.number}` } : {} }, session);
      if (transaction.kind === 'payment') await summarize(current.order, session);
      await emit('refund.completed', { key: `refund/${current._id}`, order: current.order, user: current.user, data: { refundAmount: fromMinor(amountMinor) } }, session);
      await settleReturn(current, session);
    } else if (outcome === 'failed') {
      await emit('staff.refund_failed', { key: `refund-failed/${current._id}`, order: current.order, data: { orderNumber: current.orderNumber, link: { type: 'refund', id: String(current._id) } } }, session);
    }
    return current;
  });
  if (!refund) throw httpError(409, 'დაბრუნების სტატუსი უკვე შეიცვალა', { code: 'REFUND_STATUS_CONFLICT' });
  kick();
  return refund;
};

/** ბოლო დაბრუნების შემდეგ მოთხოვნა სრულდება */
const settleReturn = async (refund, session) => {
  if (!refund.returnRequest) return;
  if (await Refund.exists({ returnRequest: refund.returnRequest, status: { $in: OPEN_REFUNDS } }).session(session)) return;
  await require('./returns').completeReturn(refund.returnRequest, session);
};

const loadRefund = async (id) => {
  const refund = isId(String(id)) ? await Refund.findById(id) : null;
  if (!refund) throw httpError(404, 'დაბრუნება ვერ მოიძებნა');
  return refund;
};
/** ბანკში შესრულებული დაბრუნების დადასტურება; ნომერი სავალდებულოა, რომ შემდეგ მოიძებნოს */
const confirmRefund = async (id, { reference }, staff) => {
  const refund = await loadRefund(id);
  if (!text(reference, 100)) throw httpError(400, 'მიუთითეთ ბანკის ოპერაციის ნომერი', { code: 'REFERENCE_REQUIRED' });
  if (refund.channel === 'provider' && refund.status === 'pending') throw httpError(409, 'დაბრუნება ჯერ პროვაიდერს არ გადაეცა', { code: 'REFUND_STATUS_CONFLICT' });
  return finish(id, 'completed', { staff, reference });
};
const failRefund = async (id, { reason }, staff) => {
  const refund = await loadRefund(id);
  if (!text(reason, 200)) throw httpError(400, 'მიუთითეთ მიზეზი', { code: 'REASON_REQUIRED' });
  return finish(id, refund.status === 'pending' ? 'cancelled' : 'failed', { staff, failure: reason });
};

module.exports = { lineValues, unitsValue, refundOptions, ensureTransaction, createRefund, confirmRefund, failRefund };
