const express = require('express');
const router = express.Router();
const {
  initPayment,
  getPaymentStatus,
  paymentCallback,
  sandboxPage,
  sandboxComplete,
} = require('../controllers/paymentController');
const { authenticateCustomer } = require('../middleware/auth');
const { customerGate } = require('../middleware/accessGate');

// ბანკის შეტყობინებები და სატესტო გვერდი — ავტორიზაციისა და წვდომის კოდის გარეშე
router.post('/callback/:bank', paymentCallback);
router.get('/sandbox/:sessionId', sandboxPage);
router.post('/sandbox/:sessionId', express.urlencoded({ extended: false }), sandboxComplete);

router.post('/:orderId/init', customerGate, authenticateCustomer, initPayment);
router.get('/:orderId/status', customerGate, authenticateCustomer, getPaymentStatus);

module.exports = router;
