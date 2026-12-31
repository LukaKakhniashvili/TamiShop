// Sample data for start.cjs. Everything goes through the application's own services, so SKUs, stock history and order states are real.
const fs = require('fs');
const path = require('path');

module.exports = async ({ req, PASSWORD }) => {
  const M = (n) => req('./models/' + n);
  const { inTransaction } = req('./utils/transaction');
  const { applyProductInput, storeProduct } = req('./services/productInput');
  const quiet = { log: () => {} };

  // ---- roles for permission checks
  const { withDependencies } = req('./constants/permissions');
  const role = async (key, name, nameEn, permissions) =>
    M('Role').create({ key, name, nameEn, nameKey: M('Role').nameKeyOf(name), permissions: withDependencies(permissions), isActive: true });
  const extra = [
    [
      'stock@arigato.test',
      await role('test-stock', 'საწყობი (ტესტი)', 'Warehouse (test)', [
        'inventory.view',
        'inventory.adjust',
        'inventory.threshold.manage',
        'inventory.history.view',
        'inventory.export',
      ]),
      'საწყობი',
    ],
    ['viewer@arigato.test', await role('test-viewer', 'მარაგის ნახვა (ტესტი)', 'Inventory viewer (test)', ['inventory.view']), 'დამთვალიერებელი'],
    [
      'content@arigato.test',
      await role('test-content', 'კონტენტი (ტესტი)', 'Content (test)', [
        'products.view',
        'products.update',
        'products.import',
        'products.export',
        'categories.view',
        'categories.update',
        'categories.navigation.manage',
      ]),
      'კონტენტი',
    ],
    [
      'filters@arigato.test',
      await role('test-filters', 'ფილტრები (ტესტი)', 'Filters (test)', [
        'categories.view',
        'categories.attributes.view',
        'categories.filters.manage',
        'products.view',
        'products.attributes.manage',
      ]),
      'ფილტრები',
    ],
  ];
  for (const [email, r, firstName] of extra) await M('StaffUser').create({ email, role: r.key, roleId: r._id, firstName, lastName: 'ტესტი', password: PASSWORD });

  // ---- categories: an older shape first, then the category seed that a real database went through
  const Category = M('Category');
  const id = () => new (req('mongoose').Types.ObjectId)();
  const [PHONES, APPLE] = [id(), id()];
  const roots = Object.fromEntries(req('./utils/categorySeedData').map(([slug]) => [slug, id()]));
  await Category.create(
    req('./utils/categorySeedData').map(([slug, name], order) => ({ _id: roots[slug], slug, name, order })),
    { ordered: true },
  );
  await Category.create(
    [
      { _id: PHONES, slug: 'სმარტფონები', name: 'სმარტფონები', parentId: roots.electronics },
      { _id: APPLE, slug: 'apple', name: 'Apple', parentId: PHONES },
    ],
    { ordered: true },
  );
  const seedOptions = { ...quiet, resolve: { smartphones: 'move' }, rootNames: true, rootHomepage: true };
  await req('./utils/seedCategories').apply(seedOptions);
  // default attribute configuration, then the remaining data types on smartphones and an override in its subcategory
  await req('./utils/seedAttributes').apply(quiet);
  const more = [
    {
      key: 'ეკრანი',
      label: 'ეკრანი',
      labelEn: 'Screen size',
      type: 'range',
      unit: 'დიუმი',
      unitEn: 'inches',
      min: 1,
      max: 20,
      filterable: true,
      showInDetails: true,
      showOnCard: false,
      order: 3,
      filterOrder: 3,
      cardOrder: 3,
    },
    { key: 'ბატარეა', label: 'ბატარეა', labelEn: 'Battery', type: 'number', unit: 'mAh', filterable: true, showInDetails: true, order: 4, filterOrder: 4, cardOrder: 4 },
    { key: 'nfc', label: 'NFC', labelEn: 'NFC', type: 'boolean', filterable: true, showInDetails: true, order: 5, filterOrder: 5, cardOrder: 5 },
    { key: 'დამცავი', label: 'დამცავი მინა', labelEn: 'Protective glass', type: 'text', filterable: false, showInDetails: true, order: 6, filterOrder: 6, cardOrder: 6 },
  ];
  await Category.updateOne({ _id: PHONES }, { $push: { filterConfiguration: { $each: more } } });
  await Category.updateOne({ _id: APPLE }, { $push: { filterConfiguration: { key: 'nfc', override: true, filterable: false } } });
  const cats = new Map((await Category.find().lean()).map((c) => [c.slug, c._id]));

  // ---- products
  const brands = Object.fromEntries(
    (
      await M('Brand').create(
        [
          { name: 'Demo Mobile', slug: 'demo-mobile', order: 0 },
          { name: 'ქართული სახლი', nameEn: 'Georgian Home', slug: 'georgian-home', order: 1 },
        ],
        { ordered: true },
      )
    ).map((b) => [b.slug, b._id]),
  );
  const COLOR = { key: 'ფერი', keyEn: 'Color' };
  const SIZE = { key: 'ზომა', keyEn: 'Size' };
  const STORAGE = { key: 'შიდა მეხსიერება', keyEn: 'Storage' };
  const black = { ...COLOR, value: 'შავი', valueEn: 'Black' };
  const white = { ...COLOR, value: 'თეთრი', valueEn: 'White' };
  const blue = { ...COLOR, value: 'ლურჯი', valueEn: 'Blue' };
  const v = (options, price, stockQuantity, rest = {}) => ({ options, price, stockQuantity, ...rest });
  const size = (value) => ({ ...SIZE, value });
  const gb = (value) => ({ ...STORAGE, value });
  const attrs = (o) => Object.entries(o).flatMap(([key, list]) => [list].flat().map((x) => ({ key, value: String(x) })));
  const phoneAttrs = (ram, storage, color, screen, battery, nfc) =>
    attrs({
      'ოპერატიული-მეხსიერება': ram,
      ...(storage ? { 'შიდა-მეხსიერება': storage, ფერი: color } : {}),
      ეკრანი: screen,
      ბატარეა: battery,
      nfc,
      დამცავი: 'Gorilla Glass',
    });
  const LIST = {
    phone: {
      slug: 'demo-phone',
      name: 'სმარტფონი Demo X1',
      nameEn: 'Demo X1 Smartphone',
      category: 'სმარტფონები',
      brand: brands['demo-mobile'],
      isFeatured: true,
      variants: [v([black, gb('128 GB')], 1499, 12), v([black, gb('256 GB')], 1699, 6), v([white, gb('128 GB')], 1499, 3), v([blue, gb('256 GB')], 1749, 0)],
      shortDescription: 'სატესტო სმარტფონი ოთხი ვარიანტით',
      shortDescriptionEn: 'Sample smartphone with four variants',
      description: '<p>სატესტო აღწერა ქართულად.</p>',
      descriptionEn: '<p>Sample description in English.</p>',
      features: [{ text: 'სწრაფი დატენვა', textEn: 'Fast charging' }],
      attributes: phoneAttrs('8 GB', null, null, 6.5, 5000, true),
      warranty: '2 წელი',
      warrantyEn: '2 years',
    },
    phoneApple: {
      slug: 'demo-phone-level4',
      name: 'სატესტო ტელეფონი (Apple კატეგორია)',
      nameEn: 'Sample phone (Apple category)',
      category: 'apple',
      price: 1999,
      stockQuantity: 8,
      attributes: phoneAttrs('8 GB', '256 GB', 'შავი', 6.1, 3300, true),
    },
    feature: {
      slug: 'demo-feature-phone',
      name: 'ღილაკიანი ტელეფონი (თარგმანის გარეშე)',
      category: 'feature-phones',
      price: 79,
      stockQuantity: 25,
      shortDescription: 'ინგლისურ რეჟიმში ქართული ტექსტი ჩანს',
    },
    headphones: {
      slug: 'demo-headphones',
      name: 'უსადენო ყურსასმენი',
      nameEn: 'Wireless headphones',
      category: 'wireless-headphones',
      price: 199,
      oldPrice: 249,
      onSale: true,
      stockQuantity: 20,
      sku: 'DEMO-HP-01',
      isFeatured: true,
      attributes: attrs({ ტიპი: 'ყურზე ჩამოსაცმელი', ფერი: 'შავი' }),
    },
    powerbank: {
      slug: 'demo-power-bank',
      name: 'პორტატიული დამტენი (დაბალი მარაგი)',
      nameEn: 'Power bank (low stock)',
      category: 'power-banks',
      price: 89,
      stockQuantity: 3,
    },
    watch: { slug: 'demo-smartwatch', name: 'სმარტ საათი (ამოწურულია)', nameEn: 'Smartwatch (out of stock)', category: 'smartwatches', price: 349, stockQuantity: 0 },
    shirt: {
      slug: 'demo-t-shirt',
      name: 'ბამბის მაისური',
      nameEn: 'Cotton T-shirt',
      category: 'mens-t-shirts',
      isFeatured: true,
      variants: [v([black, size('S')], 39, 15), v([black, size('M')], 39, 10), v([white, size('M')], 39, 4), v([white, size('L')], 45, 9)],
    },
    trousers: { slug: 'demo-trousers', name: 'ქალის შარვალი', nameEn: "Women's trousers", category: 'womens-trousers', price: 99, stockQuantity: 14 },
    laptop: {
      slug: 'demo-laptop',
      name: 'საოფისე ლეპტოპი',
      nameEn: 'Office laptop',
      category: 'office-laptops',
      price: 2199,
      stockQuantity: 7,
      isFeatured: true,
      attributes: attrs({ პროცესორი: 'Intel Core i7', 'ოპერატიული-მეხსიერება': '16 GB', 'შიდა-მეხსიერება': '512 GB' }),
    },
    sneakers: {
      slug: 'demo-sneakers',
      name: 'სპორტული ფეხსაცმელი',
      nameEn: 'Sneakers',
      category: 'mens-sneakers',
      variants: [v([size('41')], 159, 5), v([size('42')], 159, 8), v([size('43')], 159, 6)],
    },
    coffee: {
      slug: 'demo-coffee',
      name: 'ყავის აპარატი (რაოდენობა არ აღირიცხება)',
      nameEn: 'Coffee machine (stock not tracked)',
      category: 'coffee-machines',
      brand: brands['georgian-home'],
      price: 599,
      stockQuantity: null,
      inStock: true,
    },
    lamp: { slug: 'demo-lamp', name: 'მაგიდის სანათი', nameEn: 'Table lamp', category: 'lighting', brand: brands['georgian-home'], price: 69, stockQuantity: 18 },
    perfume: {
      slug: 'demo-perfume',
      name: 'სატესტო სუნამო',
      nameEn: 'Sample perfume',
      category: 'fragrances',
      price: 189,
      stockQuantity: 9,
      attributes: attrs({ მოცულობა: 100, კონცენტრაცია: 'Eau de Parfum' }),
    },
    classicWatch: {
      slug: 'demo-watch',
      name: 'კლასიკური საათი',
      nameEn: 'Classic watch',
      category: 'watches',
      price: 420,
      stockQuantity: 5,
      attributes: attrs({ მექანიზმი: 'კვარცი', 'სამაჯურის-მასალა': 'უჟანგავი ფოლადი' }),
    },
    ...Object.fromEntries(
      Array.from({ length: 24 }, (_, i) => [
        `extra${i}`,
        {
          slug: `demo-phone-${i + 1}`,
          name: `სატესტო სმარტფონი ${i + 1}`,
          nameEn: `Sample smartphone ${i + 1}`,
          category: 'სმარტფონები',
          brand: i % 3 ? brands['demo-mobile'] : undefined,
          price: 400 + i * 50,
          stockQuantity: 5,
          attributes: phoneAttrs(
            ['4 GB', '8 GB', '12 GB'][i % 3],
            ['128 GB', '256 GB'][i % 2],
            [['შავი'], ['თეთრი'], ['შავი', 'ლურჯი']][i % 3],
            (5.5 + (i % 8) / 5).toFixed(1),
            3000 + (i % 4) * 500,
            i % 2 === 0,
          ),
        },
      ]),
    ),
    dumbbell: { slug: 'demo-dumbbell', name: 'ჰანტელი 5 კგ', nameEn: '5 kg dumbbell', category: 'dumbbells', price: 45, stockQuantity: 30 },
  };
  const P = {};
  for (const [key, { slug, category, ...body }] of Object.entries(LIST)) {
    if (!cats.has(category)) throw new Error(`unknown category ${category}`);
    P[key] = await inTransaction(async (session) => {
      const product = new (M('Product'))({ slug });
      const before = product.toObject();
      applyProductInput(product, { ...body, category: cats.get(category) });
      await storeProduct(product, before, { session, context: { source: 'product_form', reason: 'სატესტო საწყისი მარაგი' } });
      return product;
    });
  }

  // ---- orders, through the checkout and admin handlers
  const orders = req('./controllers/orderController');
  const run = (handler, request) =>
    new Promise((ok, no) => {
      const res = {
        locals: {},
        code: 200,
        status(c) {
          this.code = c;
          return this;
        },
        json(data) {
          return this.code >= 400 ? no(new Error(JSON.stringify(data))) : ok(data);
        },
      };
      Promise.resolve(handler({ headers: {}, query: {}, params: {}, body: {}, ...request }, res, no)).catch(no);
    });
  const user = await M('User').findOne({ email: 'customer@arigato.test' });
  const staff = await M('StaffUser').findOne({ email: 'admin@arigato.test' });
  const access = await req('./services/staffAccess').resolveAccess(staff);
  const line = (p, quantity, variant) => ({ productId: String(p._id), quantity, ...(variant === undefined ? {} : { variantId: String(p.variants[variant]._id) }) });
  const order = async (items, payment = { paymentMethod: 'cod' }) => {
    const { _id } = await run(orders.createOrder, {
      user,
      body: {
        items,
        termsAccepted: true,
        ...payment,
        customerInfo: { firstName: 'კლიენტი', lastName: 'ტესტი', email: user.email, address: { city: 'თბილისი', street: 'სატესტო ქუჩა 10' } },
      },
    });
    return _id;
  };
  const move = async (id, ...statuses) => {
    for (const s of statuses)
      await run(req('./controllers/orderAdminController').updateOrderStatus, {
        staff,
        access,
        params: { id: String(id) },
        body: typeof s === 'string' ? { status: s } : s,
      });
  };
  const card = { paymentMethod: 'card', bank: 'BOG' };
  const payments = req('./services/orderPayments');
  const Order = M('Order');

  await order([line(P.phone, 2, 0), line(P.headphones, 1)]);
  await move(await order([line(P.shirt, 2, 1)]), 'processing');
  await move(await order([line(P.lamp, 1)]), 'processing', 'shipped');
  await move(await order([line(P.dumbbell, 2)]), 'processing', 'shipped', 'completed');
  await move(await order([line(P.sneakers, 1, 1)]), 'cancelled');
  await move(await order([line(P.trousers, 2)]), 'processing', 'cancelled');
  await move(await order([line(P.feature, 1)]), 'processing', 'shipped', { status: 'cancelled', stockReturned: false });
  await order([line(P.laptop, 1)], card);
  const paid = await Order.findById(await order([line(P.headphones, 2)], card));
  const { sessionId } = await payments.startCardPayment(paid, 'BOG', { baseUrl: process.env.PUBLIC_API_URL, clientUrl: process.env.CLIENT_URL });
  req('./services/payments/sandbox').completeSandboxSession(sessionId, 'approve');
  await payments.syncCardPayment(paid);

  // ---- import files, matching the data above
  const dir = path.join(__dirname, '../samples');
  fs.mkdirSync(dir, { recursive: true });
  const csv = (rows) => {
    const head = [...new Set(rows.flatMap(Object.keys))];
    const cell = (x) => (/[",\n]/.test(String(x ?? '')) ? `"${String(x).replace(/"/g, '""')}"` : String(x ?? ''));
    return Buffer.from('\uFEFF' + [head, ...rows.map((r) => head.map((h) => r[h]))].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n');
  };
  const row = (type, fields) => ({ template_version: 1, row_type: type, ...fields });
  const files = {
    '1-create-new-products.csv': [
      'create',
      [
        row('product', {
          sku: 'IMP-MUG-01',
          name_ka: 'იმპორტირებული ფინჯანი',
          name_en: 'Imported mug',
          category: 'cups',
          price: 19.9,
          stock_quantity: 40,
          status: 'active',
        }),
        row('product', { sku: 'IMP-TEE', name_ka: 'იმპორტირებული მაისური', name_en: 'Imported T-shirt', category: 'mens-t-shirts', status: 'active' }),
        row('variant', { parent_sku: 'IMP-TEE', sku: 'IMP-TEE-M', options: 'ზომა | Size | M', price: 49, stock_quantity: 10, status: 'active' }),
        row('variant', { parent_sku: 'IMP-TEE', sku: 'IMP-TEE-L', options: 'ზომა | Size | L', price: 49, stock_quantity: 5, status: 'active' }),
      ],
    ],
    '2-update-price-stock-translation.csv': [
      'update',
      [
        row('product', { sku: P.feature.sku, name_en: 'Feature phone (translated by import)' }),
        row('product', { sku: P.powerbank.sku, stock_adjustment: 'increase', stock_quantity: 10 }),
        row('product', { sku: P.trousers.sku, price: 89 }),
      ],
    ],
    '3-with-errors.csv': [
      'upsert',
      [
        row('product', { sku: 'IMP-BAD-01', name_ka: 'არასწორი ფასი', category: 'cups', price: 'abc' }),
        row('product', { sku: 'IMP-BAD-02', name_ka: 'უცნობი კატეგორია', category: 'no-such-category', price: 10 }),
        row('product', { sku: 'IMP BAD 03!', name_ka: 'არასწორი კოდი', category: 'cups', price: 10 }),
      ],
    ],
  };
  const attributes = (x) => row('product', { sku: P.extra0.sku, attributes: x });
  files['4-attributes.csv'] = ['update', [attributes('ოპერატიული-მეხსიერება | 12 GB\nშიდა-მეხსიერება | 256 GB\nფერი | თეთრი\nეკრანი | 6.7\nბატარეა | 4500\nnfc | yes')]];
  files['5-attributes-with-errors.csv'] = ['update', [attributes('ოპერატიული-მეხსიერება | 7 GB\nუცნობი | 1\nბატარეა | დიდი')]];
  const { readFile } = req('./services/transfer/fileReader');
  const { analyze } = req('./services/transfer/planner');
  const sampleCheck = {};
  for (const [name, [mode, rows]] of Object.entries(files)) {
    const buffer = csv(rows);
    const file = path.join(dir, name);
    if (!fs.existsSync(file) || !fs.readFileSync(file).equals(buffer)) fs.writeFileSync(file, buffer);
    const { format, fileHash, ...records } = readFile(buffer, name);
    sampleCheck[name] = (await analyze(records, mode, () => true)).summary;
  }

  if ((await req('./utils/seedCategories').plan({ resolve: { smartphones: 'move' }, rootNames: true, rootHomepage: true })).creates.length)
    throw new Error('category seed incomplete');
  return { emails: extra.map((e) => e[0]), sampleCheck };
};
