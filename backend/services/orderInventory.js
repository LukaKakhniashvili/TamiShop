const Order = require('../models/Order');
const Product = require('../models/Product');
const PromoCode = require('../models/PromoCode');
const { moveOrderStock } = require('./inventory');
const { httpError } = require('../utils/helpers');
const { inTransaction } = require('../utils/transaction');

/*
 * შეკვეთის მარაგი (order.inventory.state):
 *
 *   შექმნა                      reserved       დაჯავშნა: ხელმისაწვდომი მცირდება, ფაქტობრივი — არა
 *   ბარათით გადახდა             deducted       ჩამოწერა
 *   კურიერით: „მუშავდება"       deducted       ჩამოწერა, როცა თანამშრომელი შეკვეთას იღებს
 *   გაუქმება რეზერვისას         released       რეზერვი თავისუფლდება (ვადის გასვლისასაც)
 *   გაუქმება ჩამოწერის შემდეგ   restocked      უბრუნდება ფაქტობრივ მარაგს
 *   გაგზავნილის გაუქმება        not_returned   ბრუნდება მხოლოდ მაშინ, თუ თანამშრომელმა მიღება დაადასტურა
 *
 * ამ წესებამდე შექმნილ შეკვეთას state არ აქვს: მისი მარაგი შექმნისთანავე ჩამოიწერა, ამიტომ ის deducted-ის ტოლფასია.
 * თითო გადასვლა ერთხელ სრულდება: stockReserved/state ტრანზაქციაშივე მოწმდება, ისტორიის ჩანაწერს კი უნიკალური გასაღები აქვს.
 */

// ბარათით გადაუხდელი შეკვეთის რეზერვის ვადა წუთებში (RESERVATION_MINUTES); ბანკის სესიაზე ნაკლები არ უნდა იყოს
const minutes = Number(process.env.RESERVATION_MINUTES);
const RESERVATION_MINUTES = Number.isInteger(minutes) && minutes >= 15 && minutes <= 24 * 60 ? minutes : 60;
const reservationExpiry = () => new Date(Date.now() + RESERVATION_MINUTES * 60 * 1000);

const setState = (state) => ({ 'inventory.state': state, 'inventory.at': new Date() });
const flagForReview = (order, missing, session) =>
  missing.length ? Order.updateOne({ _id: order._id }, { $set: { 'inventory.reviewReason': `მარაგი ვერ განახლდა: ${missing.join(', ')}`.slice(0, 300) } }, { session }) : null;

/** ახალი შეკვეთის დაჯავშნა — იმავე ტრანზაქციაში, რომელშიც შეკვეთა ინახება */
const reserveOrder = (order, session) => moveOrderStock(order, 'reserve', { source: 'order' }, session);

/** რეზერვი → ჩამოწერა. actor: { source, staff, staffName }. მეორე გამოძახება არაფერს ცვლის */
const deductOrder = async (orderId, actor, session) => {
  const run = async (s) => {
    const order = await Order.findOneAndUpdate({ _id: orderId, stockReserved: true, 'inventory.state': 'reserved' }, { $set: setState('deducted'), $unset: { reservationExpiresAt: 1 } }, { session: s, returnDocument: 'after' });
    if (!order) return false;
    await flagForReview(order, await moveOrderStock(order, 'deduct', actor, s), s);
    return true;
  };
  return session ? run(session) : inTransaction(run);
};

/** პრომოკოდის გამოყენების ატომური დაფიქსირება ლიმიტის გათვალისწინებით */
const claimPromo = async (code, session) => {
  if (!code) return;
  const claimed = await PromoCode.findOneAndUpdate(
    { code, isActive: true, $or: [{ usageLimit: null }, { $expr: { $lt: ['$usedCount', '$usageLimit'] } }] },
    { $inc: { usedCount: 1 } },
    { session }
  );
  if (!claimed) throw httpError(409, 'პრომოკოდის გამოყენების ლიმიტი ამოწურულია', { code: 'CART_CHANGED' });
};

const countSales = (items, sign = 1, session) =>
  Product.bulkWrite(items.map((i) => ({ updateOne: { filter: { _id: i.product }, update: { $inc: { salesCount: sign * i.quantity } } } })), { timestamps: false, session });

/**
 * გაუქმებული შეკვეთის რესურსების დაბრუნება — ზუსტად ერთხელ, იმავე ტრანზაქციაში, რომელშიც შეკვეთა უქმდება.
 * returned: false — საქონელი უკვე გაიგზავნა და უკან არ მიღებულა: ფაქტობრივი მარაგი უცვლელი რჩება.
 */
const releaseOrderResources = async (orderId, { returned = true, reason = 'შეკვეთა გაუქმდა', ...actor }, session) => {
  const order = await Order.findOneAndUpdate({ _id: orderId, stockReserved: true }, { $set: { stockReserved: false }, $unset: { reservationExpiresAt: 1 } }, { session });
  if (order) {
    const reserved = order.inventory?.state === 'reserved';
    const state = reserved ? 'released' : returned ? 'restocked' : 'not_returned';
    if (state !== 'not_returned') await flagForReview(order, await moveOrderStock(order, reserved ? 'release' : 'restock', { ...actor, reason }, session), session);
    await Order.updateOne({ _id: orderId }, { $set: setState(state) }, { session });
    const code = order.discounts?.promoCode;
    if (code) await PromoCode.updateOne({ code, usedCount: { $gt: 0 } }, { $inc: { usedCount: -1 } }, { session });
  }
  const counted = await Order.findOneAndUpdate({ _id: orderId, salesCounted: true }, { $set: { salesCounted: false } }, { session });
  if (counted) await countSales(counted.items, -1, session);
};

module.exports = { RESERVATION_MINUTES, reservationExpiry, setState, reserveOrder, deductOrder, claimPromo, releaseOrderResources, countSales };
