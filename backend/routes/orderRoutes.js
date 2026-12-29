const express = require('express');
const router = express.Router();
const {
  getCheckoutOptions,
  createOrder,
  cancelMyOrder,
  getMyOrders,
} = require('../controllers/orderController');
const { limits } = require('../middleware/security');
const { authenticateCustomer } = require('../middleware/auth');

router.get('/checkout-options', getCheckoutOptions);
router.post('/', limits.order, authenticateCustomer, createOrder);
router.get('/mine', authenticateCustomer, getMyOrders);
router.post('/:id/cancel', authenticateCustomer, cancelMyOrder);

module.exports = router;
