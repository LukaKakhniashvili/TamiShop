const express = require('express');
const router = express.Router();
const {
  getCheckoutOptions,
  createOrder,
  cancelMyOrder,
  getMyOrders,
  getOrders,
  updateOrderStatus,
} = require('../controllers/orderController');
const { limits } = require('../middleware/security');
const { protect, optionalAuth } = require('../middleware/auth');
const { authorize } = require('../middleware/role');

router.get('/checkout-options', getCheckoutOptions);
router.post('/', limits.order, optionalAuth, createOrder);
router.get('/mine', protect, getMyOrders);
router.post('/:id/cancel', protect, cancelMyOrder);
router.get('/', protect, authorize('admin', 'manager'), getOrders);
router.put('/:id/status', protect, authorize('admin', 'manager'), updateOrderStatus);

module.exports = router;
