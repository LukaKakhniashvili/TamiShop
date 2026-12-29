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
const accessGate = require('../controllers/accessGateController');
const staffMfa = require('../controllers/staffMfaController');
const { limits, trustedOrigin } = require('../middleware/security');
const { customerGate, adminGate, sharedGate } = require('../middleware/accessGate');
const { authenticateCustomer, optionalCustomer, authenticateStaffSession, staff } = require('../middleware/auth');

/*
 * API — სახელები ფორმატით /api/<რესურსი>-<მოქმედება>, რომ endpoint-იდან ჩანდეს რას აკეთებს.
 *
 * ორი დამოუკიდებელი დომენი: კლიენტი (authenticateCustomer → req.user) და თანამშრომელი (staff(უფლება) → req.staff).
 * ტოკენები ურთიერთშენაცვლებადი არ არის. staff() ამოწმებს სესიას, უფლებას და ცვლილებას აუდიტში წერს.
 *
 * სატესტო გარემოს წვდომის კოდი (middleware/accessGate.js) ყველა endpoint-ის პირველი შემოწმებაა: site — მაღაზია,
 * panel — პანელი, shared — საჯარო კატალოგი, რომელსაც პანელიც იყენებს. პირდაპირ router-ზე მხოლოდ ღია endpoint-ებია.
 *
 * ძველი REST მისამართები (/api/orders, /api/products/...) დროებით რჩება თავსებადობისთვის (server.js).
 */

const gated = (gate) => Object.fromEntries(['get', 'post', 'put', 'delete'].map((method) => [method, (path, ...handlers) => router[method](path, gate, ...handlers)]));
const site = gated(customerGate);
const panel = gated(adminGate);
const shared = gated(sharedGate);

// ---- სატესტო გარემოს წვდომის კოდი
router.get('/access-gate-status', accessGate.getStatus);
router.post('/access-gate-verify', trustedOrigin, limits.gateCode, accessGate.verify);
router.post('/access-gate-logout', trustedOrigin, accessGate.logout);

// ---- კლიენტის ავტორიზაცია
site.post('/auth-google-login', limits.token, auth.googleLogin);
site.post('/auth-register', limits.token, auth.register);
site.post('/auth-login', limits.login, auth.login);
site.post('/auth-verification-code-send', limits.email, auth.sendOtp); // ვერიფიკაციის კოდი ელ. ფოსტაზე
site.get('/auth-verification-code-status', auth.otpStatus); // დარჩენილი ტაიმერები (გვერდის განახლების შემდეგ)
site.post('/auth-verification-code-verify', limits.token, auth.verifyOtp);
site.get('/auth-profile', authenticateCustomer, auth.getMe);
site.put('/auth-profile-update', authenticateCustomer, auth.updateMe);
site.post('/auth-password-forgot', limits.email, auth.forgotPassword);
site.post('/auth-password-reset', limits.token, auth.resetPassword);
site.put('/auth-password-change', authenticateCustomer, limits.token, auth.changePassword);

// ---- თანამშრომლის ავტორიზაცია (პანელი). საჯარო რეგისტრაცია და Google-ით შესვლა არ არსებობს
// შესვლა ორ ეტაპადაა: პაროლი → Authenticator-ის კოდი (ან სანდო მოწყობილობა). სრული ტოკენი მხოლოდ ბოლოს გაიცემა
panel.post('/admin-auth-login', trustedOrigin, limits.login, staffAuth.login);
panel.post('/admin-auth-mfa-verify', trustedOrigin, limits.mfa, staffMfa.verify);
panel.post('/admin-auth-mfa-recovery', trustedOrigin, limits.mfa, staffMfa.recover);
panel.post('/admin-auth-mfa-identity-send', trustedOrigin, limits.email, staffMfa.sendIdentityCode);
panel.post('/admin-auth-mfa-setup', trustedOrigin, limits.mfa, staffMfa.setup);
panel.post('/admin-auth-mfa-enable', trustedOrigin, limits.mfa, staffMfa.enable);
panel.post('/admin-auth-mfa-replace', authenticateStaffSession, limits.staffPassword, staffMfa.replace);
panel.post('/admin-auth-mfa-recovery-codes', authenticateStaffSession, limits.staffPassword, staffMfa.regenerateRecoveryCodes);
panel.get('/admin-auth-device-list', authenticateStaffSession, staffMfa.listDevices);
panel.delete('/admin-auth-device-revoke/:id', authenticateStaffSession, staffMfa.revokeDevice);
panel.delete('/admin-auth-device-revoke-all', authenticateStaffSession, staffMfa.revokeAllDevices);
panel.post('/admin-auth-logout', authenticateStaffSession, staffAuth.logout);
panel.get('/admin-auth-profile', authenticateStaffSession, staffAuth.getProfile);
panel.post('/admin-auth-password-change', authenticateStaffSession, limits.staffPassword, staffAuth.changePassword);
panel.get('/admin-dashboard', ...staff('dashboard.view'), dashboard.getDashboard);

// ---- ტელეფონის დადასტურება SMS კოდით (ნომრის დამატება და შეცვლა)
site.post('/phone-verification-send', authenticateCustomer, limits.phoneSend, phone.sendCode);
site.post('/phone-verification-verify', authenticateCustomer, limits.phoneVerify, phone.verifyCode);
site.post('/phone-verification-cancel', authenticateCustomer, phone.cancelCode);

// ---- კატეგორიები
site.get('/category-list', categories.getCategories);
panel.get('/category-admin-list', ...staff('categories.manage'), categories.getCategories); // გამორთულებიც
site.get('/category-details/:id', categories.getCategoryById);
panel.post('/category-create', ...staff('categories.manage'), categories.createCategory);
panel.put('/category-reorder', ...staff('categories.manage'), categories.reorderCategories);
panel.put('/category-update/:id', ...staff('categories.manage'), categories.updateCategory);
panel.delete('/category-delete/:id', ...staff('categories.manage'), categories.deleteCategory);

// ---- პროდუქტები
site.get('/product-list', products.getProducts);
panel.get('/product-admin-list', ...staff('products.manage'), products.getProducts); // გამორთულებიც
panel.get('/product-admin-details/:id', ...staff('products.manage'), products.getProductById);
shared.get('/product-facets', products.getProductFacets); // ხელმისაწვდომი ფილტრები
site.get('/product-suggestions', products.getSuggestions); // ძიების მინიშნებები
shared.get('/product-by-ids', products.getProductsByIds);
site.get('/product-related/:id', products.getRelated);
site.get('/product-best-sellers', products.getBestSellersHandler);
site.get('/product-recommended', optionalCustomer, products.getRecommendedHandler);
site.get('/product-details/:id', products.getProductById);
panel.post('/product-create', ...staff('products.manage'), products.createProduct);
panel.put('/product-update/:id', ...staff('products.manage'), products.updateProduct);
panel.delete('/product-delete/:id', ...staff('products.delete'), products.deleteProduct);

// ---- კალათა
site.post('/cart-quote', limits.promo, optionalCustomer, orders.getCartQuote); // ფასები/მარაგი/ფასდაკლებები
site.put('/cart-save', authenticateCustomer, account.saveCart);
site.post('/cart-merge', authenticateCustomer, account.mergeCart);

// ---- შეკვეთები
site.get('/order-checkout-options', orders.getCheckoutOptions);
// შეკვეთის შექმნა: კურიერთან გადახდისას შეკვეთა მაშინვე დადასტურებულია და მომხმარებელს
// ელ. ფოსტაზე ეგზავნება დადასტურების წერილი (ბარათით გადახდისას — წარმატებული გადახდის შემდეგ)
site.post('/order-create', limits.order, authenticateCustomer, orders.createOrder); // მხოლოდ ანგარიშით, დადასტურებული ტელეფონით
site.get('/order-details/:id', optionalCustomer, orders.getOrderDetails);
site.get('/order-my-list', authenticateCustomer, orders.getMyOrders);
site.post('/order-cancel/:id', optionalCustomer, orders.cancelMyOrder);
panel.get('/order-list', ...staff('orders.manage'), orders.getOrders);
panel.get('/order-export', ...staff('orders.manage'), limits.export, orders.exportOrders); // CSV; იგივე ფილტრები, რაც order-list
panel.get('/order-admin-details/:id', ...staff('orders.manage'), orders.getOrderAdminDetails);
panel.put('/order-status-update/:id', ...staff('orders.manage'), orders.updateOrderStatus);

// ---- კლიენტები (პანელი)
panel.get('/customer-list', ...staff('customers.manage'), customers.listCustomers);
panel.get('/customer-export', ...staff('customers.manage'), limits.export, customers.exportCustomers); // CSV
panel.get('/customer-details/:id', ...staff('customers.manage'), customers.getCustomer);
panel.put('/customer-status-update/:id', ...staff('customers.manage'), customers.updateCustomerStatus);

// ---- თანამშრომლები (პანელი)
panel.get('/admin-user-list', ...staff('staff.manage'), staffUsers.listStaff);
panel.get('/admin-user-details/:id', ...staff('staff.manage'), staffUsers.getStaff);
panel.post('/admin-user-create', ...staff('staff.manage'), staffUsers.createStaff);
panel.put('/admin-user-update/:id', ...staff('staff.manage'), staffUsers.updateStaff);
panel.put('/admin-user-role-update/:id', ...staff('staff.manage'), staffUsers.updateStaffRole);
panel.put('/admin-user-status-update/:id', ...staff('staff.manage'), staffUsers.updateStaffStatus);
panel.post('/admin-user-password-reset/:id', ...staff('staff.manage'), staffUsers.resetStaffPassword);
panel.put('/admin-user-password-expire/:id', ...staff('staff.manage'), staffUsers.expireStaffPassword);
panel.post('/admin-user-sessions-revoke/:id', ...staff('staff.manage'), staffUsers.revokeStaffSessions);
panel.post('/admin-user-mfa-reset/:id', ...staff('staff.manage', 'staff.mfa-reset'), limits.staffPassword, staffMfa.resetStaffMfa);
panel.delete('/admin-user-delete/:id', ...staff('staff.manage'), staffUsers.deleteStaff);

// ---- ბარათით გადახდა (ბანკის callback და სატესტო გვერდი რჩება /api/payments/... — ეს მისამართები ბანკებთანაა რეგისტრირებული)
site.post('/payment-init/:orderId', limits.order, authenticateCustomer, payments.initPayment);
site.get('/payment-status/:orderId', optionalCustomer, payments.getPaymentStatus);

// ---- შეფასებები
site.get('/review-list/:productId', optionalCustomer, reviews.getReviews);
site.post('/review-create/:productId', authenticateCustomer, limits.review, reviews.createReview);
panel.get('/review-admin-list', ...staff('reviews.manage'), reviews.listAll);
panel.put('/review-moderate/:id', ...staff('reviews.manage'), reviews.moderate);
panel.delete('/review-delete/:id', ...staff('reviews.manage'), reviews.remove);

// ---- მომხმარებლის მონაცემები
site.get('/wishlist-list', authenticateCustomer, account.getWishlist);
site.post('/wishlist-add', authenticateCustomer, account.addToWishlist);
site.delete('/wishlist-remove/:id', authenticateCustomer, account.removeFromWishlist);
site.post('/viewed-sync', authenticateCustomer, account.syncViewed);
site.get('/address-list', authenticateCustomer, account.getAddresses);
site.post('/address-create', authenticateCustomer, account.createAddress);
site.put('/address-update/:id', authenticateCustomer, account.updateAddress);
site.delete('/address-delete/:id', authenticateCustomer, account.deleteAddress);

// ---- მაღაზიის შიგთავსი
site.get('/brand-list', store.getBrands);
site.get('/brand-details/:slug', store.getBrand);
site.get('/banner-list', store.getBanners);
site.get('/campaign-list', store.getCampaigns);
site.get('/store-settings', store.getSettings);
site.get('/store-page/:page', store.getPage);
panel.get('/store-settings-full', ...staff('settings.view'), store.getSettingsFull);
panel.put('/store-settings-update', ...staff('settings.manage'), store.updateSettings);

// ადმინის CRUD: /<რესურსი>-admin-list, -create, -update/:id, -delete/:id
Object.entries({
  brand: store.brandAdmin,
  banner: store.bannerAdmin,
  campaign: store.promotionAdmin,
  'promo-code': store.promoCodeAdmin,
  bundle: store.bundleAdmin,
}).forEach(([name, handlers]) => {
  panel.get(`/${name}-admin-list`, ...staff('marketing.manage'), handlers.list);
  panel.post(`/${name}-create`, ...staff('marketing.manage'), handlers.create);
  panel.put(`/${name}-update/:id`, ...staff('marketing.manage'), handlers.update);
  panel.delete(`/${name}-delete/:id`, ...staff('marketing.manage'), handlers.remove);
});

// ---- სურათები
panel.post('/image-upload', ...staff('products.manage'), express.raw({ type: 'image/*', limit: '12mb' }), images.uploadImage);
router.get('/image/:id', images.getImage);

module.exports = router;
