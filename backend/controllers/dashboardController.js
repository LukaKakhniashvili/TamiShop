const asyncHandler = require('express-async-handler');
const Order = require('../models/Order');
const Product = require('../models/Product');
const Review = require('../models/Review');
const { hasPermission } = require('../middleware/auth');
const { orderTotals } = require('../services/orderStats');
const { inventorySummary } = require('./inventoryController');

// @desc    პანელის მთავარი გვერდი: რას სჭირდება ყურადღება. ბლოკი, რომლის ნახვის უფლება არ აქვს, null-ია
// @route   GET /api/admin-dashboard
const getDashboard = asyncHandler(async (req, res) => {
  // დღის დასაწყისი თბილისის დროით (UTC+4)
  const day = 24 * 60 * 60 * 1000;
  const today = new Date(Math.floor((Date.now() + day / 6) / day) * day - day / 6);
  const [canOrders, canProducts, canReviews] = ['orders.view', 'products.view', 'reviews.view'].map((p) => hasPermission(req, p));
  const [totals, byStatus, ordersToday, products, outOfStock, pendingReviews, recentOrders, inventory] = await Promise.all([
    canOrders && orderTotals(),
    canOrders && Order.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    canOrders && Order.countDocuments({ createdAt: { $gte: today } }),
    canProducts && Product.countDocuments({ isActive: true }),
    canProducts && Product.countDocuments({ isActive: true, inStock: false }),
    canReviews ? Review.countDocuments({ status: 'pending' }) : null,
    canOrders && Order.find().sort('-createdAt').limit(8).select('orderNumber status totalPrice createdAt customerInfo.firstName customerInfo.lastName').lean(),
    hasPermission(req, 'inventory.view') ? inventorySummary() : null,
  ]);
  res.json({
    orders: canOrders ? { ...totals, today: ordersToday, byStatus: Object.fromEntries(byStatus.map((s) => [s._id, s.count])) } : null,
    products: canProducts ? { active: products, outOfStock } : null,
    pendingReviews,
    recentOrders: recentOrders || null,
    inventory,
  });
});

module.exports = { getDashboard };
