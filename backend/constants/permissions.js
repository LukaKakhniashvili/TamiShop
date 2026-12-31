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
      op('status.ready', 'სტატუსი: მზადაა', 'Status: ready', 'მუშავდება → მზადაა (გადასაცემად ან გასატანად)', 'Processing → ready (for handover or pickup)', { optIn: true, requires: ['orders.details.view'] }),
      op('shipping.manage', 'მიწოდების მონაცემები', 'Manage shipping details', 'კურიერი, თვალყურის ნომერი, ვადები და მიწოდების მდგომარეობა', 'Courier, tracking number, dates and delivery state', { optIn: true, requires: ['orders.details.view'] }),
      op('assign', 'პასუხისმგებლის დანიშვნა', 'Assign staff', 'შეკვეთაზე პასუხისმგებელი თანამშრომელი', 'The employee responsible for an order', { optIn: true, requires: ['orders.details.view'] }),
      op('notes.manage', 'შენიშვნების დამატება', 'Add notes', 'შიდა შენიშვნა ან კლიენტისთვის ხილული შეტყობინება', 'Internal notes or messages visible to the customer', { optIn: true, requires: ['orders.details.view'] }),
      op('bulk.update', 'ჯგუფური მოქმედებები', 'Bulk actions', 'რამდენიმე შეკვეთის დანიშვნა ან სტატუსი; თითო ქმედებას თავისი უფლებაც სჭირდება', 'Assign or change the status of several orders; each action also needs its own permission', { optIn: true, trackDenied: true, requires: ['orders.details.view'] }),
      op('cancel', 'გაუქმება', 'Cancel', 'შეუქცევადია; მარაგი თავისუფლდება, გაგზავნილის კი მხოლოდ დაბრუნების დადასტურებით', 'Irreversible; stock is released, and for shipped goods only after the return is confirmed', { requires: ['orders.details.view'] }),
      op('export', 'ექსპორტი (CSV)', 'Export (CSV)', 'ყველა გაფილტრული ან მონიშნული შეკვეთა კლიენტის მონაცემებით', 'All filtered orders with customer data', { level: 'sensitive' }),
    ],
  },
  {
    key: 'transactions', ka: 'ტრანზაქციები', en: 'Transactions',
    operations: [
      op('view', 'ნახვა', 'View', 'გადახდების სია და დეტალები; ბარათის სრული მონაცემები სისტემაში არ ინახება', 'Payment list and details; full card data is never stored', { requires: ['orders.view'] }),
      op('export', 'ექსპორტი (CSV, XLSX)', 'Export (CSV, XLSX)', 'ყველა გაფილტრული ტრანზაქცია', 'All filtered transactions', { level: 'sensitive' }),
      op('confirm', 'ხელით დადასტურება', 'Manual confirmation', 'მხოლოდ საბანკო გადარიცხვა; საჭიროა საფუძველი და პაროლი', 'Bank transfers only; needs a basis and a password', { level: 'sensitive' }),
      op('sync', 'ბანკის სტატუსის განახლება', 'Refresh bank status', 'სტატუსის ხელახლა მოთხოვნა ბანკიდან', 'Ask the bank for the current status'),
      op('exceptions.resolve', 'გამონაკლისების დახურვა', 'Resolve exceptions', 'დაგვიანებული, ორმაგი ან შეუსაბამო გადახდა', 'Late, duplicate or mismatched payments', { trackDenied: true }),
    ],
  },
  {
    key: 'refunds', ka: 'თანხის დაბრუნება', en: 'Refunds',
    operations: [
      op('view', 'ნახვა', 'View', 'თანხის დაბრუნების ჩანაწერები', 'Refund records', { requires: ['orders.view'] }),
      op('create', 'შექმნა', 'Create', 'სრული ან ნაწილობრივი დაბრუნება; ადასტურებს პაროლი', 'Full or partial refund; confirmed with a password', { level: 'sensitive', requires: ['refunds.view', 'orders.details.view'] }),
      op('confirm', 'შესრულების დადასტურება', 'Confirm completion', 'ხელით გადარიცხული თანხა, ბანკის ნომრის მითითებით; ადასტურებს პაროლი', 'A manual transfer with its bank reference; confirmed with a password', { level: 'sensitive' }),
      op('cancel', 'გაუქმება', 'Cancel', 'დაუსრულებელი დაბრუნების გაუქმება', 'Cancel an unfinished refund', { trackDenied: true }),
    ],
  },
  {
    key: 'returns', ka: 'დაბრუნება და გაცვლა', en: 'Returns & exchanges',
    operations: [
      op('view', 'ნახვა', 'View', 'მოთხოვნები, მიზეზები და კლიენტის სურათები', 'Requests, reasons and customer photos', { requires: ['orders.view'] }),
      op('review', 'განხილვა', 'Review', 'მოთხოვნის განხილვაში აღება და გაუქმება', 'Take a request into review or cancel it'),
      op('approve', 'დამტკიცება', 'Approve', 'მარაგს და თანხას არ ცვლის', 'Changes neither stock nor money'),
      op('reject', 'უარყოფა', 'Reject', 'მიზეზის მითითებით', 'With a reason'),
      op('receive', 'მიღება და შემოწმება', 'Receive and inspect', 'საქონლის მიღება და მდგომარეობის შეფასება', 'Receive the goods and assess their condition'),
      op('restock', 'მარაგში დაბრუნება', 'Restock', 'შემოწმებული ნივთის გასაყიდ მარაგში დაბრუნება', 'Put inspected items back into sellable stock', { trackDenied: true, requires: ['returns.receive'] }),
      op('complete', 'დასრულება', 'Complete', 'მოთხოვნის დახურვა', 'Close the request'),
      op('exchange', 'გაცვლის შეკვეთა', 'Create exchange', 'ჩანაცვლების შეკვეთა; ადასტურებს პაროლი', 'Replacement order; confirmed with a password', { trackDenied: true, requires: ['returns.view', 'orders.details.view'] }),
      op('notes.manage', 'შენიშვნები', 'Notes', 'შიდა ან კლიენტისთვის ხილული', 'Internal or visible to the customer'),
    ],
  },
  { key: 'return-reasons', ka: 'დაბრუნების მიზეზები', en: 'Return reasons', operations: crud({ update: ['სახელი და კომენტარის მოთხოვნა', 'Name and comment requirement'], delete: ['მხოლოდ გამოუყენებელი', 'Unused reasons only'] }) },
  { key: 'shipping-methods', ka: 'მიწოდების მეთოდები', en: 'Delivery methods', operations: crud({ update: ['ფასი, ვადა, ზონები და ტარიფები', 'Fee, estimate, areas and rates'], delete: ['მხოლოდ გამორთული', 'Inactive methods only'] }) },
  { key: 'shipping-locations', ka: 'მიწოდების ლოკაციები', en: 'Delivery locations', operations: crud({ update: ['რეგიონი, ქალაქი და მიწოდების ხელმისაწვდომობა', 'Region, city and delivery availability'], delete: ['მხოლოდ გამოუყენებელი', 'Unused locations only'] }) },
  { key: 'pickup-locations', ka: 'გატანის წერტილები', en: 'Pickup locations', operations: crud() },
  {
    key: 'payment-methods', ka: 'გადახდის მეთოდები', en: 'Payment methods',
    operations: [
      op('view', 'ნახვა', 'View', 'მეთოდები და მათი ტექნიკური მდგომარეობა; გასაღებები პანელში არ ჩანს', 'Methods and their technical state; keys are never shown'),
      op('update', 'რედაქტირება', 'Edit', 'სახელი, ინსტრუქცია, ლიმიტები და რიგი', 'Name, instructions, limits and order', { trackDenied: true }),
      op('activate', 'გააქტიურება', 'Activate', 'მხოლოდ გამართული მეთოდი', 'Configured methods only', { trackDenied: true }),
      op('deactivate', 'გამორთვა', 'Deactivate', 'მეთოდი გადახდისას აღარ ჩანს', 'The method disappears from checkout', { trackDenied: true }),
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
    key: 'pages', ka: 'გვერდები', en: 'Pages',
    operations: [
      op('view', 'ნახვა', 'View', 'გვერდები, მონახაზი და ვერსიების ისტორია', 'Pages, drafts and version history'),
      op('create', 'დამატება', 'Create', 'ახალი გვერდი მონახაზად', 'A new page as a draft'),
      op('update', 'რედაქტირება', 'Edit', 'მონახაზი და ძველი ვერსიის აღდგენა; საიტი უცვლელია', 'The draft and restoring an old version; the site does not change'),
      op('publish', 'გამოქვეყნება', 'Publish', 'გამოქვეყნება, მოხსნა და შეკვეთის თანხმობის ნიშანი', 'Publish, unpublish and the checkout acknowledgement mark', { trackDenied: true }),
      op('archive', 'დაარქივება', 'Archive', 'საიტიდან მოხსნა ისტორიის შენახვით', 'Take off the site and keep the history', { trackDenied: true }),
    ],
  },
  { key: 'faq', ka: 'ხშირი კითხვები', en: 'FAQ', operations: crud() },
  {
    key: 'homepage', ka: 'მთავარი გვერდი', en: 'Homepage',
    operations: [
      op('view', 'ნახვა', 'View', 'სექციები, მონახაზი და წინასწარი ნახვა', 'Sections, draft and preview'),
      op('update', 'რედაქტირება', 'Edit', 'მონახაზი; საიტი უცვლელია', 'The draft; the site does not change', { requires: ['homepage.view', 'products.view', 'categories.view', 'brands.view'] }),
      op('publish', 'გამოქვეყნება', 'Publish', 'მონახაზის საიტზე გამოტანა', 'Make the draft live', { trackDenied: true }),
    ],
  },
  {
    key: 'media', ka: 'მედია', en: 'Media library',
    operations: [
      op('view', 'ნახვა', 'View', 'საჯარო სურათები და მათი გამოყენება', 'Public images and where they are used'),
      op('upload', 'ატვირთვა', 'Upload', 'JPG, PNG, WebP, GIF, AVIF', 'JPG, PNG, WebP, GIF, AVIF'),
      op('update', 'რედაქტირება', 'Edit', 'აღწერა, სახელი და საქაღალდე', 'Alternative text, name and folder'),
      op('archive', 'დაარქივება', 'Archive', 'არჩევისას აღარ ჩანს; არსებული ბმულები მუშაობს', 'Hidden from the picker; existing links keep working'),
      op('delete', 'წაშლა', 'Delete', 'მხოლოდ გამოუყენებელი სურათი, სამუდამოდ', 'Unused images only, permanently', { trackDenied: true }),
    ],
  },
  {
    key: 'notifications', ka: 'შეტყობინებები', en: 'Notifications',
    operations: [
      op('view', 'შაბლონების ნახვა', 'View templates', 'ტექსტები, არხები და ცვლადები', 'Texts, channels and placeholders'),
      op('templates.update', 'შაბლონების რედაქტირება', 'Edit templates', 'ტექსტი და არხის ჩართვა; უსაფრთხოების წერილები დაცულია', 'Text and channel state; security emails are protected', { trackDenied: true, requires: ['notifications.view'] }),
      op('history.view', 'გაგზავნის ისტორია', 'Delivery history', 'დაფარული მიმღები, მდგომარეობა და შეცდომა', 'Masked recipient, state and error'),
      op('history.retry', 'ხელახლა გაგზავნა', 'Retry sending', 'მხოლოდ წარუმატებელი შეტყობინება', 'Failed notifications only', { trackDenied: true, requires: ['notifications.history.view'] }),
    ],
  },
  {
    key: 'settings', ka: 'მაღაზიის პარამეტრები', en: 'Store settings',
    operations: [
      op('view', 'ნახვა', 'View', 'მაღაზიის ყველა პარამეტრი, შეცვლის გარეშე', 'All store settings, read-only'),
      op('update', 'შეცვლა', 'Edit', 'კონტაქტი, სოციალური ქსელები და ზედა ზოლის ტექსტი', 'Contacts, social networks and the top bar text', { trackDenied: true }),
      op('general.update', 'ზოგადი პარამეტრები', 'General settings', 'სახელი, ლოგო, favicon, მხარდაჭერა და ნაგულისხმევი ენა', 'Name, logo, favicon, support contact and default language', { optIn: true, trackDenied: true }),
      op('commerce.update', 'გაყიდვების წესები', 'Commerce rules', 'მინიმალური თანხა, რაოდენობა, ვადები და გაუქმება', 'Minimum order, quantity, expiry periods and cancellation', { optIn: true, trackDenied: true }),
      op('returns.update', 'დაბრუნების წესები', 'Return rules', 'ვადა, გამონაკლისები და გაცვლა', 'Period, exclusions and exchanges', { optIn: true, trackDenied: true }),
      op('features.manage', 'მოდულების ჩართვა', 'Manage features', 'სურვილების სია, შეფასებები, აქციები და სხვა', 'Wishlist, reviews, promotions and others', { optIn: true, trackDenied: true }),
      op('communications.manage', 'შეტყობინებების გაგზავნა', 'Message delivery', 'განმეორების ლიმიტები, სიჩქარე და შენახვის ვადა', 'Retry limits, rate and retention period', { optIn: true, trackDenied: true }),
      op('marketing.manage', 'CRM და მარკეტინგი', 'CRM and marketing', 'არხები, ავტომატიზაცია, სიხშირე და გარე გაგზავნის ჩართვა', 'Channels, automations, frequency and external delivery', { optIn: true, trackDenied: true }),
      op('maintenance.manage', 'ტექნიკური რეჟიმი', 'Maintenance mode', 'მაღაზიის დროებით დახურვა; პანელი მუშაობს', 'Close the store temporarily; the panel keeps working', { optIn: true, trackDenied: true }),
    ],
  },
  {
    key: 'analytics', ka: 'ანალიტიკა', en: 'Analytics',
    operations: [
      op('view', 'მიმოხილვა', 'Overview', 'გაყიდვების, კლიენტებისა და მარაგის ძირითადი მაჩვენებლები', 'Key sales, customer and stock indicators', { optIn: true, trackDenied: true }),
      op('sales.view', 'გაყიდვები და შეკვეთები', 'Sales and orders', 'შემოსავალი, ფასდაკლება და შეკვეთების დინამიკა', 'Revenue, discounts and order trends', { optIn: true, trackDenied: true }),
      op('products.view', 'პროდუქტები, კატეგორიები, ბრენდები', 'Products, categories, brands', 'გაყიდვები პროდუქტების მიხედვით', 'Sales by product', { optIn: true, trackDenied: true }),
      op('customers.view', 'კლიენტები', 'Customers', 'სახელი და ელ. ფოსტა მხოლოდ კლიენტების ნახვის უფლებით', 'Names and emails appear only with the customers permission', { optIn: true, trackDenied: true }),
      op('payments.view', 'გადახდები', 'Payments', 'მეთოდები, წარმატება და დაბრუნება', 'Methods, success rate and refunds', { optIn: true, trackDenied: true }),
      op('delivery.view', 'მიწოდება', 'Delivery', 'მეთოდები, რეგიონები და ვადები', 'Methods, regions and times', { optIn: true }),
      op('returns.view', 'დაბრუნებები', 'Returns', 'მიზეზები, პროდუქტები და თანხები', 'Reasons, products and amounts', { optIn: true }),
      op('export', 'ექსპორტი', 'Export', 'CSV და XLSX. საჭიროა შესაბამისი განყოფილების უფლებაც', 'CSV and XLSX. The permission of the section is needed too', { level: 'sensitive', optIn: true }),
    ],
  },
  {
    key: 'crm', ka: 'CRM', en: 'CRM',
    operations: [
      op('view', 'ნახვა', 'View', 'ჭდეებისა და სეგმენტების სია', 'Tags and segments', { optIn: true }),
      op('customers.details.view', 'კლიენტის სრული პროფილი', 'Full customer profile', 'შესყიდვების შეჯამება, თანხმობა და სეგმენტები. შეკვეთას, დაბრუნებასა და თანხას თავისი უფლებაც სჭირდება', 'Purchase summary, consent and segments. Orders, returns and refunds need their own permission too', { level: 'sensitive', optIn: true, requires: ['crm.view', 'customers.details.view'] }),
      op('tags.manage', 'ჭდეების მართვა', 'Manage tags', 'შექმნა, რედაქტირება, გამორთვა და წაშლა', 'Create, edit, disable and delete', { optIn: true, trackDenied: true }),
      op('tags.assign', 'ჭდის მინიჭება', 'Assign tags', 'ერთ ან რამდენიმე კლიენტზე', 'To one or several customers', { optIn: true, trackDenied: true, requires: ['crm.view', 'customers.view'] }),
      op('segments.manage', 'სეგმენტების მართვა', 'Manage segments', 'წესები, ხელით შერჩეული სია და გადახედვა', 'Rules, manual lists and preview', { optIn: true, trackDenied: true, requires: ['crm.view', 'customers.view'] }),
      op('notes.view', 'შენიშვნების ნახვა', 'View notes', 'შიდა შენიშვნები კლიენტზე', 'Internal customer notes', { optIn: true, trackDenied: true, requires: ['crm.view', 'customers.details.view'] }),
      op('notes.create', 'შენიშვნის დამატება', 'Add notes', 'კლიენტი შენიშვნას ვერ ხედავს', 'Customers never see notes', { optIn: true, trackDenied: true, requires: ['crm.notes.view'] }),
      op('notes.update', 'შენიშვნის რედაქტირება', 'Edit notes', 'მხოლოდ საკუთარი', 'Own notes only', { optIn: true, trackDenied: true, requires: ['crm.notes.view'] }),
      op('notes.delete', 'შენიშვნის წაშლა', 'Delete notes', 'ნებისმიერი ავტორის; ჩანაწერი არქივში რჩება', 'Of any author; the record stays in the archive', { optIn: true, trackDenied: true, requires: ['crm.notes.view'] }),
    ],
  },
  {
    key: 'marketing', ka: 'მარკეტინგი', en: 'Marketing',
    operations: [
      op('view', 'ნახვა', 'View', 'კამპანიები, შეთავაზებები, შაბლონები და მიტოვებული კალათები', 'Campaigns, offers, templates and abandoned carts', { optIn: true }),
      op('campaigns.create', 'კამპანიის შექმნა', 'Create campaigns', 'მონახაზი; არაფერი იგზავნება', 'A draft; nothing is sent', { optIn: true, trackDenied: true }),
      op('campaigns.update', 'კამპანიის რედაქტირება', 'Edit campaigns', 'მხოლოდ მონახაზი, და არქივი', 'Drafts only, and the archive', { optIn: true, trackDenied: true }),
      op('campaigns.schedule', 'კამპანიის დაგეგმვა', 'Schedule campaigns', 'გაგზავნა მითითებულ დროს', 'Sending at a set time', { level: 'sensitive', optIn: true }),
      op('campaigns.send', 'კამპანიის გაგზავნა', 'Send campaigns', 'მაშინვე, თანხმობის მქონე კლიენტებთან', 'Immediately, to customers who agreed', { level: 'sensitive', optIn: true }),
      op('campaigns.cancel', 'შეჩერება და გაუქმება', 'Pause and cancel', 'პაუზა, გაგრძელება და გაუქმება', 'Pause, resume and cancel', { optIn: true, trackDenied: true }),
      op('campaigns.delete', 'კამპანიის წაშლა', 'Delete campaigns', 'მხოლოდ მონახაზი', 'Drafts only', { optIn: true, trackDenied: true }),
      op('offers.manage', 'პერსონალური შეთავაზებები', 'Personalised offers', 'კლიენტისთვის ან სეგმენტისთვის', 'For a customer or a segment', { optIn: true, trackDenied: true, requires: ['marketing.view', 'products.view'] }),
      op('templates.manage', 'შაბლონების მართვა', 'Manage templates', 'კამპანიის ტექსტის ნიმუშები', 'Text templates for campaigns', { optIn: true, trackDenied: true }),
      op('reports.view', 'შედეგების ნახვა', 'View results', 'კამპანიების შედეგი და გამოყენება', 'Campaign results and redemption', { optIn: true }),
      op('reports.export', 'შედეგების ექსპორტი', 'Export results', 'CSV და XLSX', 'CSV and XLSX', { level: 'sensitive', optIn: true, requires: ['marketing.reports.view'] }),
    ],
  },
  {
    key: 'system', ka: 'სისტემა', en: 'System',
    operations: [op('view', 'მდგომარეობის ნახვა', 'View health', 'ბაზა, ფონური სამუშაოები, რიგი, გადახდის ინტეგრაცია და ვერსია', 'Database, background jobs, queue, payment integration and version', { level: 'sensitive', optIn: true })],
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
