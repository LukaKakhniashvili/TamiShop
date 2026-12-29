const express = require('express');
const router = express.Router();

const auth = require('../controllers/authController');
const categories = require('../controllers/categoryController');
const products = require('../controllers/productController');
const orders = require('../controllers/orderController');
const customers = require('../controllers/customerController');
const staffAuth = require('../controllers/staffAuthController');
const staffUsers = require('../controllers/staffController');
const dashboard = require('../controllers/dashboardController');
const payments = require('../controllers/paymentController');
const store = require('../controllers/storefrontController');
const account = require('../controllers/accountController');
const reviews = require('../controllers/reviewController');
const images = require('../controllers/imageController');
const phone = require('../controllers/phoneController');
const { limits } = require('../middleware/security');
const { authenticateCustomer, optionalCustomer, authenticateStaffSession, staff } = require('../middleware/auth');

/*
 * API — სახელები ფორმატით /api/<რესურსი>-<მოქმედება>, რომ endpoint-იდან ჩანდეს რას აკეთებს.
 *
 * ორი დამოუკიდებელი დომენი: კლიენტი (authenticateCustomer → req.user) და თანამშრომელი (staff(უფლება) → req.staff).
 * ტოკენები ურთიერთშენაცვლებადი არ არის. staff() ამოწმებს სესიას, უფლებას და ცვლილებას აუდიტში წერს.
 *
 * ძველი REST მისამართები (/api/orders, /api/products/...) დროებით რჩება თავსებადობისთვის (server.js).
 */

// ---- კლიენტის ავტორიზაცია
router.post('/auth-google-login', limits.token, auth.googleLogin);
router.post('/auth-register', limits.token, auth.register);
router.post('/auth-login', limits.login, auth.login);
router.post('/auth-verification-code-send', limits.email, auth.sendOtp); // ვერიფიკაციის კოდი ელ. ფოსტაზე
router.get('/auth-verification-code-status', auth.otpStatus); // დარჩენილი ტაიმერები (გვერდის განახლების შემდეგ)
router.post('/auth-verification-code-verify', limits.token, auth.verifyOtp);
router.get('/auth-profile', authenticateCustomer, auth.getMe);
router.put('/auth-profile-update', authenticateCustomer, auth.updateMe);
router.post('/auth-password-forgot', limits.email, auth.forgotPassword);
router.post('/auth-password-reset', limits.token, auth.resetPassword);
router.put('/auth-password-change', authenticateCustomer, limits.token, auth.changePassword);

// ---- თანამშრომლის ავტორიზაცია (პანელი). საჯარო რეგისტრაცია და Google-ით შესვლა არ არსებობს
router.post('/admin-auth-login', limits.login, staffAuth.login);
router.post('/admin-auth-logout', authenticateStaffSession, staffAuth.logout);
router.get('/admin-auth-profile', authenticateStaffSession, staffAuth.getProfile);
router.post('/admin-auth-password-change', authenticateStaffSession, limits.staffPassword, staffAuth.changePassword);
router.get('/admin-dashboard', ...staff('dashboard.view'), dashboard.getDashboard);

// ---- ტელეფონის დადასტურება SMS კოდით (ნომრის დამატება და შეცვლა)
router.post('/phone-verification-send', authenticateCustomer, limits.phoneSend, phone.sendCode);
router.post('/phone-verification-verify', authenticateCustomer, limits.phoneVerify, phone.verifyCode);
router.post('/phone-verification-cancel', authenticateCustomer, phone.cancelCode);

// ---- კატეგორიები
router.get('/category-list', categories.getCategories);
router.get('/category-admin-list', ...staff('categories.manage'), categories.getCategories); // გამორთულებიც
router.get('/category-details/:id', categories.getCategoryById);
router.post('/category-create', ...staff('categories.manage'), categories.createCategory);
router.put('/category-reorder', ...staff('categories.manage'), categories.reorderCategories);
router.put('/category-update/:id', ...staff('categories.manage'), categories.updateCategory);
router.delete('/category-delete/:id', ...staff('categories.manage'), categories.deleteCategory);

// ---- პროდუქტები
router.get('/product-list', products.getProducts);
router.get('/product-admin-list', ...staff('products.manage'), products.getProducts); // გამორთულებიც
router.get('/product-admin-details/:id', ...staff('products.manage'), products.getProductById);
router.get('/product-facets', products.getProductFacets); // ხელმისაწვდომი ფილტრები
router.get('/product-suggestions', products.getSuggestions); // ძიების მინიშნებები
router.get('/product-by-ids', products.getProductsByIds);
router.get('/product-related/:id', products.getRelated);
router.get('/product-best-sellers', products.getBestSellersHandler);
router.get('/product-recommended', optionalCustomer, products.getRecommendedHandler);
router.get('/product-details/:id', products.getProductById);
router.post('/product-create', ...staff('products.manage'), products.createProduct);
router.put('/product-update/:id', ...staff('products.manage'), products.updateProduct);
router.delete('/product-delete/:id', ...staff('products.delete'), products.deleteProduct);

// ---- კალათა
router.post('/cart-quote', limits.promo, optionalCustomer, orders.getCartQuote); // ფასები/მარაგი/ფასდაკლებები
router.put('/cart-save', authenticateCustomer, account.saveCart);
router.post('/cart-merge', authenticateCustomer, account.mergeCart);

// ---- შეკვეთები
router.get('/order-checkout-options', orders.getCheckoutOptions);
// შეკვეთის შექმნა: კურიერთან გადახდისას შეკვეთა მაშინვე დადასტურებულია და მომხმარებელს
// ელ. ფოსტაზე ეგზავნება დადასტურების წერილი (ბარათით გადახდისას — წარმატებული გადახდის შემდეგ)
router.post('/order-create', limits.order, authenticateCustomer, orders.createOrder); // მხოლოდ ანგარიშით, დადასტურებული ტელეფონით
router.get('/order-details/:id', optionalCustomer, orders.getOrderDetails);
router.get('/order-my-list', authenticateCustomer, orders.getMyOrders);
router.post('/order-cancel/:id', optionalCustomer, orders.cancelMyOrder);
router.get('/order-list', ...staff('orders.manage'), orders.getOrders);
router.get('/order-export', ...staff('orders.manage'), limits.export, orders.exportOrders); // CSV; იგივე ფილტრები, რაც order-list
router.get('/order-admin-details/:id', ...staff('orders.manage'), orders.getOrderAdminDetails);
router.put('/order-status-update/:id', ...staff('orders.manage'), orders.updateOrderStatus);

// ---- კლიენტები (პანელი)
router.get('/customer-list', ...staff('customers.manage'), customers.listCustomers);
router.get('/customer-export', ...staff('customers.manage'), limits.export, customers.exportCustomers); // CSV
router.get('/customer-details/:id', ...staff('customers.manage'), customers.getCustomer);
router.put('/customer-status-update/:id', ...staff('customers.manage'), customers.updateCustomerStatus);

// ---- თანამშრომლები (პანელი)
router.get('/admin-user-list', ...staff('staff.manage'), staffUsers.listStaff);
router.get('/admin-user-details/:id', ...staff('staff.manage'), staffUsers.getStaff);
router.post('/admin-user-create', ...staff('staff.manage'), staffUsers.createStaff);
router.put('/admin-user-update/:id', ...staff('staff.manage'), staffUsers.updateStaff);
router.put('/admin-user-role-update/:id', ...staff('staff.manage'), staffUsers.updateStaffRole);
router.put('/admin-user-status-update/:id', ...staff('staff.manage'), staffUsers.updateStaffStatus);
router.post('/admin-user-password-reset/:id', ...staff('staff.manage'), staffUsers.resetStaffPassword);
router.put('/admin-user-password-expire/:id', ...staff('staff.manage'), staffUsers.expireStaffPassword);
router.post('/admin-user-sessions-revoke/:id', ...staff('staff.manage'), staffUsers.revokeStaffSessions);
router.delete('/admin-user-delete/:id', ...staff('staff.manage'), staffUsers.deleteStaff);

// ---- ბარათით გადახდა (ბანკის callback და სატესტო გვერდი რჩება /api/payments/... — ეს მისამართები ბანკებთანაა რეგისტრირებული)
router.post('/payment-init/:orderId', limits.order, authenticateCustomer, payments.initPayment);
router.get('/payment-status/:orderId', optionalCustomer, payments.getPaymentStatus);

// ---- შეფასებები
router.get('/review-list/:productId', optionalCustomer, reviews.getReviews);
router.post('/review-create/:productId', authenticateCustomer, limits.review, reviews.createReview);
router.get('/review-admin-list', ...staff('reviews.manage'), reviews.listAll);
router.put('/review-moderate/:id', ...staff('reviews.manage'), reviews.moderate);
router.delete('/review-delete/:id', ...staff('reviews.manage'), reviews.remove);

// ---- მომხმარებლის მონაცემები
router.get('/wishlist-list', authenticateCustomer, account.getWishlist);
router.post('/wishlist-add', authenticateCustomer, account.addToWishlist);
router.delete('/wishlist-remove/:id', authenticateCustomer, account.removeFromWishlist);
router.post('/viewed-sync', authenticateCustomer, account.syncViewed);
router.get('/address-list', authenticateCustomer, account.getAddresses);
router.post('/address-create', authenticateCustomer, account.createAddress);
router.put('/address-update/:id', authenticateCustomer, account.updateAddress);
router.delete('/address-delete/:id', authenticateCustomer, account.deleteAddress);

// ---- მაღაზიის შიგთავსი
router.get('/brand-list', store.getBrands);
router.get('/brand-details/:slug', store.getBrand);
router.get('/banner-list', store.getBanners);
router.get('/campaign-list', store.getCampaigns);
router.get('/store-settings', store.getSettings);
router.get('/store-page/:page', store.getPage);
router.get('/store-settings-full', ...staff('settings.view'), store.getSettingsFull);
router.put('/store-settings-update', ...staff('settings.manage'), store.updateSettings);

// ადმინის CRUD: /<რესურსი>-admin-list, -create, -update/:id, -delete/:id
Object.entries({
  brand: store.brandAdmin,
  banner: store.bannerAdmin,
  campaign: store.promotionAdmin,
  'promo-code': store.promoCodeAdmin,
  bundle: store.bundleAdmin,
}).forEach(([name, handlers]) => {
  router.get(`/${name}-admin-list`, ...staff('marketing.manage'), handlers.list);
  router.post(`/${name}-create`, ...staff('marketing.manage'), handlers.create);
  router.put(`/${name}-update/:id`, ...staff('marketing.manage'), handlers.update);
  router.delete(`/${name}-delete/:id`, ...staff('marketing.manage'), handlers.remove);
});

// ---- სურათები
router.post('/image-upload', ...staff('products.manage'), express.raw({ type: 'image/*', limit: '12mb' }), images.uploadImage);
router.get('/image/:id', images.getImage);

module.exports = router;
