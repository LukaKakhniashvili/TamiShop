import { lazy } from 'react';
import { tr } from './utils/i18n';

const page = (load, name = 'default') => lazy(() => load().then((m) => ({ default: m[name] })));
const resource = (name) => page(() => import('./pages/resources'), name);
const module = (path, ka, en, icon, permission, Page) => ({ path, icon, permission, Page, get label() { return tr(ka, en); } });
const group = (key, ka, en, items) => ({ key, items, get label() { return tr(ka, en); } });

/** შეტყობინებების ცენტრი ყველას უჩანს, ვისაც მინიმუმ ერთი მოვლენის ნახვის უფლება აქვს (backend/constants/notifications.js, STAFF_EVENTS) */
export const NOTIFICATION_PERMISSIONS = ['orders.view', 'transactions.view', 'returns.view', 'refunds.view', 'inventory.view', 'notifications.history.view'];

/** ანალიტიკის თითო ჩანართს საკუთარი უფლება აქვს; გვერდი იხსნება, თუ ერთი მაინც ხელმისაწვდომია */
const ANALYTICS_PERMISSIONS = ['analytics.view', 'analytics.sales.view', 'analytics.products.view', 'analytics.customers.view', 'analytics.payments.view', 'analytics.delivery.view', 'analytics.returns.view'];

/** პანელის მოდულები — ერთადერთი წყარო როუტებისთვის, მენიუსთვის და შესვლის შემდეგ გადამისამართებისთვის. უფლებები: backend/constants/permissions.js */
export const GROUPS = [
  group('main', '', '', [module('/dashboard', 'მთავარი', 'Dashboard', 'dashboard', 'dashboard.view', page(() => import('./pages/Dashboard'))), module('/analytics', 'ანალიტიკა', 'Analytics', 'sort', ANALYTICS_PERMISSIONS, page(() => import('./pages/Analytics')))]),
  group('commerce', 'გაყიდვები', 'Commerce', [
    module('/orders', 'შეკვეთები', 'Orders', 'receipt', 'orders.view', page(() => import('./pages/AdminOrders'))),
    module('/transactions', 'ტრანზაქციები', 'Transactions', 'card', 'transactions.view', page(() => import('./pages/Transactions'))),
    module('/returns', 'დაბრუნება და გაცვლა', 'Returns and refunds', 'refresh', ['returns.view', 'refunds.view', 'return-reasons.view'], page(() => import('./pages/Returns'))),
    module('/payment-methods', 'გადახდის მეთოდები', 'Payment methods', 'lock', 'payment-methods.view', page(() => import('./pages/PaymentMethods'))),
    module('/delivery-methods', 'მიწოდების მეთოდები', 'Delivery methods', 'truck', 'shipping-methods.view', page(() => import('./pages/DeliveryMethods'))),
    module('/delivery-locations', 'მიწოდების ლოკაციები', 'Delivery locations', 'pin', 'shipping-locations.view', page(() => import('./pages/Locations'))),
    module('/pickup-locations', 'გატანის წერტილები', 'Pickup locations', 'home', 'pickup-locations.view', resource('AdminPickupLocations')),
  ]),
  group('catalog', 'კატალოგი', 'Catalog', [
    module('/products', 'პროდუქტები', 'Products', 'box', 'products.view', page(() => import('./pages/AdminProducts'))),
    module('/categories', 'კატეგორიები', 'Categories', 'grid', 'categories.view', page(() => import('./pages/AdminCategories'))),
    module('/brands', 'ბრენდები', 'Brands', 'tag', 'brands.view', resource('AdminBrands')),
    module('/inventory', 'მარაგების მართვა', 'Inventory', 'list', 'inventory.view', page(() => import('./pages/Inventory'))),
    module('/import-export', 'იმპორტი და ექსპორტი', 'Import and export', 'upload', ['products.import', 'products.export', 'products.import.history.view'], page(() => import('./pages/ImportExport'))),
  ]),
  group('customers', 'კლიენტები', 'Customers', [
    module('/customers', 'კლიენტები', 'Customers', 'users', 'customers.view', page(() => import('./pages/Customers'))),
    module('/crm', 'სეგმენტები და ჭდეები', 'Segments and tags', 'filter', 'crm.view', page(() => import('./pages/Crm'))),
    module('/marketing', 'მარკეტინგი', 'Marketing', 'sparkle', ['marketing.view', 'marketing.reports.view'], page(() => import('./pages/Marketing'))),
    module('/reviews', 'შეფასებები', 'Reviews', 'star', 'reviews.view', page(() => import('./pages/AdminReviews'))),
  ]),
  group('content', 'აქციები და შიგთავსი', 'Promotions and content', [
    module('/homepage', 'მთავარი გვერდი', 'Homepage', 'monitor', 'homepage.view', page(() => import('./pages/HomepageBuilder'))),
    module('/banners', 'ბანერები', 'Banners', 'camera', 'banners.view', resource('AdminBanners')),
    module('/campaigns', 'აქციების გვერდები', 'Sale pages', 'clock', 'campaigns.view', resource('AdminCampaigns')),
    module('/promo-codes', 'პრომოკოდები', 'Promo codes', 'gift', 'promo-codes.view', resource('AdminPromoCodes')),
    module('/bundles', 'კომპლექტები', 'Bundles', 'plus', 'bundles.view', resource('AdminBundles')),
    module('/pages', 'გვერდები', 'Pages', 'file', 'pages.view', page(() => import('./pages/Pages'))),
    module('/faq', 'ხშირი კითხვები', 'FAQ', 'info', 'faq.view', resource('AdminFaq')),
    module('/media', 'მედიის ბიბლიოთეკა', 'Media library', 'image', 'media.view', page(() => import('./pages/MediaLibrary'))),
  ]),
  group('communications', 'კომუნიკაცია', 'Communications', [
    module('/notifications', 'შეტყობინებები', 'Notifications', 'bell', NOTIFICATION_PERMISSIONS, page(() => import('./pages/Notifications'))),
    module('/notification-templates', 'შეტყობინების შაბლონები', 'Notification templates', 'edit', 'notifications.view', page(() => import('./pages/NotificationTemplates'))),
    module('/notification-history', 'გაგზავნის ისტორია', 'Delivery history', 'mail', 'notifications.history.view', page(() => import('./pages/NotificationHistory'))),
  ]),
  group('administration', 'ადმინისტრირება', 'Administration', [
    module('/settings', 'მაღაზიის პარამეტრები', 'System settings', 'settings', 'settings.view', page(() => import('./pages/AdminSettings'))),
    module('/users', 'თანამშრომლები', 'Staff', 'user', 'staff.view', page(() => import('./pages/Users'))),
    module('/roles', 'როლები და უფლებები', 'Roles and permissions', 'shield', 'roles.view', page(() => import('./pages/Roles'))),
    module('/system', 'სისტემის მდგომარეობა', 'System health', 'monitor', 'system.view', page(() => import('./pages/SystemHealth'))),
    module('/audit', 'აუდიტი', 'Audit log', 'eye', 'audit.view', page(() => import('./pages/Audit'))),
  ]),
];
export const MODULES = GROUPS.flatMap((g) => g.items);
