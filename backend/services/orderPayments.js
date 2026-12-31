const Order = require('../models/Order');
const PaymentTransaction = require('../models/PaymentTransaction');
const User = require('../models/User');
const { getPaymentProvider } = require('./payments');
const { RESERVATION_MINUTES, countSales, deductOrder, releaseOrderResources } = require('./orderInventory');
const ledger = require('./ledger');
const { emit, kick } = require('./notifications/outbox');
const { orderUrl, clientUrl } = require('./links');
const { storeConfig } = require('./storeSettings');
const { CURRENCY } = require('../constants/checkout');
const { toMinor } = require('../utils/money');
const { inTransaction } = require('../utils/transaction');
const { httpError } = require('../utils/helpers');

/*
 * გადახდა და შეკვეთა ერთად. order.payment მიმდინარე შეჯამებაა; თითო მცდელობა ცალკე ტრანზაქციაა (services/ledger.js).
 *
 * კურიერი: შეკვეთა მაშინვე დადასტურებულია. ბარათი: მხოლოდ ბანკის დადასტურების შემდეგ. გადარიცხვა: თანამშრომელი ადასტურებს თანხის მიღებას.
 */

/** ონლაინ ან გადარიცხვით გადაუხდელი შეკვეთის მარაგი რამდენ ხანს ინახება */
const reservationDeadline = async (method) => {
  const { reservationMinutes, transferExpiryHours } = (await storeConfig()).commerce;
  const minutes = method === 'bank_transfer' ? transferExpiryHours * 60 : reservationMinutes ?? RESERVATION_MINUTES;
  return new Date(Date.now() + minutes * 60 * 1000);
};

/** დადასტურების შემდეგ, ერთხელ: გაყიდვების მთვლელი და პროფილის ცარიელი ველების შევსება. შენახული მისამართი და სახელი არ იცვლება */
const applyConfirmedOrderEffects = async (order) => {
  const firstTime = await Order.findOneAndUpdate({ _id: order._id, salesCounted: { $ne: true } }, { $set: { salesCounted: true }, $unset: { reservationExpiresAt: 1 } });
  if (!firstTime) return;
  await countSales(order.items);
  if (!order.user) return;
  const { firstName, lastName, address } = order.customerInfo;
  await User.updateOne({ _id: order.user, firstName: { $in: [null, ''] } }, { $set: { firstName, lastName } });
  if (address?.street) await User.updateOne({ _id: order.user, 'address.street': { $in: [null, ''] } }, { $set: { address: { city: address.city, street: address.street, postalCode: address.postalCode } } });
};

/** წერილი და შეტყობინება ერთხელ: გასაღები შეკვეთისაა */
const emitConfirmed = (order, session) => emit('order.confirmed', { key: `order-confirmation/${order._id}`, order: order._id, user: order.user }, session);

/** ბანკის გადახდის სესიის შექმნა (ან თავიდან ცდა იმავე შეკვეთისთვის, შესაძლოა სხვა ბანკით) */
const startCardPayment = async (order, bankId, { baseUrl }) => {
  const provider = getPaymentProvider(bankId);
  const returnUrl = (result) => `${clientUrl()}/payment/return?order=${order._id}&result=${encodeURIComponent(result)}`;
  const callbackUrl = `${process.env.PUBLIC_API_URL || baseUrl}/api/payments/callback/${bankId}`;
  const { sessionId, paymentUrl } = await provider.createPayment({ order, amount: order.totalPrice, currency: CURRENCY, returnUrl, callbackUrl, baseUrl });
  if (!sessionId || !paymentUrl) throw new Error('ბანკმა გადახდის გვერდი ვერ შექმნა');

  const deadline = order.stockReserved ? await reservationDeadline('card') : null; // პროცესის განმავლობაში მარაგი დაჯავშნილი რჩება
  await inTransaction(async (session) => {
    const updated = await Order.findOneAndUpdate(
      { _id: order._id, status: 'pending', 'payment.status': { $in: ['pending', 'processing', 'failed', 'cancelled', 'expired'] } },
      { $set: { 'payment.provider': bankId, 'payment.mode': provider.mode, 'payment.sessionId': sessionId, 'payment.status': 'pending', 'payment.failureReason': '', ...(deadline ? { reservationExpiresAt: deadline } : {}) } },
      { returnDocument: 'after', session }
    );
    if (!updated) throw httpError(409, 'შეკვეთის გადახდა ვეღარ დაიწყება. განაახლეთ გვერდი.', { code: 'ORDER_NOT_PAYABLE' });
    // წინა მცდელობა იხურება; თუ მაინც გადაიხადეს, syncTransaction თანხას არ დაკარგავს
    await ledger.closeOpen(order._id, 'cancelled', 'retry', session);
    await ledger.createTransaction(updated, { sessionId, mode: provider.mode, provider: bankId, source: 'checkout' }, session);
  });
  return { sessionId, paymentUrl, provider: bankId, mode: provider.mode };
};

/** პროვაიდერის პასუხი შეკვეთას უნდა ემთხვეოდეს; ველი, რომელსაც ბანკი არ აბრუნებს, არ მოწმდება */
const mismatchOf = (transaction, result) => {
  if (result.orderRef && transaction.orderNumber && result.orderRef !== transaction.orderNumber) return 'reference_mismatch';
  if (result.currency && result.currency !== transaction.currency) return 'currency_mismatch';
  if (result.amount !== undefined && toMinor(result.amount) !== transaction.expectedMinor) return 'amount_mismatch';
  return null;
};

const staffException = (transaction, order, session) =>
  emit('staff.payment_exception', { key: `payment-exception/${transaction._id}`, order: order._id, data: { orderNumber: order.orderNumber, link: { type: 'transaction', id: String(transaction._id) } } }, session);

const settlePaid = async (transaction, result) => {
  const paidAt = new Date();
  const mismatch = mismatchOf(transaction, result);
  return inTransaction(async (session) => {
    const paid = await ledger.transition(transaction._id, 'paid', {
      source: 'provider',
      from: ledger.PROVIDER_CONFIRMED,
      set: { paidMinor: result.amount !== undefined ? toMinor(result.amount) : transaction.expectedMinor, paidAt, providerReference: String(result.transactionId || ''), failure: '' },
    }, session);
    if (!paid) return null; // უკვე დაფიქსირებულია — მეორედ არაფერი სრულდება
    const set = { 'payment.paidAt': paidAt, 'payment.provider': transaction.provider, 'payment.mode': transaction.mode, 'payment.sessionId': transaction.sessionId };
    if (result.transactionId) set['payment.transactionId'] = String(result.transactionId);
    if (result.card?.brand) set['payment.cardBrand'] = result.card.brand;
    if (result.card?.last4) set['payment.cardLast4'] = result.card.last4;

    // გადახდა და მარაგის ჩამოწერა ერთად ფიქსირდება: რეზერვის ვადის გასვლა იმავე შეკვეთას ცვლის, ამიტომ ორიდან მხოლოდ ერთი სრულდება
    const order = mismatch ? null : await Order.findOneAndUpdate(
      { _id: transaction.order, status: { $ne: 'cancelled' }, 'payment.status': { $nin: ledger.RECEIVED } },
      { $set: { ...set, 'payment.status': 'paid' }, $unset: { 'payment.failureReason': 1 } },
      { returnDocument: 'after', session }
    );
    if (order) {
      await ledger.closeOpen(order._id, 'cancelled', 'superseded', session);
      await deductOrder(order._id, { source: 'payment', reason: 'ონლაინ გადახდა' }, session);
      await emitConfirmed(order, session);
      // დადასტურების წერილი უკვე შეიცავს გადახდას — მეორე წერილი საჭირო არ არის
      await emit('payment.succeeded', { key: `payment/${transaction._id}`, order: order._id, user: order.user, data: { inAppOnly: true } }, session);
      return { order, confirmed: true };
    }

    // თანხა მივიდა, მაგრამ შეკვეთა მას ვერ იღებს: გაუქმებულია, უკვე გადახდილია ან თანხა არ ემთხვევა. წყვეტს თანამშრომელი
    const current = await Order.findById(transaction.order).session(session);
    const cancelled = current.status === 'cancelled';
    await ledger.setException(transaction._id, mismatch || (cancelled ? 'late_payment' : 'duplicate_payment'), session);
    if (cancelled || mismatch) {
      Object.assign(set, { 'payment.refundRequired': true, 'payment.failureReason': cancelled ? 'გადახდა შესრულდა უკვე გაუქმებულ შეკვეთაზე - საჭიროა თანხის დაბრუნება' : 'მიღებული თანხა შეკვეთას არ ემთხვევა - საჭიროა შემოწმება', ...(cancelled ? { 'payment.status': 'paid' } : {}) });
      await Order.updateOne({ _id: current._id }, { $set: set }, { session });
    } else await Order.updateOne({ _id: current._id }, { $set: { 'payment.refundRequired': true } }, { session });
    await staffException(transaction, current, session);
    console.warn(`[payments] exception on ${current.orderNumber}: ${mismatch || (cancelled ? 'late_payment' : 'duplicate_payment')}`);
    return { order: current, confirmed: false };
  });
};

/**
 * სტატუსის სინქრონიზაცია ბანკთან. ყოველთვის ბანკის API-ს ვეკითხებით — არასდროს ვენდობით ბრაუზერის ან callback-ის შინაარსს.
 * პარალელური callback და კლიენტის შემოწმება შედეგს მხოლოდ ერთხელ აფიქსირებს.
 * @returns 'processed' | 'ignored' | 'pending'
 */
const syncTransaction = async (transaction) => {
  if (transaction.method !== 'card' || !transaction.sessionId || ledger.RECEIVED.includes(transaction.status)) return 'ignored';
  const result = await getPaymentProvider(transaction.provider, transaction.mode).getPaymentStatus(transaction.sessionId);

  if (result.status === 'paid') {
    const settled = await settlePaid(transaction, result);
    if (settled?.confirmed) await applyConfirmedOrderEffects(settled.order);
    kick();
    return settled ? 'processed' : 'ignored';
  }
  if (result.status === 'processing') return (await ledger.transition(transaction._id, 'processing', { source: 'provider' })) ? 'processed' : 'ignored';
  if (['failed', 'cancelled', 'expired'].includes(result.status)) {
    const failure = String(result.message || { failed: 'გადახდა უარყოფილია', cancelled: 'გადახდა გაუქმდა', expired: 'გადახდის ვადა ამოიწურა' }[result.status]).slice(0, 200);
    const changed = await inTransaction(async (session) => {
      const closed = await ledger.transition(transaction._id, result.status, { source: 'provider', set: { failure } }, session);
      if (!closed) return null;
      await Order.updateOne({ _id: transaction.order, 'payment.sessionId': transaction.sessionId, 'payment.status': { $in: ledger.OPEN } }, { $set: { 'payment.status': result.status, 'payment.failureReason': failure } }, { session });
      // კლიენტმა თვითონ გააუქმა — შეტყობინება ზედმეტია
      if (result.status === 'failed') await emit('payment.failed', { key: `payment-failed/${transaction._id}`, order: transaction.order, user: transaction.user }, session);
      return closed;
    });
    kick();
    return changed ? 'processed' : 'ignored';
  }
  return 'pending';
};

/** შეკვეთის მიმდინარე სესიის შემოწმება; აბრუნებს განახლებულ შეკვეთას */
const syncCardPayment = async (order) => {
  const p = order.payment || {};
  if (p.method !== 'card' || !p.sessionId || ledger.RECEIVED.includes(p.status)) return order;
  const transaction = await ledger.transactionOfSession(p.sessionId);
  if (!transaction) return order;
  const result = await syncTransaction(transaction);
  return result === 'pending' ? order : Order.findById(order._id);
};

/**
 * გადაუხდელი შეკვეთის გაუქმება კლიენტის ან ვადის გამო. ძველი სესიით გადახდა შეკვეთას აღარ ადასტურებს.
 * @returns {{ order, alreadyPaid: boolean }}
 */
const cancelUnpaidOrder = async (order, reason = 'მომხმარებელმა გააუქმა', actor = 'customer') => {
  const expired = actor === 'system';
  const updated = await inTransaction(async (session) => {
    const paymentStatus = expired ? 'expired' : 'cancelled';
    const cancelled = await Order.findOneAndUpdate(
      { _id: order._id, 'payment.status': { $nin: ledger.RECEIVED }, status: 'pending' },
      {
        $set: { status: 'cancelled', 'payment.status': paymentStatus, 'payment.failureReason': reason, 'fulfillment.status': 'cancelled', 'fulfillment.at': new Date() },
        $push: { statusHistory: { from: 'pending', status: 'cancelled', actor, reason } },
      },
      { returnDocument: 'after', session }
    );
    if (!cancelled) return null;
    await ledger.closeOpen(cancelled._id, paymentStatus, actor, session);
    await releaseOrderResources(cancelled._id, { reason, source: expired ? 'expiry' : 'order' }, session);
    // დაუდასტურებელი ბარათის მცდელობა კლიენტისთვის შეკვეთა ჯერ არ არის
    if (cancelled.payment.method !== 'card') await emit('order.cancelled', { key: `order-status/${cancelled._id}/cancelled`, order: cancelled._id, user: cancelled.user }, session);
    return cancelled;
  });
  if (!updated) {
    const current = await Order.findById(order._id);
    return { order: current, alreadyPaid: ledger.RECEIVED.includes(current?.payment?.status) && current.status !== 'cancelled' };
  }
  kick();

  // ბანკის სესიის გაუქმება, თუ პროვაიდერს ეს შეუძლია (სხვა შემთხვევაში სესიას ვადა გაუვა)
  const { provider: bank, sessionId, mode } = updated.payment;
  if (sessionId && bank) {
    try {
      await getPaymentProvider(bank, mode).cancelPayment?.(sessionId);
    } catch (err) {
      console.error(`[payments] could not cancel session for ${updated.orderNumber}:`, err.message);
    }
  }
  return { order: updated, alreadyPaid: false };
};

/** ვადაგასული რეზერვები: გადაუხდელი შეკვეთა უქმდება და მარაგი ბრუნდება. ბარათისას ჯერ ბანკი მოწმდება. გამოძახება — server.js */
const expireUnpaidOrders = async () => {
  const stale = await Order.find({
    'payment.method': { $in: ['card', 'bank_transfer'] },
    'payment.status': { $nin: ledger.RECEIVED },
    status: 'pending',
    reservationExpiresAt: { $lte: new Date() },
  }).sort('reservationExpiresAt').limit(200);
  let cancelled = 0;
  for (const order of stale) {
    try {
      const current = await syncCardPayment(order);
      if (ledger.RECEIVED.includes(current.payment.status)) continue;
      const result = await cancelUnpaidOrder(current, 'გადახდის ვადა ამოიწურა', 'system');
      if (!result.alreadyPaid) cancelled += 1;
    } catch (err) {
      // ბანკი მიუწვდომელია — შემდეგ ციკლში ვცდით
      console.error(`[orders] could not expire ${order.orderNumber}:`, err.message);
    }
  }
  return cancelled;
};

// Render-ის უფასო სერვერი იძინებს და ტაიმერიც ჩერდება: ვადა ბაზაშია, შემოწმება კი გაშვებისას და ახალი შეკვეთის წინაც ხდება
const SWEEP_INTERVAL_MS = 60 * 1000;
let lastSweep = 0;
const sweepExpired = async () => {
  if (Date.now() - lastSweep < SWEEP_INTERVAL_MS) return;
  lastSweep = Date.now();
  await expireUnpaidOrders().catch((err) => console.error('[orders] expiry failed:', err.message));
};

/** თანამშრომელი ადასტურებს, რომ გადარიცხული თანხა მივიდა. staff: { _id, name } */
const confirmManualPayment = async (transactionId, { staff, reason }) => {
  const order = await inTransaction(async (session) => {
    const transaction = await PaymentTransaction.findById(transactionId).session(session);
    if (!transaction) throw httpError(404, 'ტრანზაქცია ვერ მოიძებნა');
    if (transaction.method !== 'bank_transfer') throw httpError(409, 'ხელით მხოლოდ საბანკო გადარიცხვა დასტურდება', { code: 'MANUAL_NOT_ALLOWED' });
    const manual = { staff: staff._id, staffName: staff.name, reason, at: new Date() };
    const paid = await ledger.transition(transaction._id, 'paid', { source: 'staff', set: { paidMinor: transaction.expectedMinor, paidAt: manual.at, manual } }, session);
    if (!paid) throw httpError(409, 'ტრანზაქციის სტატუსი უკვე შეიცვალა', { code: 'TRANSACTION_STATUS_CONFLICT' });
    const updated = await Order.findOneAndUpdate({ _id: transaction.order, status: 'pending', 'payment.status': { $nin: ledger.RECEIVED } }, { $set: { 'payment.status': 'paid', 'payment.paidAt': manual.at }, $unset: { 'payment.failureReason': 1 } }, { returnDocument: 'after', session });
    if (!updated) throw httpError(409, 'შეკვეთა გადახდას ვეღარ იღებს', { code: 'ORDER_NOT_PAYABLE' });
    await deductOrder(updated._id, { source: 'payment', reason: 'საბანკო გადარიცხვა', staff: staff._id, staffName: staff.name }, session);
    await emit('payment.succeeded', { key: `payment/${transaction._id}`, order: updated._id, user: updated.user }, session);
    return updated;
  });
  await applyConfirmedOrderEffects(order);
  kick();
  return order;
};

module.exports = { reservationDeadline, sweepExpired, expireUnpaidOrders, orderUrl, applyConfirmedOrderEffects, emitConfirmed, startCardPayment, syncTransaction, syncCardPayment, cancelUnpaidOrder, confirmManualPayment };
