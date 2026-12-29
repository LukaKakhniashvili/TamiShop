// ძველი საჯარო მისამართები. მართვა — მხოლოდ /api/category-* (apiRoutes.js)
const express = require('express');
const router = express.Router();
const { getCategories, getCategoryById } = require('../controllers/categoryController');

router.get('/', getCategories);
router.get('/:id', getCategoryById);

module.exports = router;
