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
const roles = require('../controllers/roleController');
const audit = require('../controllers/auditController');
const inventory = require('../controllers/inventoryController');
const transfer = require('../controllers/productTransferController');
const { limits, trustedOrigin } = require('../middleware/security');
const { customerGate, adminGate, sharedGate } = require('../middleware/accessGate');
const { authenticateCustomer, optionalCustomer, authenticateStaffSession, staff } = require('../middleware/auth');

/*
 * API — სახელები ფორმატით /api/<რესურსი>-<მოქმედება>, რომ endpoint-იდან ჩანდეს რას აკეთებს.
 *
 * ორი დამოუკიდებელი დომენი: კლიენტი (authenticateCustomer → req.user) და თანამშრომელი (staff(უფლება) → req.staff).
 * ტოკენები ურთიერთშენაცვლებადი არ არის. staff() ამოწმებს სესიას, როლს, უფლებას და ცვლილებას აუდიტში წერს.
 * staff.any(...) — საკმარისია ერთ-ერთი; ზუსტ უფლებას controller ამოწმებს (სტატუსი, ველები). რეესტრი: constants/permissions.js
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
panel.get('/category-admin-list', ...staff.any('categories.view', 'products.view'), categories.getCategories); // გამორთულებიც
site.get('/category-details/:id', categories.getCategoryById);
panel.post('/category-create', ...staff('categories.create'), categories.createCategory);
panel.put('/category-reorder', ...staff('categories.navigation.manage'), categories.reorderCategories);
panel.get('/category-attribute-details', ...staff.any('categories.attributes.view', 'products.attributes.manage'), categories.getCategoryAttributes);
panel.put('/category-update/:id', ...staff.any('categories.update', 'categories.activate', 'categories.deactivate', 'categories.navigation.manage', 'categories.attributes.manage', 'categories.attributes.activate', 'categories.filters.manage', 'categories.cards.manage'), categories.updateCategory);
panel.delete('/category-delete/:id', ...staff('categories.delete'), categories.deleteCategory);

// ---- პროდუქტები
site.get('/product-list', products.getProducts);
panel.get('/product-admin-list', ...staff('products.view'), products.getProducts); // გამორთულებიც
panel.get('/product-admin-details/:id', ...staff('products.view'), products.getProductById);
shared.get('/product-facets', products.getProductFacets); // ხელმისაწვდომი ფილტრები
site.get('/product-suggestions', products.getSuggestions); // ძიების მინიშნებები
shared.get('/product-by-ids', products.getProductsByIds);
site.get('/product-related/:id', products.getRelated);
site.get('/product-best-sellers', products.getBestSellersHandler);
site.get('/product-recommended', optionalCustomer, products.getRecommendedHandler);
site.get('/product-details/:id', products.getProductById);
panel.post('/product-create', ...staff('products.create'), products.createProduct);
panel.put('/product-update/:id', ...staff.any('products.update', 'products.attributes.manage', 'products.price.update', 'products.stock.update', 'products.images.manage', 'products.variants.manage', 'products.sku.manage', 'products.activate', 'products.deactivate'), products.updateProduct);
panel.post('/product-sku-generate', ...staff('products.sku.manage'), products.generateSku);
panel.delete('/product-delete/:id', ...staff('products.delete'), products.deleteProduct);

// ---- პროდუქტების იმპორტი და ექსპორტი (CSV, XLSX)
panel.get('/product-export', ...staff('products.export'), limits.export, transfer.exportProducts);
panel.get('/product-import-template', ...staff.any('products.import', 'products.export'), transfer.downloadTemplate);
// ფაილი მხოლოდ მოწმდება და გეგმა სერვერზე ინახება; პროდუქტები execute-მდე არ იცვლება
panel.post('/product-import-validate', ...staff('products.import'), limits.import, express.raw({ type: () => true, limit: '6mb' }), transfer.validateImport);
panel.post('/product-import-execute/:id', ...staff('products.import'), limits.import, transfer.executeImport);
panel.get('/product-import-list', ...staff.any('products.import', 'products.import.history.view'), transfer.listImports); // საკუთარი; ყველასი — ისტორიის უფლებით
panel.get('/product-import-details/:id', ...staff.any('products.import', 'products.import.history.view'), transfer.getImport);
panel.get('/product-import-report/:id', ...staff.any('products.import', 'products.import.history.view'), transfer.downloadReport);
panel.post('/product-import-rollback/:id', ...staff('products.import.rollback'), limits.import, transfer.rollbackImport);

// ---- მარაგები
panel.get('/inventory-list', ...staff('inventory.view'), inventory.listInventory);
panel.get('/inventory-export', ...staff('inventory.export'), limits.export, inventory.exportInventory); // CSV
panel.get('/inventory-movement-list', ...staff('inventory.history.view'), inventory.listMovements); // ისტორია მხოლოდ იკითხება
panel.post('/inventory-adjust/:id', ...staff('inventory.adjust'), inventory.adjust);
panel.put('/inventory-tracking-update/:id', ...staff('inventory.tracking.manage'), inventory.updateTracking);
panel.put('/inventory-threshold-update/:id', ...staff('inventory.threshold.manage'), inventory.updateThreshold);
panel.put('/inventory-settings-update', ...staff('inventory.threshold.manage'), inventory.updateInventorySettings);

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
panel.get('/order-list', ...staff('orders.view'), orders.getOrders);
panel.get('/order-export', ...staff('orders.export'), limits.export, orders.exportOrders); // CSV; იგივე ფილტრები, რაც order-list
panel.get('/order-admin-details/:id', ...staff('orders.details.view'), orders.getOrderAdminDetails);
panel.put('/order-status-update/:id', ...staff.any('orders.status.processing', 'orders.status.shipped', 'orders.status.completed', 'orders.cancel'), orders.updateOrderStatus);

// ---- კლიენტები (პანელი)
panel.get('/customer-list', ...staff('customers.view'), customers.listCustomers);
panel.get('/customer-export', ...staff('customers.export'), limits.export, customers.exportCustomers); // CSV
panel.get('/customer-details/:id', ...staff('customers.details.view'), customers.getCustomer);
panel.put('/customer-status-update/:id', ...staff.any('customers.activate', 'customers.deactivate'), customers.updateCustomerStatus);

// ---- თანამშრომლები (პანელი)
panel.get('/admin-user-list', ...staff('staff.view'), staffUsers.listStaff);
panel.get('/admin-user-details/:id', ...staff('staff.details.view'), staffUsers.getStaff);
panel.post('/admin-user-create', ...staff('staff.create', 'staff.role.assign'), limits.staffAccess, staffUsers.createStaff);
panel.put('/admin-user-update/:id', ...staff('staff.update'), limits.staffAccess, staffUsers.updateStaff);
panel.put('/admin-user-role-update/:id', ...staff('staff.role.assign'), limits.staffAccess, staffUsers.updateStaffRole);
panel.put('/admin-user-status-update/:id', ...staff.any('staff.activate', 'staff.deactivate'), limits.staffAccess, staffUsers.updateStaffStatus);
panel.post('/admin-user-password-reset/:id', ...staff('staff.password.reset'), limits.staffAccess, staffUsers.resetStaffPassword);
panel.put('/admin-user-password-expire/:id', ...staff('staff.password.reset'), limits.staffAccess, staffUsers.expireStaffPassword);
panel.post('/admin-user-sessions-revoke/:id', ...staff('staff.sessions.revoke'), limits.staffAccess, staffUsers.revokeStaffSessions);
panel.post('/admin-user-mfa-reset/:id', ...staff('staff.mfa.reset'), limits.staffPassword, staffMfa.resetStaffMfa);
panel.delete('/admin-user-delete/:id', ...staff('staff.delete'), limits.staffAccess, staffUsers.deleteStaff);

// ---- როლები და უფლებები
panel.get('/permission-list', ...staff('roles.view'), roles.listPermissions);
panel.get('/role-list', ...staff('roles.view'), roles.listRoles);
panel.get('/role-details/:id', ...staff('roles.view'), roles.getRole);
panel.post('/role-create', ...staff('roles.create'), limits.staffAccess, roles.createRole);
panel.put('/role-update/:id', ...staff('roles.update'), limits.staffAccess, roles.updateRole);
panel.put('/role-status-update/:id', ...staff.any('roles.activate', 'roles.deactivate'), limits.staffAccess, roles.updateRoleStatus);
panel.post('/role-duplicate/:id', ...staff('roles.create'), limits.staffAccess, roles.duplicateRole);
panel.delete('/role-delete/:id', ...staff('roles.delete'), limits.staffAccess, roles.deleteRole);

// ---- აუდიტი: მხოლოდ ნახვა
panel.get('/audit-list', ...staff('audit.view'), audit.listAudit);
panel.get('/audit-export', ...staff('audit.export'), limits.export, audit.exportAudit); // CSV
panel.get('/audit-details/:id', ...staff('audit.details.view'), audit.getAudit);

// ---- ბარათით გადახდა (ბანკის callback და სატესტო გვერდი რჩება /api/payments/... — ეს მისამართები ბანკებთანაა რეგისტრირებული)
site.post('/payment-init/:orderId', limits.order, authenticateCustomer, payments.initPayment);
site.get('/payment-status/:orderId', optionalCustomer, payments.getPaymentStatus);

// ---- შეფასებები
site.get('/review-list/:productId', optionalCustomer, reviews.getReviews);
site.post('/review-create/:productId', authenticateCustomer, limits.review, reviews.createReview);
panel.get('/review-admin-list', ...staff('reviews.view'), reviews.listAll);
panel.put('/review-moderate/:id', ...staff.any('reviews.approve', 'reviews.reject'), reviews.moderate);
panel.delete('/review-delete/:id', ...staff('reviews.delete'), reviews.remove);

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
panel.put('/store-settings-update', ...staff('settings.update'), store.updateSettings);

// ადმინის CRUD: /<რესურსი>-admin-list, -create, -update/:id, -delete/:id
[
  ['brand', 'brands', store.brandAdmin],
  ['banner', 'banners', store.bannerAdmin],
  ['campaign', 'campaigns', store.promotionAdmin],
  ['promo-code', 'promo-codes', store.promoCodeAdmin],
  ['bundle', 'bundles', store.bundleAdmin],
].forEach(([name, module, handlers]) => {
  // ბრენდების სია პროდუქტის გვერდსაც სჭირდება
  panel.get(`/${name}-admin-list`, ...staff.any(`${module}.view`, ...(name === 'brand' ? ['products.view'] : [])), handlers.list);
  panel.post(`/${name}-create`, ...staff(`${module}.create`), handlers.create);
  panel.put(`/${name}-update/:id`, ...staff.any(`${module}.update`, `${module}.activate`, `${module}.deactivate`), handlers.update);
  panel.delete(`/${name}-delete/:id`, ...staff(`${module}.delete`), handlers.remove);
});

// ---- სურათები
// ატვირთვა მხოლოდ მისამართს აბრუნებს; ჩანაწერში ჩაწერისას მოწმდება იმ ჩანაწერის უფლება
const IMAGE_MODULES = ['categories', 'brands', 'banners', 'campaigns'];
panel.post('/image-upload', ...staff.any('products.images.manage', ...IMAGE_MODULES.flatMap((m) => [`${m}.create`, `${m}.update`])), express.raw({ type: 'image/*', limit: '12mb' }), images.uploadImage);
router.get('/image/:id', images.getImage);

module.exports = router;
