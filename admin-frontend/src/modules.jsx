import { lazy } from 'react';

const page = (load, name = 'default') => lazy(() => load().then((m) => ({ default: m[name] })));
const resource = (name) => page(() => import('./pages/resources'), name);

/** პანელის მოდულები — ერთადერთი წყარო როუტებისთვის, მენიუსთვის და შესვლის შემდეგ გადამისამართებისთვის. უფლებები: backend/constants/permissions.js */
export const MODULES = [
  { path: '/dashboard', label: 'მთავარი', icon: 'dashboard', permission: 'dashboard.view', Page: page(() => import('./pages/Dashboard')) },
  { path: '/orders', label: 'შეკვეთები', icon: 'receipt', permission: 'orders.view', Page: page(() => import('./pages/AdminOrders')) },
  { path: '/products', label: 'პროდუქტები', icon: 'box', permission: 'products.view', group: 'კატალოგი', Page: page(() => import('./pages/AdminProducts')) },
  { path: '/categories', label: 'კატეგორიები', icon: 'grid', permission: 'categories.view', Page: page(() => import('./pages/AdminCategories')) },
  { path: '/brands', label: 'ბრენდები', icon: 'tag', permission: 'brands.view', Page: resource('AdminBrands') },
  { path: '/inventory', label: 'მარაგების მართვა', icon: 'list', permission: 'inventory.view', Page: page(() => import('./pages/Inventory')) },
  { path: '/import-export', label: 'იმპორტი და ექსპორტი', icon: 'upload', permission: ['products.import', 'products.export', 'products.import.history.view'], Page: page(() => import('./pages/ImportExport')) },
  { path: '/reviews', label: 'შეფასებები', icon: 'star', permission: 'reviews.view', Page: page(() => import('./pages/AdminReviews')) },
  { path: '/banners', label: 'ბანერები', icon: 'monitor', permission: 'banners.view', group: 'მარკეტინგი', Page: resource('AdminBanners') },
  { path: '/campaigns', label: 'კამპანიები', icon: 'clock', permission: 'campaigns.view', Page: resource('AdminCampaigns') },
  { path: '/promo-codes', label: 'პრომოკოდები', icon: 'gift', permission: 'promo-codes.view', Page: resource('AdminPromoCodes') },
  { path: '/bundles', label: 'კომპლექტები', icon: 'plus', permission: 'bundles.view', Page: resource('AdminBundles') },
  { path: '/customers', label: 'კლიენტები', icon: 'users', permission: 'customers.view', group: 'ანგარიშები', Page: page(() => import('./pages/Customers')) },
  { path: '/users', label: 'თანამშრომლები', icon: 'user', permission: 'staff.view', Page: page(() => import('./pages/Users')) },
  { path: '/roles', label: 'როლები და უფლებები', icon: 'shield', permission: 'roles.view', Page: page(() => import('./pages/Roles')) },
  { path: '/audit', label: 'აუდიტი', icon: 'list', permission: 'audit.view', group: 'სისტემა', Page: page(() => import('./pages/Audit')) },
  { path: '/settings', label: 'მაღაზიის პარამეტრები', icon: 'settings', permission: 'settings.view', Page: page(() => import('./pages/AdminSettings')) },
];
