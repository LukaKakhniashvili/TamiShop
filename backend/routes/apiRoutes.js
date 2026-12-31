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
const orderAdmin = require('../controllers/orderAdminController');
const commerce = require('../controllers/commerceAdminController');
const config = require('../controllers/configController');
const returns = require('../controllers/returnController');
const notifications = require('../controllers/notificationController');
const content = require('../controllers/contentController');
const media = require('../controllers/mediaController');
const phone = require('../controllers/phoneController');
const accessGate = require('../controllers/accessGateController');
const staffMfa = require('../controllers/staffMfaController');
const roles = require('../controllers/roleController');
const audit = require('../controllers/auditController');
const inventory = require('../controllers/inventoryController');
const transfer = require('../controllers/productTransferController');
const analytics = require('../controllers/analyticsController');
const crm = require('../controllers/crmController');
const marketing = require('../controllers/marketingController');
const system = require('../controllers/systemController');
const { requireFeature } = require('../services/features');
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
// ელ. ფოსტის შეცვლა: პაროლი + კოდი ახალ მისამართზე
site.post('/auth-email-change-send', authenticateCustomer, limits.email, account.sendEmailChange);
site.post('/auth-email-change-verify', authenticateCustomer, limits.token, account.verifyEmailChange);
site.get('/account-overview', authenticateCustomer, account.getOverview);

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
site.get('/order-reorder/:id', authenticateCustomer, account.getReorder); // ძველი შეკვეთის ნივთები დღევანდელი ფასით
site.get('/order-document/:id', optionalCustomer, limits.document, orders.getMyOrderDocument); // PDF ამონაწერი, ?lang=ka|en
panel.get('/order-list', ...staff('orders.view'), orderAdmin.getOrders);
panel.get('/order-export', ...staff('orders.export'), limits.export, orderAdmin.exportOrders); // CSV; იგივე ფილტრები, რაც order-list, ან ids=
panel.get('/order-admin-details/:id', ...staff('orders.details.view'), orderAdmin.getOrderAdminDetails);
panel.get('/order-admin-document/:id', ...staff('orders.details.view'), limits.document, orderAdmin.getOrderDocument);
const ORDER_STATUS = ['orders.status.processing', 'orders.status.ready', 'orders.status.shipped', 'orders.status.completed', 'orders.cancel'];
panel.put('/order-status-update/:id', ...staff.any(...ORDER_STATUS), orderAdmin.updateOrderStatus);
panel.put('/order-shipping-update/:id', ...staff('orders.shipping.manage'), orderAdmin.updateShipping);
panel.get('/order-assignee-list', ...staff('orders.assign'), orderAdmin.listAssignees);
panel.put('/order-assign/:id', ...staff('orders.assign'), orderAdmin.assignOrder);
panel.post('/order-note-create/:id', ...staff('orders.notes.manage'), orderAdmin.addNote);
// თითო შეკვეთა ცალკე მოწმდება და პასუხში თავისი შედეგი აქვს
panel.post('/order-bulk-assign', ...staff('orders.bulk.update', 'orders.assign'), orderAdmin.bulkAssign);
panel.post('/order-bulk-status', ...staff('orders.bulk.update'), orderAdmin.bulkStatus);

// ---- გადახდები და თანხის დაბრუნება
panel.get('/transaction-list', ...staff('transactions.view'), commerce.listTransactions);
panel.get('/transaction-details/:id', ...staff('transactions.view'), commerce.getTransaction);
panel.get('/transaction-export', ...staff('transactions.export'), limits.export, commerce.exportTransactions); // ?format=csv|xlsx
panel.post('/transaction-confirm/:id', ...staff('transactions.confirm'), limits.staffAccess, commerce.confirmTransaction);
panel.post('/transaction-sync/:id', ...staff('transactions.sync'), limits.staffAccess, commerce.syncTransactionStatus);
panel.post('/transaction-exception-resolve/:id', ...staff('transactions.exceptions.resolve'), commerce.resolveException);
panel.get('/refund-list', ...staff('refunds.view'), commerce.listRefunds);
panel.get('/refund-details/:id', ...staff('refunds.view'), commerce.getRefund);
panel.get('/refund-options/:orderId', ...staff('refunds.create'), commerce.getRefundOptions);
panel.post('/refund-create/:orderId', ...staff('refunds.create'), limits.staffAccess, commerce.createRefund);
panel.post('/refund-confirm/:id', ...staff('refunds.confirm'), limits.staffAccess, commerce.confirmRefund);
panel.post('/refund-cancel/:id', ...staff('refunds.cancel'), commerce.cancelRefund);

// ---- დაბრუნება და გაცვლა
site.get('/return-options/:orderId', authenticateCustomer, returns.getOptions);
site.post('/return-create/:orderId', authenticateCustomer, limits.review, returns.createReturn);
site.get('/return-list', authenticateCustomer, returns.listReturns);
site.get('/return-details/:id', authenticateCustomer, returns.getReturn);
site.post('/return-cancel/:id', authenticateCustomer, returns.cancelReturn);
site.post('/return-image-upload', authenticateCustomer, limits.review, express.raw({ type: 'image/*', limit: '12mb' }), returns.uploadImage);
site.get('/return-image/:id', authenticateCustomer, returns.getImage); // პირადი სურათი: მხოლოდ მფლობელი
panel.get('/return-admin-list', ...staff('returns.view'), commerce.listReturns);
panel.get('/return-admin-details/:id', ...staff('returns.view'), commerce.getReturn);
panel.get('/return-admin-image/:id', ...staff('returns.view'), returns.getAdminImage);
panel.put('/return-status-update/:id', ...staff.any('returns.review', 'returns.approve', 'returns.reject', 'returns.receive', 'returns.complete'), commerce.updateReturnStatus);
panel.post('/return-inspect/:id', ...staff('returns.receive'), commerce.inspectReturn);
panel.post('/return-note-create/:id', ...staff('returns.notes.manage'), commerce.addReturnNote);
panel.post('/return-exchange-quote/:id', ...staff('returns.exchange'), commerce.quoteExchange);
panel.post('/return-exchange-create/:id', ...staff('returns.exchange'), limits.staffAccess, commerce.createExchange);

// ---- შეტყობინებები
site.get('/notification-list', authenticateCustomer, notifications.listMine);
site.get('/notification-count', authenticateCustomer, notifications.countMine);
site.post('/notification-read/:id', authenticateCustomer, notifications.readMine);
site.post('/notification-read-all', authenticateCustomer, notifications.readAllMine);
// თანამშრომელი მხოლოდ იმას ხედავს, რისი უფლებაც აქვს
panel.get('/admin-notification-list', ...staff.any(...notifications.STAFF_PERMISSIONS), notifications.listStaff);
panel.post('/admin-notification-read', ...staff.any(...notifications.STAFF_PERMISSIONS), notifications.readStaff);
panel.get('/notification-template-list', ...staff('notifications.view'), notifications.listTemplates);
panel.get('/notification-template-details', ...staff('notifications.view'), notifications.getTemplate); // ?event=&channel=
panel.put('/notification-template-update', ...staff('notifications.templates.update'), notifications.updateTemplate);
panel.post('/notification-template-reset', ...staff('notifications.templates.update'), notifications.resetTemplate);
panel.post('/notification-template-preview', ...staff('notifications.view'), notifications.previewTemplate);
panel.get('/notification-delivery-list', ...staff('notifications.history.view'), notifications.listDeliveries);
panel.post('/notification-delivery-retry/:id', ...staff('notifications.history.retry'), notifications.retry);

// ---- კლიენტები (პანელი)
panel.get('/customer-list', ...staff('customers.view'), customers.listCustomers);
panel.get('/customer-export', ...staff('customers.export'), limits.export, customers.exportCustomers); // CSV
panel.get('/customer-details/:id', ...staff('customers.details.view'), customers.getCustomer);
panel.put('/customer-status-update/:id', ...staff.any('customers.activate', 'customers.deactivate'), customers.updateCustomerStatus);

// ---- ანალიტიკა: ?range=today|yesterday|7d|30d|month|prev_month|year|custom&from=&to=&unit=day|week|month|quarter|year
panel.get('/analytics-overview', ...staff('analytics.view'), analytics.getOverview);
panel.get('/analytics-sales', ...staff('analytics.sales.view'), analytics.getSales);
panel.get('/analytics-orders', ...staff('analytics.sales.view'), analytics.getOrders);
panel.get('/analytics-products', ...staff('analytics.products.view'), analytics.getProducts); // ?dimension=product|variant|category|brand, ?view=unsold
panel.get('/analytics-customers', ...staff('analytics.customers.view'), analytics.getCustomers);
panel.get('/analytics-payments', ...staff('analytics.payments.view'), analytics.getPayments);
panel.get('/analytics-delivery', ...staff('analytics.delivery.view'), analytics.getDelivery);
panel.get('/analytics-returns', ...staff('analytics.returns.view'), analytics.getReturns);
panel.get('/analytics-export', ...staff('analytics.export'), limits.export, analytics.exportReport); // განყოფილების უფლებას controller ამოწმებს

// ---- CRM
panel.get('/crm-customer-details/:id', ...staff('crm.customers.details.view'), crm.getCustomer);
panel.get('/crm-customer-search', ...staff('customers.view'), crm.searchCustomers);
panel.get('/crm-tag-list', ...staff('crm.view'), crm.listTags);
panel.post('/crm-tag-create', ...staff('crm.tags.manage'), crm.createTag);
panel.put('/crm-tag-update/:id', ...staff('crm.tags.manage'), crm.updateTag);
panel.delete('/crm-tag-delete/:id', ...staff('crm.tags.manage'), crm.deleteTag);
panel.put('/crm-tag-assign/:id', ...staff('crm.tags.assign'), crm.assignTags);
panel.post('/crm-tag-bulk-assign', ...staff('crm.tags.assign'), crm.bulkAssign);
panel.get('/crm-segment-list', ...staff('crm.view'), crm.listSegments);
panel.get('/crm-segment-details/:id', ...staff('crm.segments.manage'), crm.getSegment);
panel.post('/crm-segment-preview', ...staff('crm.segments.manage'), crm.previewSegment);
panel.post('/crm-segment-create', ...staff('crm.segments.manage'), crm.createSegment);
panel.put('/crm-segment-update/:id', ...staff('crm.segments.manage'), crm.updateSegment);
panel.delete('/crm-segment-delete/:id', ...staff('crm.segments.manage'), crm.deleteSegment);
panel.post('/crm-segment-recalculate/:id', ...staff('crm.view'), crm.recalculateSegment);
panel.get('/crm-segment-customer-list/:id', ...staff('crm.view', 'customers.view'), crm.segmentCustomers);
panel.get('/crm-note-list/:id', ...staff('crm.notes.view'), crm.listNotes); // :id — კლიენტი
panel.post('/crm-note-create/:id', ...staff('crm.notes.create'), crm.createNote); // :id — კლიენტი
panel.put('/crm-note-update/:id', ...staff('crm.notes.update'), crm.updateNote);
panel.delete('/crm-note-delete/:id', ...staff('crm.notes.delete'), crm.deleteNote);

// ---- მარკეტინგი: კლიენტი
site.get('/marketing-consent-details', authenticateCustomer, marketing.getConsent);
site.put('/marketing-consent-update', authenticateCustomer, marketing.saveConsent);
site.post('/marketing-unsubscribe', limits.token, marketing.unsubscribe); // წერილის ბმულით, შესვლის გარეშე
site.get('/offer-list', authenticateCustomer, marketing.listOffers);
site.get('/product-alert-list', authenticateCustomer, marketing.listAlerts);
site.post('/product-alert-create', authenticateCustomer, limits.review, marketing.createAlert);
site.delete('/product-alert-delete/:id', authenticateCustomer, marketing.deleteAlert);
// ---- მარკეტინგი: პანელი. აქციების გვერდები (campaign-*) სხვა რესურსია
panel.get('/marketing-overview', ...staff('marketing.view'), marketing.getOverview);
panel.get('/marketing-offer-list', ...staff('marketing.view'), marketing.listOffersAdmin);
panel.post('/marketing-offer-create', ...staff('marketing.offers.manage'), marketing.createOffer);
panel.put('/marketing-offer-update/:id', ...staff('marketing.offers.manage'), marketing.updateOffer);
panel.delete('/marketing-offer-delete/:id', ...staff('marketing.offers.manage'), marketing.deleteOffer);
panel.get('/marketing-template-list', ...staff('marketing.view'), marketing.listTemplates);
panel.post('/marketing-template-create', ...staff('marketing.templates.manage'), marketing.createTemplate);
panel.put('/marketing-template-update/:id', ...staff('marketing.templates.manage'), marketing.updateTemplate);
panel.delete('/marketing-template-delete/:id', ...staff('marketing.templates.manage'), marketing.deleteTemplate);
panel.get('/marketing-campaign-list', ...staff('marketing.view'), marketing.listCampaigns);
panel.get('/marketing-campaign-details/:id', ...staff('marketing.view'), marketing.getCampaign);
panel.get('/marketing-campaign-recipient-list/:id', ...staff('marketing.view', 'customers.view'), marketing.listRecipients);
panel.post('/marketing-campaign-create', ...staff('marketing.campaigns.create'), marketing.createCampaign);
panel.put('/marketing-campaign-update/:id', ...staff('marketing.campaigns.update'), marketing.updateCampaign);
panel.post('/marketing-campaign-preview/:id', ...staff('marketing.view'), marketing.previewCampaign);
panel.post('/marketing-campaign-send/:id', ...staff('marketing.campaigns.send'), limits.staffAccess, marketing.sendCampaign);
panel.post('/marketing-campaign-schedule/:id', ...staff('marketing.campaigns.schedule'), limits.staffAccess, marketing.scheduleCampaign);
panel.post('/marketing-campaign-pause/:id', ...staff('marketing.campaigns.cancel'), marketing.pauseCampaign);
panel.post('/marketing-campaign-resume/:id', ...staff('marketing.campaigns.cancel'), marketing.resumeCampaign);
panel.post('/marketing-campaign-cancel/:id', ...staff('marketing.campaigns.cancel'), marketing.cancelCampaign);
panel.post('/marketing-campaign-archive/:id', ...staff('marketing.campaigns.update'), marketing.archiveCampaign);
panel.delete('/marketing-campaign-delete/:id', ...staff('marketing.campaigns.delete'), marketing.deleteCampaign);
panel.get('/marketing-cart-list', ...staff('marketing.view'), marketing.listCarts);
panel.get('/marketing-alert-list', ...staff('marketing.view'), marketing.listAlertsAdmin);
panel.get('/marketing-report', ...staff('marketing.reports.view'), marketing.getReport);
panel.get('/marketing-report-export', ...staff('marketing.reports.export'), limits.export, marketing.exportReport);

// ---- სისტემის მდგომარეობა
panel.get('/system-health', ...staff('system.view'), system.getHealth);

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
site.get('/review-list/:productId', requireFeature('reviews'), optionalCustomer, reviews.getReviews);
site.post('/review-create/:productId', requireFeature('reviews'), authenticateCustomer, limits.review, reviews.createReview);
panel.get('/review-admin-list', ...staff('reviews.view'), reviews.listAll);
panel.put('/review-moderate/:id', ...staff.any('reviews.approve', 'reviews.reject'), reviews.moderate);
panel.delete('/review-delete/:id', ...staff('reviews.delete'), reviews.remove);

// ---- მომხმარებლის მონაცემები
site.get('/wishlist-list', requireFeature('wishlist'), authenticateCustomer, account.getWishlist);
site.post('/wishlist-add', requireFeature('wishlist'), authenticateCustomer, account.addToWishlist);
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
site.get('/store-page/:page', content.getPublicPage);
site.get('/page-list', content.listPublicPages);
site.get('/homepage', content.getHomepage);
site.get('/homepage-products/:key', content.getHomepageProducts);
panel.get('/store-settings-full', ...staff('settings.view'), store.getSettingsFull);
panel.put('/store-settings-update', ...staff('settings.update'), store.updateSettings);
panel.put('/store-settings-section-update/:section', ...staff.any(...config.SECTION_PERMISSIONS), config.updateSection); // general | commerce | returns | features | maintenance
panel.get('/store-settings-history', ...staff('settings.view'), config.settingsHistory);
panel.get('/payment-method-admin-list', ...staff('payment-methods.view'), config.listPaymentMethods);
panel.put('/payment-method-update/:id', ...staff.any('payment-methods.update', 'payment-methods.activate', 'payment-methods.deactivate'), config.updatePaymentMethod);

// ---- გვერდები და მთავარი გვერდი: რედაქტირება მონახაზს ცვლის, საიტს — მხოლოდ გამოქვეყნება
panel.get('/page-admin-list', ...staff('pages.view'), content.listPages);
panel.get('/page-admin-details/:id', ...staff('pages.view'), content.getPage);
panel.get('/page-revision-details/:id', ...staff('pages.view'), content.getRevision); // ?version=
panel.post('/page-create', ...staff('pages.create'), content.createPage);
panel.put('/page-update/:id', ...staff('pages.update'), content.updatePage);
panel.post('/page-publish/:id', ...staff('pages.publish'), content.publishPage);
panel.post('/page-unpublish/:id', ...staff('pages.publish'), content.unpublishPage);
panel.post('/page-archive/:id', ...staff('pages.archive'), content.archivePage);
panel.post('/page-revision-restore/:id', ...staff('pages.update'), content.restoreRevision);
panel.get('/homepage-admin', ...staff('homepage.view'), content.getHomepageAdmin);
panel.get('/homepage-preview', ...staff('homepage.view'), content.previewHomepage);
panel.put('/homepage-update', ...staff('homepage.update'), content.updateHomepage);
panel.post('/homepage-publish', ...staff('homepage.publish'), content.publishHomepage);
panel.post('/homepage-restore', ...staff('homepage.update'), content.restoreHomepage);

// ---- მედიის ბიბლიოთეკა
panel.get('/media-list', ...staff('media.view'), media.listMedia);
panel.get('/media-details/:id', ...staff('media.view'), media.getMedia);
panel.post('/media-upload', ...staff('media.upload'), limits.upload, express.raw({ type: 'image/*', limit: '12mb' }), media.uploadMedia);
panel.put('/media-update/:id', ...staff('media.update'), media.updateMedia);
panel.put('/media-status-update/:id', ...staff('media.archive'), media.updateMediaStatus);
panel.delete('/media-delete/:id', ...staff('media.delete'), media.deleteMedia);

const ALSO_VIEW = { brand: ['products.view'], 'shipping-location': ['shipping-methods.view', 'pickup-locations.view'], 'shipping-method': ['payment-methods.view'] };
// ადმინის CRUD: /<რესურსი>-admin-list, -create, -update/:id, -delete/:id
[
  ['brand', 'brands', store.brandAdmin],
  ['banner', 'banners', store.bannerAdmin],
  ['campaign', 'campaigns', store.promotionAdmin],
  ['promo-code', 'promo-codes', store.promoCodeAdmin],
  ['bundle', 'bundles', store.bundleAdmin],
  ['shipping-method', 'shipping-methods', config.deliveryMethodAdmin],
  ['shipping-location', 'shipping-locations', config.locationAdmin],
  ['pickup-location', 'pickup-locations', config.pickupAdmin],
  ['return-reason', 'return-reasons', config.returnReasonAdmin],
  ['faq', 'faq', content.faqAdmin],
].forEach(([name, module, handlers]) => {
  // ბრენდების სია პროდუქტის გვერდსაც სჭირდება, ლოკაციები — ტარიფებსა და გატანის წერტილებს
  panel.get(`/${name}-admin-list`, ...staff.any(`${module}.view`, ...(ALSO_VIEW[name] || [])), handlers.list);
  panel.post(`/${name}-create`, ...staff(`${module}.create`), handlers.create);
  panel.put(`/${name}-update/:id`, ...staff.any(`${module}.update`, `${module}.activate`, `${module}.deactivate`), handlers.update);
  panel.delete(`/${name}-delete/:id`, ...staff(`${module}.delete`), handlers.remove);
});

// ---- სურათები
// ატვირთვა მხოლოდ მისამართს აბრუნებს; ჩანაწერში ჩაწერისას მოწმდება იმ ჩანაწერის უფლება
const IMAGE_MODULES = ['categories', 'brands', 'banners', 'campaigns'];
panel.post('/image-upload', ...staff.any('products.images.manage', ...IMAGE_MODULES.flatMap((m) => [`${m}.create`, `${m}.update`])), limits.upload, express.raw({ type: 'image/*', limit: '12mb' }), images.uploadImage);
router.get('/image/:id', images.getImage);

module.exports = router;
