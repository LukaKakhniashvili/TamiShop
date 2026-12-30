const Order = require('../models/Order');
const User = require('../models/User');
const { getPaymentProvider } = require('./payments');
const emailService = require('./email/emailService');
const { reservationExpiry, countSales, deductOrder, releaseOrderResources } = require('./orderInventory');
const { orderAccessToken } = require('./orderAccess');

const { CURRENCY } = require('../constants/checkout');
const { inTransaction } = require('../utils/transaction');

/**
 * შეკვეთის დადასტურების შემდეგი მოქმედებები: გაყიდვების მთვლელი, მომხმარებლის სახელი და
 * მისამართი (ტელეფონი — არა: ის მხოლოდ დადასტურებით იცვლება) და წერილი. კურიერთან გადახდისას — მაშინვე, ბარათით — მხოლოდ გადახდის შემდეგ.
 * მარაგი აქ არ იცვლება (services/orderInventory.js).
 */
const applyConfirmedOrderEffects = async (order) => {
  const firstTime = await Order.findOneAndUpdate(
    { _id: order._id, salesCounted: { $ne: true } },
    { $set: { salesCounted: true }, $unset: { reservationExpiresAt: 1 } }
  );
  if (!firstTime) return;
  await countSales(order.items);
  if (order.user) {
    const info = order.customerInfo;
    await User.findByIdAndUpdate(order.user, {
      firstName: info.firstName,
      lastName: info.lastName,
      address: { city: info.address.city, street: info.address.street, postalCode: info.address.postalCode },
    });
  }

  // დადასტურების წერილი — ფონურად; მისი წარუმატებლობა შეკვეთას არ ეხება
  sendOrderConfirmationEmail(order).catch((err) =>
    console.error(`[email] order confirmation for ${order.orderNumber} failed:`, err.message)
  );
};

/**
 * შეკვეთის დადასტურების წერილი: შეკვეთაში მითითებულ ან ანგარიშის ელ. ფოსტაზე.
 * შედეგი ინახება order.notifications-ში (ადმინისთვის / ხელახლა გაგზავნისთვის).
 */
const sendOrderConfirmationEmail = async (order) => {
  const user = order.user ? await User.findById(order.user).select('email').lean() : null;
  const to = order.customerInfo?.email || user?.email;
  if (!to) return;
  const result = await emailService.sendOrderConfirmationEmail({
    to,
    order: typeof order.toObject === 'function' ? order.toObject() : order,
    orderUrl: orderUrl(order),
  });
  await Order.updateOne(
    { _id: order._id },
    result.sent
      ? { $set: { 'notifications.confirmationEmailSentAt': new Date() }, $unset: { 'notifications.confirmationEmailError': 1 } }
      : { $set: { 'notifications.confirmationEmailError': result.error || (result.mock ? 'EMAIL_CONSOLE_ONLY' : 'unknown') } }
  );
};

/** შეკვეთის გვერდის ბმული; სტუმრისთვის შეიცავს წვდომის ტოკენს */
const orderUrl = (order) =>
  `${process.env.CLIENT_URL || 'http://localhost:5173'}/order/${order._id}${order.user ? '' : `?token=${orderAccessToken(order._id)}`}`;

/** ბანკის გადახდის სესიის შექმნა (ან თავიდან ცდა იმავე შეკვეთისთვის, შესაძლოა სხვა ბანკით) */
const startCardPayment = async (order, bankId, { baseUrl, clientUrl }) => {
  const provider = getPaymentProvider(bankId);
  const returnUrl = (result) =>
    `${clientUrl}/payment/return?order=${order._id}&result=${encodeURIComponent(result)}`;
  const callbackUrl = `${process.env.PUBLIC_API_URL || baseUrl}/api/payments/callback/${bankId}`;

  const { sessionId, paymentUrl } = await provider.createPayment({
    order,
    amount: order.totalPrice,
    currency: CURRENCY,
    returnUrl,
    callbackUrl,
    baseUrl,
  });
  if (!sessionId || !paymentUrl) throw new Error('ბანკმა გადახდის გვერდი ვერ შექმნა');

  order.payment.provider = bankId;
  order.payment.mode = provider.mode;
  order.payment.sessionId = sessionId;
  order.payment.status = 'pending';
  order.payment.failureReason = '';
  // გადახდის პროცესის განმავლობაში მარაგი დაჯავშნილი რჩება
  if (order.stockReserved) order.reservationExpiresAt = reservationExpiry();
  await order.save();

  return { sessionId, paymentUrl, provider: bankId, mode: provider.mode };
};

/**
 * სტატუსის სინქრონიზაცია ბანკთან. ყოველთვის ბანკის API-ს ვეკითხებით — არასდროს ვენდობით
 * ბრაუზერის ან callback-ის შინაარსს. გადახდილის დაფიქსირება ატომურია: თუ callback და
 * კლიენტის შემოწმება ერთდროულად მოვიდა, side effects მხოლოდ ერთხელ შესრულდება.
 */
const syncCardPayment = async (order) => {
  const p = order.payment || {};
  if (p.method !== 'card' || !p.sessionId || p.status === 'paid') return order;

  const provider = getPaymentProvider(p.provider, p.mode);
  const result = await provider.getPaymentStatus(p.sessionId);

  if (result.status === 'paid') {
    const set = { 'payment.status': 'paid', 'payment.paidAt': new Date() };
    if (result.transactionId) set['payment.transactionId'] = String(result.transactionId);
    if (result.card?.brand) set['payment.cardBrand'] = result.card.brand;
    if (result.card?.last4) set['payment.cardLast4'] = result.card.last4;

    // მხოლოდ აქტიური (გაუუქმებელი) შეკვეთა დასტურდება. გადახდა და მარაგის ჩამოწერა ერთად ფიქსირდება: რეზერვის ვადის გასვლა
    // იმავე შეკვეთას ცვლის, ამიტომ ორიდან მხოლოდ ერთი სრულდება
    const paid = await inTransaction(async (session) => {
      const updated = await Order.findOneAndUpdate(
        { _id: order._id, status: { $ne: 'cancelled' }, 'payment.sessionId': p.sessionId, 'payment.status': { $ne: 'paid' } },
        { $set: set, $unset: { 'payment.failureReason': 1 } },
        { returnDocument: 'after', session }
      );
      if (updated) await deductOrder(updated._id, { source: 'payment', reason: 'ბარათით გადახდა' }, session);
      return updated;
    });
    if (paid) {
      await applyConfirmedOrderEffects(paid);
      return paid;
    }

    // ძველი სესიით გადახდა უკვე გაუქმებულ შეკვეთაზე (მაგ. კალათა შეიცვალა): შეკვეთა არ
    // აქტიურდება, მარაგი არ იცვლება — თანხა მოითხოვს დაბრუნებას (ადმინი ხედავს)
    const late = await Order.findOneAndUpdate(
      { _id: order._id, status: 'cancelled', 'payment.sessionId': p.sessionId, 'payment.status': { $ne: 'paid' } },
      {
        $set: {
          ...set,
          'payment.refundRequired': true,
          'payment.failureReason': 'გადახდა შესრულდა უკვე გაუქმებულ შეკვეთაზე - საჭიროა თანხის დაბრუნება',
        },
      },
      { returnDocument: 'after' }
    );
    if (late) console.warn(`[payments] late payment on cancelled order ${late.orderNumber} — refund required`);
    return late || Order.findById(order._id);
  }

  if (result.status === 'failed' || result.status === 'cancelled') {
    return (
      (await Order.findOneAndUpdate(
        { _id: order._id, 'payment.sessionId': p.sessionId, 'payment.status': 'pending' },
        {
          $set: {
            'payment.status': result.status,
            'payment.failureReason': result.message || (result.status === 'cancelled' ? 'გადახდა გაუქმდა' : 'გადახდა უარყოფილია'),
          },
        },
        { returnDocument: 'after' }
      )) || Order.findById(order._id)
    );
  }

  return order; // ჯერ კიდევ მიმდინარეობს
};

/**
 * გადაუხდელი (ბარათით) შეკვეთის გაუქმება: შეკვეთა → cancelled, გადახდის სესია ბათილდება.
 * გამოიყენება, როცა მომხმარებელი აუქმებს შეკვეთას ან ცვლის კალათას — ძველი სესიით (ძველი
 * თანხით) გადახდა აღარ უნდა დადასტურდეს.
 * @returns {{ order, alreadyPaid: boolean }}
 */
const cancelUnpaidOrder = async (order, reason = 'მომხმარებელმა გააუქმა', actor = 'customer') => {
  const sessionId = order.payment?.sessionId;
  const updated = await inTransaction(async (session) => {
    const cancelled = await Order.findOneAndUpdate(
      { _id: order._id, 'payment.status': { $ne: 'paid' }, status: { $nin: ['cancelled', 'completed'] } },
      {
        $set: { status: 'cancelled', 'payment.status': 'cancelled', 'payment.failureReason': reason },
        $push: { statusHistory: { from: order.status, status: 'cancelled', actor } },
      },
      { returnDocument: 'after', session }
    );
    if (cancelled) await releaseOrderResources(cancelled._id, { reason, returned: order.status !== 'shipped', source: actor === 'system' ? 'expiry' : 'order' }, session);
    return cancelled;
  });

  if (!updated) {
    const current = await Order.findById(order._id);
    return { order: current, alreadyPaid: current?.payment?.status === 'paid' && current.status !== 'cancelled' };
  }

  // ბანკის სესიის გაუქმება, თუ პროვაიდერს ეს შეუძლია (სხვა შემთხვევაში სესიას ვადა გაუვა,
  // ხოლო მისით შესრულებული გადახდა syncCardPayment-ში შეკვეთას აღარ ააქტიურებს)
  if (sessionId && updated.payment?.provider) {
    try {
      const provider = getPaymentProvider(updated.payment.provider, updated.payment.mode);
      if (provider.cancelPayment) await provider.cancelPayment(sessionId);
    } catch (err) {
      console.error(`[payments] could not cancel session for ${updated.orderNumber}:`, err.message);
    }
  }
  return { order: updated, alreadyPaid: false };
};

/**
 * ვადაგასული რეზერვები: გადაუხდელი ბარათის შეკვეთა უქმდება და მარაგი ბრუნდება.
 * გაუქმებამდე ბანკთან მოწმდება, ხომ არ არის უკვე გადახდილი. გამოძახება — server.js-იდან პერიოდულად.
 */
const expireUnpaidOrders = async () => {
  const stale = await Order.find({
    'payment.method': 'card',
    'payment.status': { $ne: 'paid' },
    status: 'pending',
    reservationExpiresAt: { $lte: new Date() },
  }).limit(50);
  let cancelled = 0;
  for (const order of stale) {
    try {
      const current = order.payment.sessionId ? await syncCardPayment(order) : order;
      if (current.payment.status === 'paid') continue;
      await cancelUnpaidOrder(current, 'გადახდის ვადა ამოიწურა', 'system');
      cancelled += 1;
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

module.exports = { sweepExpired, expireUnpaidOrders, orderUrl, applyConfirmedOrderEffects, startCardPayment, syncCardPayment, cancelUnpaidOrder };
