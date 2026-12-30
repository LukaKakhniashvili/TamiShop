const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const h = require('./helpers');
const { plan, apply, verify, settleReservations } = require('../utils/migrateCatalog');

const quiet = { log: () => {} };
const col = (name) => mongoose.connection.collection(name);
let admin;
let buyer;
let cat;
let ids;
const dump = async () => {
  const names = (await mongoose.connection.db.listCollections().toArray()).map((c) => c.name).sort();
  return JSON.stringify(await Promise.all(names.map(async (n) => [n, await col(n).find().sort({ _id: 1 }).toArray()])));
};
before(async () => {
  await h.start();
  admin = await h.makeStaff();
  buyer = await h.makeBuyer();
  cat = (await h.makeCategory())._id;
  // ძველი ფორმატის პროდუქტები: ახალი ველების გარეშე
  const base = { category: cat, price: 10, isActive: true, inStock: true, createdAt: new Date(), updatedAt: new Date('2025-01-01') };
  const [a, b, c, d] = Array.from({ length: 4 }, () => new mongoose.Types.ObjectId());
  const [v1, v2] = [new mongoose.Types.ObjectId(), new mongoose.Types.ObjectId()];
  ids = { a, b, c, d, v1, v2 };
  await col('products').insertMany([
    { ...base, _id: a, name: 'რაოდენობით', slug: 'a', sku: 'old-1', stockQuantity: 5 },
    { ...base, _id: b, name: 'უცნობი', slug: 'b', stockQuantity: null },
    { ...base, _id: c, name: 'ვარიანტიანი', slug: 'c', sku: 'ARG-000001', stockQuantity: 3, variants: [{ _id: v1, sku: 'V 1', options: [{ key: 'ფერი', value: 'შავი' }], price: 10, stockQuantity: 3, isActive: true }, { _id: v2, options: [{ key: 'ფერი', value: 'თეთრი' }], price: 10, stockQuantity: null, inStock: true, isActive: true }] },
    { ...base, _id: d, name: 'iPhone', slug: 'd', stockQuantity: null, inStock: false },
  ]);
});
after(h.stop);

test('dry run: სრული ანგარიში და არც ერთი ჩაწერა', async () => {
  const before = await dump();
  const r = await plan();
  assert.equal(await dump(), before);
  assert.deepEqual([r.sku.valid, r.sku.missingProducts.length, r.sku.missingVariants.length, r.sku.invalid.length, r.sku.normalize.length], [2, 2, 1, 1, 1]);
  assert.deepEqual(r.sku.proposed.map((x) => x.split(' ')[0]), ['ARG-000002', 'ARG-000003', 'ARG-000001-01']);
  assert.deepEqual([r.stock.simpleKnown, r.stock.simpleUnknown, r.stock.variantsKnown, r.stock.variantsUnknown, r.stock.totalKnown, r.stock.openings.length], [1, 2, 1, 1, 8, 2]);
  assert.deepEqual([r.translations.full, r.translations.missing, r.blockers], [1, 3, []]);
});

test('დუბლიკატი, არასწორი რაოდენობა ან გაურკვეველი შეკვეთა: apply არაფერს წერს', async () => {
  const broken = async (change, undo, reason) => {
    await change();
    const before = await dump();
    await assert.rejects(apply(quiet), /უცვლელია/);
    assert.equal(await dump(), before);
    assert.match((await plan()).blockers.join(), reason);
    await undo();
  };
  const set = (_id, $set) => () => col('products').updateOne({ _id }, { $set });
  await broken(set(ids.b, { sku: 'OLD-1' }), () => col('products').updateOne({ _id: ids.b }, { $unset: { sku: 1 } }), /გამეორებული SKU/);
  await broken(set(ids.a, { stockQuantity: -1 }), set(ids.a, { stockQuantity: 5 }), /არასწორი რაოდენობა/);
  const order = { _id: new mongoose.Types.ObjectId(), orderNumber: 'AR-X', status: 'cancelled', stockReserved: true, items: [{ product: ids.a, name: 'x', price: 1, quantity: 1, stockTracked: true }] };
  await broken(() => col('orders').insertOne(order), () => col('orders').deleteOne({ _id: order._id }), /გაურკვეველია/);
});

test('apply: არსებული მნიშვნელობები უცვლელია, აკლდა მხოლოდ კოდები და ისტორია; განმეორება არაფერს ცვლის', async () => {
  const strip = ({ sku, facets, searchText, search, translationStatus, variants, ...p }) => ({ ...p, variants: variants?.map(({ sku: s, ...v }) => v) });
  const products = async () => (await col('products').find().sort({ _id: 1 }).toArray());
  const before = (await products()).map(strip);
  const others = async () => JSON.stringify(await Promise.all(['users', 'staff_users', 'roles', 'orders', 'categories'].map((n) => col(n).find().sort({ _id: 1 }).toArray())));
  const untouched = await others();
  await apply(quiet);
  assert.deepEqual((await products()).map(strip), before);
  assert.equal(await others(), untouched);
  const [a, b, c, d] = await products();
  assert.deepEqual([a.sku, b.sku, c.sku, d.sku, c.variants.map((v) => v.sku)], ['old-1', 'ARG-000002', 'ARG-000001', 'ARG-000003', ['V 1', 'ARG-000001-01']]);
  assert.deepEqual([b.stockQuantity, c.variants[1].stockQuantity, b.translationStatus, b.nameEn], [null, null, 'missing', undefined]);
  assert.equal(await h.SkuEntry.countDocuments({ status: 'active' }), 6);
  assert.deepEqual((await h.InventoryMovement.find().sort('newQuantity')).map((m) => [m.type, m.source, m.newQuantity]), [['opening', 'migration', 3], ['opening', 'migration', 5]]);
  assert.deepEqual(await verify(quiet), []);
  const once = await dump();
  await apply(quiet);
  assert.equal(await dump(), once);
});

test('ძველ კოდზე დაბრუნება: რეზერვი ჩამოწერად იქცევა, შეკვეთები რჩება', async () => {
  const p = await h.Product.findById(ids.a);
  const { data: order } = await h.post('order-create', h.orderBody([h.line(p, 2)]), { token: buyer.token });
  assert.equal(await settleReservations(quiet), 1);
  const now = await h.Product.findById(ids.a);
  assert.deepEqual([now.stockQuantity, now.reservedQuantity], [3, 0]);
  const saved = await h.Order.findById(order._id);
  assert.deepEqual([saved.status, saved.stockReserved, saved.inventory.state], ['pending', true, 'deducted']);
  await h.put(`order-status-update/${order._id}`, { status: 'cancelled' }, { token: admin.token });
  assert.equal((await h.Product.findById(ids.a)).stockQuantity, 5);
});
