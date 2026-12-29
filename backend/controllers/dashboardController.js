const asyncHandler = require('express-async-handler');
const Order = require('../models/Order');
const Product = require('../models/Product');
const Review = require('../models/Review');
const { orderTotals } = require('../services/orderStats');

// @desc    პანელის მთავარი გვერდი: რას სჭირდება ყურადღება
// @route   GET /api/admin-dashboard
const getDashboard = asyncHandler(async (req, res) => {
  // დღის დასაწყისი თბილისის დროით (UTC+4)
  const day = 24 * 60 * 60 * 1000;
  const today = new Date(Math.floor((Date.now() + day / 6) / day) * day - day / 6);
  const [totals, byStatus, ordersToday, products, outOfStock, pendingReviews, recentOrders] = await Promise.all([
    orderTotals(),
    Order.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    Order.countDocuments({ createdAt: { $gte: today } }),
    Product.countDocuments({ isActive: true }),
    Product.countDocuments({ isActive: true, inStock: false }),
    Review.countDocuments({ status: 'pending' }),
    Order.find().sort('-createdAt').limit(8).select('orderNumber status totalPrice createdAt customerInfo.firstName customerInfo.lastName').lean(),
  ]);
  res.json({
    orders: { ...totals, today: ordersToday, byStatus: Object.fromEntries(byStatus.map((s) => [s._id, s.count])) },
    products: { active: products, outOfStock },
    pendingReviews,
    recentOrders,
  });
});

module.exports = { getDashboard };
