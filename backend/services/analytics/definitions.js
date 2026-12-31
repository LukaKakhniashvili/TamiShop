const { RECEIVED } = require('../ledger');

/*
 * ანალიტიკის განმარტებები — ერთადერთი ადგილი. პანელი და ექსპორტი აქედან იღებს; დოკუმენტაცია: docs/technical, „ანალიტიკა".
 *
 *   გაყიდვა (SOLD)          თანხა მიღებულია და შეკვეთა გაუქმებული არ არის. კურიერით გადასახდელი — ჩაბარების შემდეგ
 *   მთლიანი გაყიდვები       გაყიდული ნივთების ღირებულება შეკვეთის ფასით, ფასდაკლებებამდე და მიწოდების გარეშე
 *   წმინდა გაყიდვები        მთლიანი − კომპლექტი − პრომო − გაცვლის კრედიტი − ამ შეკვეთებზე დაბრუნებული ნივთები
 *   მიღებული თანხა          გადახდის ტრანზაქციები paidAt-ის მიხედვით (kind: payment)
 *   დაბრუნებული თანხა       დასრულებული დაბრუნებები completedAt-ის მიხედვით
 *   მოლოდინში               არაგაუქმებული შეკვეთები, რომელთა თანხა ჯერ არ მიღებულა
 */
const SOLD = { status: { $ne: 'cancelled' }, 'payment.status': { $in: RECEIVED } };
/** მოქმედი შესყიდვა კლიენტის მაჩვენებლებისთვის: სრულად დაბრუნებული არ ითვლება */
const PURCHASE = { status: { $ne: 'cancelled' }, 'payment.status': { $in: ['paid', 'partially_refunded'] } };
const AWAITING = { status: { $ne: 'cancelled' }, 'payment.status': { $nin: RECEIVED } };

const n = (path) => ({ $ifNull: [path, 0] });
const ITEMS_VALUE = { $ifNull: ['$itemsTotal', { $sum: { $map: { input: '$items', as: 'i', in: { $multiply: ['$$i.price', '$$i.quantity'] } } } }] };
const DISCOUNT = { $add: [n('$discounts.bundle'), n('$discounts.promo')] };
/** შესყიდვის ღირებულება კლიენტისთვის: გადახდილი ჯამი დაბრუნებულის გარეშე */
const PAID_VALUE = { $subtract: ['$totalPrice', n('$refundedTotal')] };
const round = (expr) => ({ $round: [expr, 2] });

module.exports = { SOLD, PURCHASE, AWAITING, ITEMS_VALUE, DISCOUNT, PAID_VALUE, n, round };
