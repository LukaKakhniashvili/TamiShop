const express = require('express');
const router = express.Router();

const auth = require('../controllers/authController');
const categories = require('../controllers/categoryController');
const products = require('../controllers/productController');
const orders = require('../controllers/orderController');
const users = require('../controllers/userController');
const payments = require('../controllers/paymentController');
const store = require('../controllers/storefrontController');
const account = require('../controllers/accountController');
const reviews = require('../controllers/reviewController');
const images = require('../controllers/imageController');
const { limits } = require('../middleware/security');
const { protect, optionalAuth } = require('../middleware/auth');
const { authorize } = require('../middleware/role');

const staff = [protect, authorize('admin', 'manager')];
const admin = [protect, authorize('admin')];

/*
 * API — სახელები ფორმატით /api/<რესურსი>-<მოქმედება>, რომ endpoint-იდან ჩანდეს რას აკეთებს.
 * ძველი REST მისამართები (/api/orders, /api/products/...) დროებით რჩება თავსებადობისთვის (server.js).
 */

// ---- ავტორიზაცია
router.post('/auth-google-login', limits.token, auth.googleLogin);
router.post('/auth-register', limits.token, auth.register);
router.post('/auth-login', limits.login, auth.login);
router.post('/auth-verification-code-send', limits.email, auth.sendOtp); // ვერიფიკაციის კოდი ელ. ფოსტაზე
router.get('/auth-verification-code-status', auth.otpStatus); // დარჩენილი ტაიმერები (გვერდის განახლების შემდეგ)
router.post('/auth-verification-code-verify', limits.token, auth.verifyOtp);
router.get('/auth-profile', protect, auth.getMe);
router.put('/auth-profile-update', protect, auth.updateMe);
router.post('/auth-password-forgot', limits.email, auth.forgotPassword);
router.post('/auth-password-reset', limits.token, auth.resetPassword);
router.put('/auth-password-change', protect, limits.token, auth.changePassword);

// ---- კატეგორიები
router.get('/category-list', optionalAuth, categories.getCategories);
router.get('/category-details/:id', optionalAuth, categories.getCategoryById);
router.post('/category-create', ...staff, categories.createCategory);
router.put('/category-reorder', ...staff, categories.reorderCategories);
router.put('/category-update/:id', ...staff, categories.updateCategory);
router.delete('/category-delete/:id', ...staff, categories.deleteCategory);

// ---- პროდუქტები
router.get('/product-list', optionalAuth, products.getProducts);
router.get('/product-facets', products.getProductFacets); // ხელმისაწვდომი ფილტრები
router.get('/product-suggestions', products.getSuggestions); // ძიების მინიშნებები
router.get('/product-by-ids', products.getProductsByIds);
router.get('/product-related/:id', optionalAuth, products.getRelated);
router.get('/product-best-sellers', products.getBestSellersHandler);
router.get('/product-recommended', optionalAuth, products.getRecommendedHandler);
router.get('/product-details/:id', optionalAuth, products.getProductById);
router.post('/product-create', ...staff, products.createProduct);
router.put('/product-update/:id', ...staff, products.updateProduct);
router.delete('/product-delete/:id', ...admin, products.deleteProduct);

// ---- კალათა
router.post('/cart-quote', limits.promo, optionalAuth, orders.getCartQuote); // ფასები/მარაგი/ფასდაკლებები
router.put('/cart-save', protect, account.saveCart);
router.post('/cart-merge', protect, account.mergeCart);

// ---- შეკვეთები
router.get('/order-checkout-options', orders.getCheckoutOptions);
// შეკვეთის შექმნა: კურიერთან გადახდისას შეკვეთა მაშინვე დადასტურებულია და მომხმარებელს
// ელ. ფოსტაზე ეგზავნება დადასტურების წერილი (ბარათით გადახდისას — წარმატებული გადახდის შემდეგ)
router.post('/order-create', limits.order, optionalAuth, orders.createOrder); // ავტორიზებული ან სტუმარი
router.get('/order-details/:id', optionalAuth, orders.getOrderDetails);
router.get('/order-my-list', protect, orders.getMyOrders);
router.post('/order-cancel/:id', optionalAuth, orders.cancelMyOrder);
router.get('/order-list', ...staff, orders.getOrders);
router.put('/order-status-update/:id', ...staff, orders.updateOrderStatus);

// ---- მომხმარებლები (ადმინი)
router.get('/user-list', ...admin, users.getUsers);
router.post('/user-create', ...admin, users.createUser);
router.put('/user-update/:id', ...admin, users.updateUser);
router.delete('/user-delete/:id', ...admin, users.deleteUser);
router.put('/user-role-update/:id', ...admin, users.updateUserRole);
router.put('/user-status-update/:id', ...admin, users.updateUserStatus);

// ---- ბარათით გადახდა (ბანკის callback და სატესტო გვერდი რჩება /api/payments/... — ეს მისამართები ბანკებთანაა რეგისტრირებული)
router.post('/payment-init/:orderId', limits.order, optionalAuth, payments.initPayment);
router.get('/payment-status/:orderId', optionalAuth, payments.getPaymentStatus);

// ---- შეფასებები
router.get('/review-list/:productId', optionalAuth, reviews.getReviews);
router.post('/review-create/:productId', protect, limits.review, reviews.createReview);
router.get('/review-admin-list', ...staff, reviews.listAll);
router.put('/review-moderate/:id', ...staff, reviews.moderate);
router.delete('/review-delete/:id', ...staff, reviews.remove);

// ---- მომხმარებლის მონაცემები
router.get('/wishlist-list', protect, account.getWishlist);
router.post('/wishlist-add', protect, account.addToWishlist);
router.delete('/wishlist-remove/:id', protect, account.removeFromWishlist);
router.post('/viewed-sync', protect, account.syncViewed);
router.get('/address-list', protect, account.getAddresses);
router.post('/address-create', protect, account.createAddress);
router.put('/address-update/:id', protect, account.updateAddress);
router.delete('/address-delete/:id', protect, account.deleteAddress);

// ---- მაღაზიის შიგთავსი
router.get('/brand-list', store.getBrands);
router.get('/brand-details/:slug', store.getBrand);
router.get('/banner-list', store.getBanners);
router.get('/campaign-list', store.getCampaigns);
router.get('/store-settings', store.getSettings);
router.get('/store-page/:page', store.getPage);
router.get('/store-settings-full', ...staff, store.getSettingsFull);
router.put('/store-settings-update', ...admin, store.updateSettings);

// ადმინის CRUD: /<რესურსი>-admin-list, -create, -update/:id, -delete/:id
Object.entries({
  brand: store.brandAdmin,
  banner: store.bannerAdmin,
  campaign: store.promotionAdmin,
  'promo-code': store.promoCodeAdmin,
  bundle: store.bundleAdmin,
}).forEach(([name, handlers]) => {
  router.get(`/${name}-admin-list`, ...staff, handlers.list);
  router.post(`/${name}-create`, ...staff, handlers.create);
  router.put(`/${name}-update/:id`, ...staff, handlers.update);
  router.delete(`/${name}-delete/:id`, ...staff, handlers.remove);
});

// ---- სურათები
router.post('/image-upload', ...staff, express.raw({ type: 'image/*', limit: '12mb' }), images.uploadImage);
router.get('/image/:id', images.getImage);

module.exports = router;
