const CartRecovery = require('../../models/CartRecovery');
const Order = require('../../models/Order');
const User = require('../../models/User');
const { quoteCart } = require('../pricing');
const { storeConfig } = require('../storeSettings');
const { queueMarketing, USER_FIELDS } = require('./messages');

/*
 * მიტოვებული კალათები. აღმოჩენა მხოლოდ აღრიცხავს; შეხსენება იგზავნება, თუ ავტომატიზაცია ჩართულია, კლიენტს თანხმობა აქვს და
 * ლიმიტი არ ამოწურულა. კალათის ცვლილება, დაცლა ან შეკვეთა შეხსენებას წყვეტს.
 */
const DAY = 24 * 60 * 60 * 1000;
const MAX_AGE_MS = 30 * DAY;
const BATCH = 200;

const close = (recovery, status, set = {}) => CartRecovery.updateOne({ _id: recovery._id, status: 'open' }, { $set: { status, closedAt: new Date(), ...set } });

/** კალათის მიტოვების შემდეგ გაფორმებული შეკვეთა; დაუდასტურებელი ბარათის მცდელობა არ ითვლება */
const orderAfter = (recovery) =>
  Order.findOne({ user: recovery.user, createdAt: { $gte: recovery.cartUpdatedAt }, status: { $ne: 'cancelled' }, $or: [{ 'payment.method': { $ne: 'card' } }, { 'payment.status': { $in: ['paid', 'partially_refunded', 'refunded'] } }] }).sort('createdAt').select('totalPrice').lean();

/** ღია ჩანაწერის დღევანდელი მდგომარეობა; true — ისევ ღიაა */
const refresh = async (recovery, user) => {
  const order = await orderAfter(recovery);
  if (order) await close(recovery, 'recovered', { order: order._id, recoveredValue: order.totalPrice });
  else if (!user?.cart?.length) await close(recovery, 'removed');
  else if (user.cartUpdatedAt > recovery.cartUpdatedAt) await close(recovery, 'resumed');
  else if (Date.now() - recovery.cartUpdatedAt > MAX_AGE_MS) await close(recovery, 'expired');
  else return true;
  return false;
};

const detectAbandoned = async () => {
  const { marketing } = await storeConfig();
  const result = { closed: 0, detected: 0, reminded: 0 };
  const now = Date.now();
  const fields = `${USER_FIELDS} cartUpdatedAt`;

  for await (const recovery of CartRecovery.find({ status: 'open' }).lean().cursor()) {
    const user = await User.findOne({ _id: recovery.user, ...User.CUSTOMERS }).select(fields).lean();
    if (!(await refresh(recovery, user))) {
      result.closed += 1;
      continue;
    }
    if (!marketing.abandonedCart || recovery.reminders >= marketing.maxReminders) continue;
    const last = recovery.lastReminderAt || 0;
    if (last && now - last < marketing.reminderIntervalHours * 60 * 60 * 1000) continue;
    // ჯერ ნომერი ფიქსირდება, მერე იგზავნება: გადატვირთვა ერთ შეხსენებას გამოტოვებს და არ გააორმაგებს
    const claimed = await CartRecovery.findOneAndUpdate({ _id: recovery._id, status: 'open', reminders: recovery.reminders }, { $inc: { reminders: 1 }, $set: { lastReminderAt: new Date() } }, { returnDocument: 'after' }).lean();
    if (!claimed) continue;
    const { queued } = await queueMarketing({ key: `cart/${recovery._id}/${claimed.reminders}`, event: 'cart.reminder', user });
    if (queued.length) result.reminded += 1;
    else await CartRecovery.updateOne({ _id: recovery._id }, { $inc: { reminders: -1 }, $set: { lastReminderAt: recovery.lastReminderAt } });
  }

  const threshold = new Date(now - marketing.abandonedAfterMinutes * 60 * 1000);
  const users = await User.find({ ...User.CUSTOMERS, isActive: { $ne: false }, 'cart.0': { $exists: true }, cartUpdatedAt: { $lte: threshold, $gte: new Date(now - MAX_AGE_MS) } }).select(fields).sort('-cartUpdatedAt').limit(2000).lean();
  const known = new Set((await CartRecovery.find({ user: { $in: users.map((u) => u._id) } }).select('user cartUpdatedAt').lean()).map((r) => `${r.user}/${+r.cartUpdatedAt}`));
  for (const user of users.filter((u) => !known.has(`${u._id}/${+u.cartUpdatedAt}`)).slice(0, BATCH)) {
    if (await orderAfter({ user: user._id, cartUpdatedAt: user.cartUpdatedAt })) continue;
    const quote = await quoteCart({ items: user.cart.map((l) => ({ productId: String(l.productId), variantId: l.variantId && String(l.variantId), quantity: l.quantity })), customer: { userId: user._id, email: user.email } });
    if (!quote.itemsTotal) continue; // აღარაფერი იყიდება
    const doc = { user: user._id, cartUpdatedAt: user.cartUpdatedAt, status: 'open', value: quote.subtotal, reminders: 0, lastReminderAt: null, recoveredValue: 0, items: quote.lines.map((l) => ({ product: l.productId, variantId: l.variantId, name: l.name, nameEn: l.nameEn, quantity: l.quantity, price: l.price })) };
    const { upsertedCount } = await CartRecovery.updateOne({ user: user._id, cartUpdatedAt: user.cartUpdatedAt }, { $setOnInsert: doc }, { upsert: true });
    result.detected += upsertedCount;
  }
  if (result.reminded) require('../notifications/outbox').kick();
  return result;
};

module.exports = { detectAbandoned };
