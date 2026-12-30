const Order = require('../models/Order');
const { RECEIVED } = require('./ledger');

/** ზოგადი სტატისტიკა. შემოსავალში არ ითვლება გაუქმებული და ონლაინ გადაუხდელი შეკვეთები; დაბრუნებული თანხა აკლდება */
const orderTotals = async () => {
  const [row] = await Order.aggregate([
    {
      $group: {
        _id: null,
        total: { $sum: 1 },
        pending: { $sum: { $cond: [{ $eq: ['$status', 'pending'] }, 1, 0] } },
        revenue: {
          $sum: {
            $cond: [{ $and: [{ $ne: ['$status', 'cancelled'] }, { $or: [{ $not: [{ $in: ['$payment.method', ['card', 'bank_transfer']] }] }, { $in: ['$payment.status', RECEIVED] }] }] }, { $subtract: ['$totalPrice', { $ifNull: ['$refundedTotal', 0] }] }, 0],
          },
        },
      },
    },
  ]);
  const { total = 0, pending = 0, revenue = 0 } = row || {};
  return { total, pending, revenue };
};

module.exports = { orderTotals };
