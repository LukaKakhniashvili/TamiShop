const Order = require('../models/Order');
const Product = require('../models/Product');
const PromoCode = require('../models/PromoCode');
const { httpError } = require('../utils/helpers');

/*
 * მარაგის რეზერვი. მარაგი იჭრება შეკვეთის შექმნისას ერთი ატომური ოპერაციით თითო ხაზზე
 * (პირობით stockQuantity >= quantity), ამიტომ პარალელური შეკვეთები ზედმეტს ვერ გაყიდის.
 * გაუქმებისას ბრუნდება. ტრანზაქცია არ გამოიყენება (standalone MongoDB-ც მხარდაჭერილია) —
 * ნაწილობრივი წარუმატებლობისას უკვე ჩამოჭრილი ხაზები უკან ბრუნდება.
 */

// ბარათით გადაუხდელი შეკვეთის რეზერვის ვადა
const RESERVATION_MINUTES = 60;

const changeStock = (line, delta) => {
  const filter = { _id: line.product };
  if (line.variantId) {
    filter.variants = { $elemMatch: { _id: line.variantId, ...(delta < 0 ? { stockQuantity: { $gte: -delta } } : {}) } };
    return Product.findOneAndUpdate(filter, [
      {
        $set: {
          variants: {
            $map: {
              input: '$variants',
              as: 'v',
              in: { $cond: [{ $eq: ['$$v._id', line.variantId] }, { $mergeObjects: ['$$v', { stockQuantity: { $add: ['$$v.stockQuantity', delta] } }] }, '$$v'] },
            },
          },
        },
      },
      { $set: { stockQuantity: { $sum: { $map: { input: { $filter: { input: '$variants', as: 'v', cond: '$$v.isActive' } }, as: 'v', in: '$$v.stockQuantity' } } } } },
      { $set: { inStock: { $gt: ['$stockQuantity', 0] } } },
    ]);
  }
  filter.stockQuantity = delta < 0 ? { $gte: -delta } : { $ne: null };
  return Product.findOneAndUpdate(filter, [
    { $set: { stockQuantity: { $add: ['$stockQuantity', delta] } } },
    { $set: { inStock: { $gt: ['$stockQuantity', 0] } } },
  ]);
};

const releaseStock = async (items) => {
  for (const line of items.filter((i) => i.stockTracked)) await changeStock(line, line.quantity);
};

const reserveStock = async (items) => {
  const done = [];
  for (const line of items.filter((i) => i.stockTracked)) {
    if (!(await changeStock(line, -line.quantity))) {
      await releaseStock(done);
      throw httpError(409, `არასაკმარისი მარაგი პროდუქტისთვის: ${line.name}`, { code: 'CART_CHANGED' });
    }
    done.push(line);
  }
};

/** პრომოკოდის გამოყენების ატომური დაფიქსირება ლიმიტის გათვალისწინებით */
const claimPromo = async (code) => {
  if (!code) return;
  const claimed = await PromoCode.findOneAndUpdate(
    { code, isActive: true, $or: [{ usageLimit: null }, { $expr: { $lt: ['$usedCount', '$usageLimit'] } }] },
    { $inc: { usedCount: 1 } }
  );
  if (!claimed) throw httpError(409, 'პრომოკოდის გამოყენების ლიმიტი ამოწურულია', { code: 'CART_CHANGED' });
};
const releasePromo = (code) => (code ? PromoCode.updateOne({ code, usedCount: { $gt: 0 } }, { $inc: { usedCount: -1 } }) : null);

/** გაუქმებული შეკვეთის რესურსების დაბრუნება — ზუსტად ერთხელ (stockReserved დროშა ატომურად იხსნება) */
const releaseOrderResources = async (orderId) => {
  const order = await Order.findOneAndUpdate({ _id: orderId, stockReserved: true }, { $set: { stockReserved: false }, $unset: { reservationExpiresAt: 1 } });
  if (order) {
    await releaseStock(order.items);
    await releasePromo(order.discounts?.promoCode);
  }
  const counted = await Order.findOneAndUpdate({ _id: orderId, salesCounted: true }, { $set: { salesCounted: false } });
  if (counted) await countSales(counted.items, -1);
};

/** გაუქმებული შეკვეთის ხელახლა გააქტიურება (ადმინი) */
const reclaimOrderResources = async (order) => {
  await reserveStock(order.items);
  try {
    await claimPromo(order.discounts?.promoCode);
  } catch (err) {
    await releaseStock(order.items);
    throw err;
  }
};

const countSales = (items, sign = 1) =>
  Product.bulkWrite(items.map((i) => ({ updateOne: { filter: { _id: i.product }, update: { $inc: { salesCount: sign * i.quantity } } } })), { timestamps: false });

module.exports = { RESERVATION_MINUTES, reserveStock, releaseStock, claimPromo, releasePromo, releaseOrderResources, reclaimOrderResources, countSales };
