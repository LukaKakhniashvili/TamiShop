const Order = require('../models/Order');

/** ზოგადი სტატისტიკა. შემოსავალში არ ითვლება გაუქმებული და ბარათით გადაუხდელი შეკვეთები */
const orderTotals = async () => {
  const [row] = await Order.aggregate([
    {
      $group: {
        _id: null,
        total: { $sum: 1 },
        pending: { $sum: { $cond: [{ $eq: ['$status', 'pending'] }, 1, 0] } },
        revenue: {
          $sum: {
            $cond: [{ $and: [{ $ne: ['$status', 'cancelled'] }, { $or: [{ $ne: ['$payment.method', 'card'] }, { $eq: ['$payment.status', 'paid'] }] }] }, '$totalPrice', 0],
          },
        },
      },
    },
  ]);
  const { total = 0, pending = 0, revenue = 0 } = row || {};
  return { total, pending, revenue };
};

module.exports = { orderTotals };
