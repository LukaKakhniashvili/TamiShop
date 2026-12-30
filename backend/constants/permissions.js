/*
 * უფლებების რეესტრი — ერთადერთი წყარო. ახალი მოდული თავის უფლებებს აქ ამატებს: ისინი ავტომატურად ჩნდება როლების
 * გვერდზე და აქვს ადმინისტრატორს; სხვა როლს არ ენიჭება, სანამ ადმინისტრატორი არ მონიშნავს. პანელიდან ახალი გასაღები ვერ იქმნება.
 *
 * level:
 *   normal     ჩვეულებრივი მოქმედება
 *   sensitive  კონფიდენციალური მონაცემების მასობრივი ნახვა ან ექსპორტი
 *   security   თანამშრომლების ანგარიშების მართვა
 *   ორივე „მგრძნობიარეა" (isSensitive): როლში დამატება, მოხსნა ან ასეთი როლის მინიჭება პაროლს ითხოვს (services/confirmation.js)
 *   admin      მხოლოდ დაცული ადმინისტრატორი; სხვა როლს ვერ მიენიჭება
 */
const op = (operation, ka, en, descriptionKa, descriptionEn, { level = 'normal', requires, trackDenied = level !== 'normal', optIn = false } = {}) => ({ operation, ka, en, descriptionKa, descriptionEn, level, requires, trackDenied, optIn });

// trackDenied — უარყოფილი მცდელობა აუდიტში იწერება
// optIn — მენეჯერის საწყის როლს არ ეკუთვნის: საწყისი როლის შექმნის შემდეგ დამატებული უფლება მხოლოდ ადმინისტრატორის გადაწყვეტილებით ენიჭება

/** სტანდარტული რესურსი: ნახვა, დამატება, რედაქტირება, წაშლა, ჩართვა, გამორთვა */
const crud = ({ delete: deleteNote = ['', ''], update = ['ყველა ველი, სტატუსის გარდა', 'Every field except the status'], create = ['', ''] } = {}) => [
  op('view', 'ნახვა', 'View', 'სია და დეტალები, გამორთულების ჩათვლით', 'List and details, including inactive records'),
  op('create', 'დამატება', 'Create', create[0] || 'გააქტიურების უფლების გარეშე ჩანაწერი გამორთული იქმნება', create[1] || 'Without the activate permission the record is created inactive'),
  op('update', 'რედაქტირება', 'Edit', ...update),
  op('delete', 'წაშლა', 'Delete', deleteNote[0] || 'სამუდამოდ წაშლა', deleteNote[1] || 'Permanent deletion'),
  op('activate', 'გააქტიურება', 'Activate', 'საიტზე გამოჩენა', 'Make visible in the store'),
  op('deactivate', 'გამორთვა', 'Deactivate', 'საიტიდან დამალვა', 'Hide from the store'),
];

const MODULES = [
  {
    key: 'dashboard', ka: 'მთავარი', en: 'Dashboard',
    operations: [op('view', 'ნახვა', 'View', 'შეკვეთების, პროდუქტებისა და შეფასებების ბლოკები ჩანს მხოლოდ შესაბამისი ნახვის უფლებით', 'Order, product and review blocks appear only with the matching view permission')],
  },
  {
    key: 'products', ka: 'პროდუქტები', en: 'Products',
    operations: [
      op('view', 'ნახვა', 'View', 'პროდუქტების სია და დეტალები, გამორთულების ჩათვლით', 'Product list and details, including inactive products'),
      op('create', 'დამატება', 'Create', 'ახალი პროდუქტი საწყისი ფასით. SKU ავტომატურად ენიჭება; მარაგი, სურათები, ვარიანტები და გამოქვეყნება ცალკე უფლებებია', 'New product with its initial price. The SKU is assigned automatically; stock, images, variants and publishing need their own permissions'),
      op('update', 'რედაქტირება', 'Edit', 'აღწერა, კატეგორია, მახასიათებლები, ინგლისური თარგმანი და სხვა ველები - SKU-ს, ფასის, მარაგის, სურათების, ვარიანტებისა და სტატუსის გარდა', 'Description, category, specifications, English translations and other fields, but not SKU, price, stock, images, variants or status'),
      op('delete', 'წაშლა', 'Delete', 'სამუდამოდ წაშლა შეფასებებთან ერთად', 'Permanent deletion together with reviews'),
      op('activate', 'გააქტიურება', 'Activate', 'საიტზე გამოჩენა', 'Make visible in the store'),
      op('deactivate', 'გამორთვა', 'Deactivate', 'საიტიდან დამალვა', 'Hide from the store'),
      op('price.update', 'ფასის შეცვლა', 'Change price', 'ფასი, ძველი ფასი და ფასდაკლება, ვარიანტებისაც', 'Price, old price and discount, including variants'),
      op('stock.update', 'მარაგის შეცვლა', 'Change stock', 'რაოდენობა და ხელმისაწვდომობა, ვარიანტებისაც', 'Quantity and availability, including variants'),
      op('images.manage', 'სურათების მართვა', 'Manage images', 'ატვირთვა, წაშლა და მთავარი სურათი', 'Upload, removal and the main image'),
      op('variants.manage', 'ვარიანტების მართვა', 'Manage variants', 'ვარიანტის დამატება, წაშლა და თვისებები. ახალ ვარიანტს ფასის უფლებაც სჭირდება', 'Add, remove and edit variants. A new variant also needs the price permission'),
      op('attributes.manage', 'მახასიათებლების შევსება', 'Manage attribute values', 'კატეგორიის მახასიათებლების მნიშვნელობები პროდუქტზე, იმპორტითაც', 'Values of category attributes on a product, including by import', { optIn: true, trackDenied: true }),
      op('sku.manage', 'SKU-ს მართვა', 'Manage SKU', 'პროდუქტისა და ვარიანტის კოდის ხელით მითითება, შეცვლა და გენერაცია', 'Enter, change and generate product and variant codes', { optIn: true, trackDenied: true }),
      op('import', 'იმპორტი', 'Import', 'CSV და XLSX ფაილი. თითოეულ ცვლილებას თავისი უფლებაც სჭირდება: ფასს - ფასის, SKU-ს - SKU-ს, რაოდენობას - მარაგის კორექტირების', 'CSV and XLSX files. Every change also needs its own permission: price, SKU, stock adjustment and so on', { optIn: true, trackDenied: true }),
      op('export', 'ექსპორტი', 'Export', 'კატალოგის ჩამოტვირთვა CSV ან XLSX ფაილად', 'Download the catalogue as CSV or XLSX', { optIn: true, trackDenied: true }),
      op('import.history.view', 'იმპორტის ისტორია', 'Import history', 'ყველა თანამშრომლის იმპორტი, შედეგები და შეცდომების ანგარიში', 'Imports of all employees, results and error reports', { optIn: true }),
      op('import.rollback', 'იმპორტის გაუქმება', 'Roll back an import', 'მხოლოდ მაშინ, თუ იმპორტირებული ჩანაწერები მას შემდეგ არ შეცვლილა', 'Only when the imported records have not changed since', { optIn: true, trackDenied: true, requires: ['products.import.history.view'] }),
    ],
  },
  {
    key: 'inventory', ka: 'მარაგები', en: 'Inventory',
    operations: [
      op('view', 'ნახვა', 'View', 'ფაქტობრივი, დაჯავშნილი და ხელმისაწვდომი რაოდენობები', 'On-hand, reserved and available quantities', { optIn: true }),
      op('adjust', 'რაოდენობის კორექტირება', 'Adjust stock', 'გაზრდა, შემცირება და ზუსტი რაოდენობა მიზეზის მითითებით', 'Increase, decrease or set the quantity with a reason', { optIn: true, trackDenied: true }),
      op('tracking.manage', 'აღრიცხვის რეჟიმი', 'Manage tracking', 'რაოდენობის აღრიცხვის ჩართვა საწყისი მარაგით ან გამორთვა', 'Turn quantity tracking on with an opening stock, or off', { optIn: true, trackDenied: true }),
      op('threshold.manage', 'დაბალი მარაგის ზღვარი', 'Manage thresholds', 'საერთო ზღვარი და გამონაკლისები', 'Store-wide threshold and overrides', { optIn: true }),
      op('history.view', 'ისტორიის ნახვა', 'View history', 'მარაგის ყველა მოძრაობა', 'All stock movements', { optIn: true }),
      op('export', 'ექსპორტი (CSV)', 'Export (CSV)', 'გაფილტრული სია რაოდენობებით', 'Filtered list with quantities', { optIn: true, trackDenied: true }),
    ],
  },
  { key: 'categories', ka: 'კატეგორიები', en: 'Categories', operations: [
    ...crud({ update: ['ტექსტი, მშობელი, ხატულა, სურათი და საძიებო სინონიმები', 'Text, parent, icon, image and search synonyms'], delete: ['მხოლოდ ცარიელი კატეგორია', 'Empty categories only'] }),
    op('navigation.manage', 'ნავიგაციის მართვა', 'Manage navigation', 'კატალოგსა და მთავარ გვერდზე გამოჩენა და რიგითობა', 'Visibility and order in the catalogue menu and on the homepage', { optIn: true }),
    op('attributes.view', 'მახასიათებლების ნახვა', 'View attributes', 'კატეგორიის მახასიათებლები, ფილტრები და ბარათის პარამეტრები', 'Category attributes, filter and product card settings', { optIn: true }),
    op('attributes.manage', 'მახასიათებლების მართვა', 'Manage attributes', 'დამატება, რედაქტირება, წაშლა და რიგითობა', 'Add, edit, delete and reorder', { optIn: true, trackDenied: true, requires: ['categories.attributes.view'] }),
    op('attributes.activate', 'მახასიათებლის ჩართვა და გამორთვა', 'Activate and deactivate attributes', 'გამორთული მახასიათებელი საიტზე არ ჩანს; მნიშვნელობები პროდუქტებში რჩება', 'An inactive attribute is not shown in the store; product values are kept', { optIn: true, trackDenied: true, requires: ['categories.attributes.view'] }),
    op('filters.manage', 'ფილტრების მართვა', 'Manage filters', 'რომელი მახასიათებელი ჩანს ფილტრში, რა რიგით და იძებნება თუ არა', 'Which attributes are filters, their order and whether they are searchable', { optIn: true, trackDenied: true, requires: ['categories.attributes.view'] }),
    op('cards.manage', 'პროდუქტის ბარათის მართვა', 'Manage product cards', 'რომელი მახასიათებელი ჩანს ბარათზე, რა რიგით და რამდენი', 'Which attributes appear on product cards, their order and number', { optIn: true, trackDenied: true, requires: ['categories.attributes.view'] }),
  ] },
  { key: 'brands', ka: 'ბრენდები', en: 'Brands', operations: crud({ delete: ['მხოლოდ პროდუქტების გარეშე', 'Only without products'] }) },
  {
    key: 'orders', ka: 'შეკვეთები', en: 'Orders',
    operations: [
      op('view', 'ნახვა', 'View', 'სია, ფილტრები და შემოსავლის ჯამი', 'List, filters and revenue totals'),
      op('details.view', 'დეტალების ნახვა', 'View details', 'კლიენტის მონაცემები, მისამართი, გადახდა და ისტორია', 'Customer data, address, payment and history'),
      op('status.processing', 'სტატუსი: მუშავდება', 'Status: processing', 'მოლოდინში → მუშავდება', 'Pending → processing', { requires: ['orders.details.view'] }),
      op('status.shipped', 'სტატუსი: გაგზავნილია', 'Status: shipped', 'მუშავდება → გაგზავნილია', 'Processing → shipped', { requires: ['orders.details.view'] }),
      op('status.completed', 'სტატუსი: დასრულებულია', 'Status: completed', 'გაგზავნილია → დასრულებულია', 'Shipped → completed', { requires: ['orders.details.view'] }),
      op('cancel', 'გაუქმება', 'Cancel', 'შეუქცევადია; მარაგი თავისუფლდება, გაგზავნილის კი მხოლოდ დაბრუნების დადასტურებით', 'Irreversible; stock is released, and for shipped goods only after the return is confirmed', { requires: ['orders.details.view'] }),
      op('export', 'ექსპორტი (CSV)', 'Export (CSV)', 'ყველა გაფილტრული შეკვეთა კლიენტის მონაცემებით', 'All filtered orders with customer data', { level: 'sensitive' }),
    ],
  },
  {
    key: 'customers', ka: 'კლიენტები', en: 'Customers',
    operations: [
      op('view', 'ნახვა', 'View', 'კლიენტების სია საკონტაქტო მონაცემებით', 'Customer list with contact data'),
      op('details.view', 'დეტალების ნახვა', 'View details', 'მისამართები; შეკვეთები - მხოლოდ შეკვეთების ნახვის უფლებით', 'Addresses; orders only with the order view permission'),
      op('activate', 'გააქტიურება', 'Activate', 'ანგარიშის ჩართვა', 'Enable the account', { trackDenied: true, requires: ['customers.details.view'] }),
      op('deactivate', 'გათიშვა', 'Deactivate', 'კლიენტი ვეღარ შევა მაღაზიაში', 'The customer can no longer sign in', { trackDenied: true, requires: ['customers.details.view'] }),
      op('export', 'ექსპორტი (CSV)', 'Export (CSV)', 'ყველა გაფილტრული კლიენტი', 'All filtered customers', { level: 'sensitive' }),
    ],
  },
  {
    key: 'reviews', ka: 'შეფასებები', en: 'Reviews',
    operations: [
      op('view', 'ნახვა', 'View', 'ყველა შეფასება, გამოუქვეყნებლებიც', 'All reviews, including unpublished ones'),
      op('approve', 'გამოქვეყნება', 'Approve', 'საიტზე გამოჩენა', 'Publish in the store'),
      op('reject', 'უარყოფა', 'Reject', 'საიტიდან მოხსნა', 'Remove from the store'),
      op('delete', 'წაშლა', 'Delete', 'სამუდამოდ წაშლა', 'Permanent deletion'),
    ],
  },
  { key: 'banners', ka: 'ბანერები', en: 'Banners', operations: crud() },
  { key: 'campaigns', ka: 'კამპანიები', en: 'Campaigns', operations: crud(), picksProducts: true },
  { key: 'promo-codes', ka: 'პრომოკოდები', en: 'Promo codes', operations: crud() },
  { key: 'bundles', ka: 'კომპლექტები', en: 'Bundles', operations: crud(), picksProducts: true },
  {
    key: 'settings', ka: 'მაღაზიის პარამეტრები', en: 'Store settings',
    operations: [
      op('view', 'ნახვა', 'View', 'კონტაქტი, მიწოდება, გვერდები და კითხვები', 'Contacts, delivery, pages and FAQ'),
      op('update', 'შეცვლა', 'Edit', 'მიწოდების ფასების ჩათვლით', 'Including delivery prices', { trackDenied: true }),
    ],
  },
  {
    key: 'staff', ka: 'თანამშრომლები', en: 'Staff',
    operations: [
      op('view', 'ნახვა', 'View', 'თანამშრომლების სია, როლი და სტატუსი', 'Staff list, role and status'),
      op('details.view', 'დეტალების ნახვა', 'View details', 'სესიები და სანდო მოწყობილობები; მოქმედებები - აუდიტის უფლებით', 'Sessions and trusted devices; activity needs the audit permission', { level: 'sensitive' }),
      op('create', 'დამატება', 'Create', 'ახალი ანგარიში როლითაა, ამიტომ მხოლოდ ადმინისტრატორს შეუძლია', 'A new account comes with a role, so only an Administrator can create it', { level: 'admin', requires: ['staff.role.assign'] }),
      op('update', 'რედაქტირება', 'Edit', 'სახელი და ელ. ფოსტა', 'Name and email', { level: 'security', requires: ['staff.details.view'] }),
      op('activate', 'გააქტიურება', 'Activate', 'ანგარიშის ჩართვა', 'Enable the account', { level: 'security', requires: ['staff.details.view'] }),
      op('deactivate', 'გათიშვა', 'Deactivate', 'წვდომა მაშინვე წყდება', 'Access ends immediately', { level: 'security', requires: ['staff.details.view'] }),
      op('delete', 'წაშლა', 'Delete', 'ანგარიშის წაშლა', 'Delete the account', { level: 'security', requires: ['staff.details.view'] }),
      op('password.reset', 'პაროლის განულება', 'Reset password', 'დროებითი პაროლი ან პაროლის შეცვლის მოთხოვნა', 'Temporary password or a forced password change', { level: 'security', requires: ['staff.details.view'] }),
      op('mfa.reset', '2FA-ს განულება', 'Reset 2FA', 'საჭიროა საკუთარი პაროლი და კოდი', 'Requires your own password and code', { level: 'security', requires: ['staff.details.view'] }),
      op('sessions.revoke', 'სესიების დასრულება', 'End sessions', 'თანამშრომელი ყველგან გამოვა სისტემიდან', 'Signs the employee out everywhere', { level: 'security', requires: ['staff.details.view'] }),
      op('role.assign', 'როლის მინიჭება', 'Assign role', 'მხოლოდ ადმინისტრატორი', 'Administrator only', { level: 'admin', requires: ['staff.details.view', 'roles.view'] }),
    ],
  },
  {
    key: 'roles', ka: 'როლები და უფლებები', en: 'Roles & permissions',
    operations: [
      op('view', 'ნახვა', 'View', 'როლები და მათი უფლებები, შეცვლის გარეშე', 'Roles and their permissions, read-only'),
      op('create', 'დამატება', 'Create', 'დუბლირების ჩათვლით', 'Including duplication', { level: 'admin' }),
      op('update', 'რედაქტირება', 'Edit', 'დასახელება და აღწერა', 'Name and description', { level: 'admin' }),
      op('permissions.manage', 'უფლებების მართვა', 'Manage permissions', 'როლის უფლებების შეცვლა', "Change a role's permissions", { level: 'admin', requires: ['roles.update'] }),
      op('activate', 'გააქტიურება', 'Activate', 'როლის ჩართვა', 'Enable the role', { level: 'admin' }),
      op('deactivate', 'დეაქტივაცია', 'Deactivate', 'თანამშრომლები მაშინვე კარგავენ წვდომას', 'Employees lose access immediately', { level: 'admin' }),
      op('delete', 'წაშლა', 'Delete', 'მხოლოდ თანამშრომლების გარეშე', 'Only when no employee has it', { level: 'admin' }),
    ],
  },
  {
    key: 'audit', ka: 'აუდიტი', en: 'Audit log',
    operations: [
      op('view', 'ნახვა', 'View', 'ვინ, როდის და რა შეასრულა', 'Who did what and when', { level: 'sensitive' }),
      op('details.view', 'დეტალების ნახვა', 'View details', 'IP მისამართი, ძველი და ახალი მნიშვნელობები', 'IP address, previous and new values', { level: 'sensitive' }),
      op('export', 'ექსპორტი (CSV)', 'Export (CSV)', 'ყველა გაფილტრული ჩანაწერი დეტალებით', 'All filtered records with details', { level: 'sensitive', requires: ['audit.details.view'] }),
    ],
  },
];

/** key → { key, module, operation, ka, en, descriptionKa, descriptionEn, level, requires } */
const REGISTRY = new Map(
  MODULES.flatMap((m) =>
    m.operations.map(({ requires, ...o }) => {
      const view = `${m.key}.view`;
      // კამპანიისა და კომპლექტის ფორმა პროდუქტებს პანელის სიიდან ირჩევს
      const base = requires || [...(o.operation === 'view' ? [] : [view]), ...(m.picksProducts && ['create', 'update'].includes(o.operation) ? ['products.view'] : [])];
      const key = `${m.key}.${o.operation}`;
      return [key, { key, module: m.key, ...o, requires: base }];
    })
  )
);
const ALL_PERMISSIONS = [...REGISTRY.keys()];
for (const p of REGISTRY.values()) for (const r of p.requires) if (!REGISTRY.has(r)) throw new Error(`${p.key}: უცნობი დამოკიდებულება ${r}`);

const isPermission = (key) => REGISTRY.has(key);
const isDelegable = (key) => REGISTRY.has(key) && REGISTRY.get(key).level !== 'admin';
/** მიენიჭება თუ მოიხსნება — პაროლით დასტურდება */
const isSensitive = (key) => REGISTRY.has(key) && REGISTRY.get(key).level !== 'normal';
const hasLevel = (keys, ...levels) => keys.some((k) => levels.includes(REGISTRY.get(k)?.level));

/** დამოკიდებულებების ჩათვლით (მაგ. orders.cancel → orders.details.view → orders.view) */
const withDependencies = (keys) => {
  const result = new Set();
  const add = (key) => {
    if (result.has(key)) return;
    result.add(key);
    REGISTRY.get(key).requires.forEach(add);
  };
  keys.forEach(add);
  return ALL_PERMISSIONS.filter((k) => result.has(k));
};

const MANAGER_MODULES = ['dashboard', 'products', 'categories', 'brands', 'orders', 'reviews', 'banners', 'campaigns', 'promo-codes', 'bundles'];
/** საწყისი როლები. მენეჯერის უფლებები ზუსტად ემთხვევა იმას, რაც მას დინამიურ როლებამდე ჰქონდა */
const DEFAULT_ROLES = [
  { key: 'admin', name: 'ადმინისტრატორი', nameEn: 'Administrator', description: 'სრული წვდომა, ახალი უფლებების ჩათვლით', isSystem: true, isProtected: true, permissions: [] }, // უფლებები რეესტრიდან გამოითვლება
  {
    key: 'manager', name: 'მენეჯერი', nameEn: 'Manager', description: 'კატალოგი, შეკვეთები, შეფასებები და მარკეტინგი', isSystem: true, isProtected: false,
    permissions: ALL_PERMISSIONS.filter((k) => MANAGER_MODULES.includes(REGISTRY.get(k).module) && !REGISTRY.get(k).optIn && k !== 'products.delete').concat('settings.view'),
  },
];
/** სხვა როლს ეს იდენტიფიკატორი ვერ ექნება */
const RESERVED_ROLE_KEYS = ['admin', 'administrator', 'manager', 'super-admin', 'superadmin', 'root', 'system', 'owner', 'staff', 'customer'];

module.exports = { MODULES, REGISTRY, ALL_PERMISSIONS, DEFAULT_ROLES, RESERVED_ROLE_KEYS, isPermission, isDelegable, isSensitive, hasLevel, withDependencies };
