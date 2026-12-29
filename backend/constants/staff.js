// თანამშრომლების როლები და უფლებები — ერთადერთი წყარო. პანელი უფლებებს პროფილიდან იღებს, მაგრამ ამოწმებს ყოველთვის სერვერი
const PERMISSIONS = [
  'dashboard.view',
  'products.manage',
  'products.delete',
  'categories.manage',
  'marketing.manage', // ბრენდები, ბანერები, კამპანიები, პრომოკოდები, კომპლექტები
  'orders.manage',
  'reviews.manage',
  'settings.view',
  'settings.manage',
  'customers.manage',
  'staff.manage',
  'staff.mfa-reset', // სხვა თანამშრომლის ორეტაპიანი ავტორიზაციის განულება
];
const ADMIN_ONLY = ['products.delete', 'settings.manage', 'customers.manage', 'staff.manage', 'staff.mfa-reset'];

const ROLE_PERMISSIONS = {
  admin: PERMISSIONS,
  manager: PERMISSIONS.filter((p) => !ADMIN_ONLY.includes(p)),
};
const STAFF_ROLES = Object.keys(ROLE_PERMISSIONS);
const permissionsOf = (role) => ROLE_PERMISSIONS[role] || [];

module.exports = { STAFF_ROLES, permissionsOf };
