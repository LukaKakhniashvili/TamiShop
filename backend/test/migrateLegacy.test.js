const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const mongoose = require('mongoose');
const h = require('./helpers');
const { migrateLegacy, rollback } = require('../utils/migrateLegacy');
const { orderBody, line } = h;

const id = () => new mongoose.Types.ObjectId();
const quiet = { log: () => {} };
const at = new Date('2026-10-01');
const NAMES = ['products', 'brands', 'orders', 'reviews', 'wishlists', 'users'];
let admin, buyer, variantProduct, plain, order, variantId;
const col = (n) => mongoose.connection.collection(n);
const snapshot = async () => Object.fromEntries(await Promise.all(NAMES.map(async (n) => [n, JSON.stringify(await col(n).find().sort({ _id: 1 }).toArray())])));

before(async () => {
  await h.start();
  admin = await h.makeStaff();
  buyer = await h.makeBuyer();
  const category = (await h.makeCategory())._id;
  const [red, blue] = [id(), id()];
  variantId = id();
  const product = (slug, fields) => ({ _id: id(), name: slug, slug, price: 10, oldPrice: null, onSale: false, category, isActive: true, inStock: true, images: [], image: '', rating: 0, reviewCount: 0, createdAt: at, updatedAt: at, specifications: [], ...fields });
  variantProduct = product('v', {
    options: [{ _id: id(), name: 'ფერი', required: true, values: [{ _id: red, label: 'წითელი' }, { _id: blue, label: 'ლურჯი' }] }],
    variants: [{ _id: variantId, values: [red], price: 10, oldPrice: null, stock: 4, sku: 'R', isActive: true }, { _id: id(), values: [blue], price: 12, oldPrice: null, stock: 0, sku: 'B', isActive: true }],
  });
  plain = product('b', { specifications: [{ key: 'ბრენდი', value: 'Tam`i Home' }] });
  const broken = product('x', { options: [], variants: [{ _id: id(), values: [id()], price: 5, stock: 1, isActive: true }] });
  await col('products').insertMany([variantProduct, plain, broken]);
  const by = admin.user._id;
  order = {
    _id: id(), orderNumber: 'TM-1', user: buyer.user._id, status: 'completed', totalPrice: 20, createdAt: at, updatedAt: at, inventory: { reserved: true }, payment: { method: 'cod', status: 'paid' },
    customerInfo: { firstName: 'ა', lastName: 'ბ', phone: '599123456', address: { city: 'თბილისი', street: 'ქუჩა 1' } },
    items: [{ product: plain._id, name: 'b', price: 10, quantity: 1 }, { product: variantProduct._id, name: 'v', price: 10, quantity: 1, variant: { id: variantId, sku: 'R', options: [{ name: 'ფერი', value: 'წითელი' }] } }],
    statusHistory: [{ from: 'pending', to: 'processing', at, by }, { from: 'processing', to: 'completed', at, by }],
  };
  await col('orders').insertOne(order);
  await col('reviews').insertOne({ user: buyer.user._id, product: plain._id, rating: 5, comment: 'კარგია', verifiedPurchase: true, status: 'published', createdAt: at, updatedAt: at });
  await col('users').updateOne({ _id: buyer.user._id }, { $set: { wishlist: [{ product: plain._id, addedAt: at }, { product: id(), addedAt: at }] } });
});
after(h.stop);

test('dry-run არაფერს წერს; გაუგებარი ვარიანტი მოხსენდება და გამოტოვდება; apply-ს დადასტურება სჭირდება', async () => {
  const s = await snapshot();
  const { counts, newBrands, problems } = await migrateLegacy(quiet);
  assert.deepEqual([counts.variants, counts.brands, counts.history, counts.stock, counts.reviews, counts.wishlists, newBrands, problems.length], [1, 1, 1, 1, 1, 1, 1, 1]);
  assert.deepEqual(await snapshot(), s);
  const uri = `mongodb://${mongoose.connection.host}:${mongoose.connection.port}/tamishop_dev`;
  for (const args of [['--apply'], ['--apply', '--confirm-db=arigato_dev'], ['--aply']]) {
    assert.equal(spawnSync(process.execPath, ['utils/migrateLegacy.js', ...args], { cwd: path.join(__dirname, '..'), env: { ...process.env, MONGO_URI: uri } }).status, 1, args.join(' '));
  }
});

test('rollback ზუსტ საწყის მდგომარეობას აბრუნებს', async () => {
  const s = await snapshot();
  await migrateLegacy({ ...quiet, dryRun: false });
  assert.notDeepEqual(await snapshot(), s);
  assert.deepEqual((await rollback(quiet)).kept, []);
  assert.deepEqual(await snapshot(), s);
});

test('გადატანის შემდეგ: ვარიანტის ყიდვა, ძველი შეკვეთის მარაგი, ისტორია, შეფასება, სურვილები; განმეორება არაფერს ცვლის', async () => {
  await migrateLegacy({ ...quiet, dryRun: false });
  const stock = async () => {
    const [v] = (await col('products').findOne({ _id: variantProduct._id })).variants;
    return v.stockQuantity - v.reservedQuantity;
  };
  const old = await col('products').findOne({ _id: variantProduct._id });
  assert.deepEqual([old.variants[0].stock, old.variants[0].options, old.stockQuantity, old.inStock], [4, [{ key: 'ფერი', value: 'წითელი' }], 4, true]);
  const placed = await h.post('order-create', orderBody([line(variantProduct, 1, variantId)]), { token: buyer.token });
  assert.deepEqual([placed.status, placed.data.items[0].variantLabel, await stock()], [201, 'წითელი', 3]);

  // დასრულებული შეკვეთა აღარ უქმდება; გაგზავნილის გაუქმებისას ძველი ჩამოწერილი მარაგი ბრუნდება
  assert.equal((await h.put(`order-status-update/${order._id}`, { status: 'cancelled', stockReturned: true }, { token: admin.token })).data.code, 'INVALID_STATUS_TRANSITION');
  await h.Order.collection.updateOne({ _id: order._id }, { $set: { status: 'shipped' } });
  const { data } = await h.put(`order-status-update/${order._id}`, { status: 'cancelled', stockReturned: true }, { token: admin.token });
  assert.equal(await stock(), 4);
  assert.deepEqual(data.statusHistory.map((e) => [e.from, e.status, e.adminName]), [['pending', 'processing', 'გია'], ['processing', 'completed', 'გია'], ['shipped', 'cancelled', 'გია']]);
  assert.equal((await h.get(`product-details/${plain._id}`)).data.brand.name, 'Arigato Home');
  const review = (await h.get(`review-list/${plain._id}`)).data;
  assert.deepEqual([review.total, review.reviews[0].text, review.reviews[0].isVerifiedPurchase], [1, 'კარგია', true]);
  assert.deepEqual((await h.get('wishlist-list', { token: buyer.token })).data.ids, [String(plain._id)]);

  await h.del(`wishlist-remove/${plain._id}`, { token: buyer.token });
  const s = await snapshot();
  assert.equal((await migrateLegacy({ ...quiet, dryRun: false })).written, 0); // წაშლილი სურვილი არ ბრუნდება
  assert.deepEqual(await snapshot(), s);
});
