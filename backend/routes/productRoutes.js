// ძველი საჯარო მისამართები. მართვა — მხოლოდ /api/product-* (apiRoutes.js)
const express = require('express');
const router = express.Router();
const { getProducts, getBestSellersHandler, getRecommendedHandler, getProductById } = require('../controllers/productController');
const { optionalCustomer } = require('../middleware/auth');

router.get('/', getProducts);
// სპეციალური სიები — /:id-მდე, რომ slug-ად არ აღიქვას
router.get('/best-sellers', getBestSellersHandler);
router.get('/recommended', optionalCustomer, getRecommendedHandler);
router.get('/:id', getProductById);

module.exports = router;
