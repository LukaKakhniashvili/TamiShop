const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const sharp = require('sharp');
const h = require('./helpers');
const { migrate } = require('../utils/migrate');
before(h.start);
after(h.stop);

test('მიგრაცია: dry-run არაფერს წერს, შესრულება სწორია და იდემპოტენტური', async () => {
  const phones = await h.makeCategory({ name: 'ტელეფონები', slug: 'phones' });
  const png = `data:image/png;base64,${(await sharp({ create: { width: 20, height: 20, channels: 3, background: '#000' } }).png().toBuffer()).toString('base64')}`;
  const products = mongoose.connection.collection('products');
  // ძველი სტრუქტურა — ახალი ველების გარეშე
  const old = (name, sku, stock, extra = {}) => ({
    name, slug: name.toLowerCase(), price: 10, category: phones._id, isActive: true, inStock: true, rating: 4.7, reviewCount: 120, images: [], image: 'https://x.test/a.jpg', createdAt: new Date(), updatedAt: new Date(0),
    specifications: [['ბრენდი', 'Tam`i Home'], ['ქვეკატეგორია', 'სმარტფონები'], ['ეკრანი', extra.screen || '6 ინჩი'], ['არტიკული (SKU)', sku], ['მარაგი', stock], ['რეიტინგი', '4.7 / 5']].map(([key, value]) => ({ key, value })),
    ...extra.fields,
  });
  await products.insertMany([
    old('A', 'S1', '7 ცალი', { fields: { image: png } }),
    old('B', 'S1', '3 ცალი', { screen: '7 ინჩი', fields: { inStock: false } }), // დუბლირებული SKU + ხელით ამოწურული
    old('C', 'S3', 'ამოწურულია'),
  ]);
  const quiet = { log: () => {} };
  const snapshot = async () => JSON.stringify(await products.find().sort({ slug: 1 }).toArray());
  const before = await snapshot();
  await migrate({ dryRun: true, ...quiet });
  assert.equal(await snapshot(), before);
  assert.equal(await h.Brand.countDocuments(), 0);

  const report = await migrate(quiet);
  assert.equal(report.products, 3);
  const [a, b, c] = await h.Product.find().sort('slug').select('+searchText').populate('brand category');
  assert.deepEqual([a.brand.name, a.category.name, a.sku, a.stockQuantity, a.inStock, a.rating, a.reviewCount], ['Arigato Home', 'სმარტფონები', 'S1', 7, true, 0, 0]);
  assert.match(a.image, /^\/api\/image\//);
  assert.equal(String(a.category.parentId), String(phones._id));
  assert.deepEqual(a.specifications.map((s) => s.key), ['ეკრანი']);
  assert.deepEqual([b.sku, b.stockQuantity, b.inStock], [undefined, 0, false]);
  assert.ok(b.specifications.some((s) => s.key === 'არტიკული (SKU)')); // კონფლიქტისას ინფორმაცია რჩება
  assert.deepEqual([c.stockQuantity, c.inStock], [0, false]);
  assert.match(a.searchText, /arigato home/);
  assert.equal((await h.get('product-facets?category=phones')).data.attributes[0].label, 'ეკრანი');
  assert.equal(a.updatedAt.getTime(), 0);
  const backup = await mongoose.connection.collection('migration_backups').findOne({ docId: a._id });
  assert.equal(backup.original.reviewCount, 120);

  const again = await snapshot();
  const second = await migrate(quiet);
  assert.equal(second.products, 0);
  assert.equal(await snapshot(), again);
});
