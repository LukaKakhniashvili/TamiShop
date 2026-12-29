import { lazy } from 'react';

const page = (load, name = 'default') => lazy(() => load().then((m) => ({ default: m[name] })));
const resource = (name) => page(() => import('./pages/resources'), name);

/** პანელის მოდულები — ერთადერთი წყარო როუტებისთვის, მენიუსთვის და შესვლის შემდეგ გადამისამართებისთვის */
export const MODULES = [
  { path: '/dashboard', label: 'მთავარი', icon: 'dashboard', permission: 'dashboard.view', Page: page(() => import('./pages/Dashboard')) },
  { path: '/orders', label: 'შეკვეთები', icon: 'receipt', permission: 'orders.manage', Page: page(() => import('./pages/AdminOrders')) },
  { path: '/products', label: 'პროდუქტები', icon: 'box', permission: 'products.manage', group: 'კატალოგი', Page: page(() => import('./pages/AdminProducts')) },
  { path: '/categories', label: 'კატეგორიები', icon: 'grid', permission: 'categories.manage', Page: page(() => import('./pages/AdminCategories')) },
  { path: '/brands', label: 'ბრენდები', icon: 'tag', permission: 'marketing.manage', Page: resource('AdminBrands') },
  { path: '/reviews', label: 'შეფასებები', icon: 'star', permission: 'reviews.manage', Page: page(() => import('./pages/AdminReviews')) },
  { path: '/banners', label: 'ბანერები', icon: 'monitor', permission: 'marketing.manage', group: 'მარკეტინგი', Page: resource('AdminBanners') },
  { path: '/campaigns', label: 'კამპანიები', icon: 'clock', permission: 'marketing.manage', Page: resource('AdminCampaigns') },
  { path: '/promo-codes', label: 'პრომოკოდები', icon: 'gift', permission: 'marketing.manage', Page: resource('AdminPromoCodes') },
  { path: '/bundles', label: 'კომპლექტები', icon: 'plus', permission: 'marketing.manage', Page: resource('AdminBundles') },
  { path: '/customers', label: 'კლიენტები', icon: 'users', permission: 'customers.manage', group: 'ანგარიშები', Page: page(() => import('./pages/Customers')) },
  { path: '/users', label: 'თანამშრომლები', icon: 'shield', permission: 'staff.manage', Page: page(() => import('./pages/Users')) },
  { path: '/settings', label: 'მაღაზიის პარამეტრები', icon: 'settings', permission: 'settings.view', group: 'სისტემა', Page: page(() => import('./pages/AdminSettings')) },
];
