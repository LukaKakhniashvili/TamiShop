const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');
const { expireUnpaidOrders } = require('../services/orderPayments');

let admin;
let cat;
let buyer;
before(async () => {
  await h.start();
  admin = await h.makeStaff();
  cat = (await h.makeCategory({ slug: 'inv' }))._id;
  buyer = await h.makeBuyer();
});
after(h.stop);
process.env.CARD_PAYMENTS_ENABLED = 'true'; // sandbox: რეალური ბანკი არ გამოიყენება

const as = (s = admin) => ({ token: s.token });
const create = async (fields = {}) => {
  const r = await h.post('product-create', { name: 'მარაგი', category: cat, price: 100, stockQuantity: 10, ...fields }, as());
  assert.equal(r.status, 201, JSON.stringify(r.data));
  return r.data;
};
const adjust = (id, body, s) => h.post(`inventory-adjust/${id}`, { reason: 'ტესტი', ...body }, as(s));
const state = async (id) => {
  const p = await h.Product.findById(id);
  return [p.stockQuantity, p.reservedQuantity, p.inStock];
};
const place = (p, quantity = 1, extra = {}, variant) => h.post('order-create', h.orderBody([h.line(p, quantity, variant)], extra), as(buyer));
const setStatus = (id, status, extra) => h.put(`order-status-update/${id}`, { status, ...extra }, as());
const moves = async (p) => (await h.InventoryMovement.find({ product: p._id }).sort('_id')).map((m) => [m.type, m.change, m.newQuantity, m.newReserved]);
const options = (value, valueEn = '') => [{ key: 'ფერი', keyEn: 'Color', value, valueEn }];
const pay = async (order, result) => {
  const init = await h.post(`payment-init/${order._id}`, { bank: 'BOG' }, as(buyer));
  assert.equal(init.status, 200, JSON.stringify(init.data));
  return h.call('POST', new URL(init.data.paymentUrl).pathname, { raw: `result=${result}`, headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
};

test('კორექტირება: ყველა ტიპი, ისტორია, მიზეზი, უარყოფითი და არასწორი რიცხვი', async () => {
  const p = await create();
  for (const [type, quantity, left] of [['increase', 5, 15], ['decrease', 3, 12], ['set', 20, 20], ['damaged', 2, 18], ['correction', 17, 17], ['other', 16, 16]]) {
    const r = await adjust(p._id, { type, quantity, comment: 'შენიშვნა' });
    assert.deepEqual([r.status, r.data.item.onHand, r.data.item.available], [200, left, left], type);
  }
  const rejected = [[{ type: 'decrease', quantity: 99 }, 'STOCK_NEGATIVE'], [{ type: 'increase', quantity: 0 }, 'STOCK_INVALID'], [{ type: 'set', quantity: -1 }, 'STOCK_INVALID'], [{ type: 'set', quantity: 1.5 }, 'STOCK_INVALID'], [{ type: 'set', quantity: '' }, 'STOCK_INVALID'],
    [{ type: 'set', quantity: null }, 'STOCK_INVALID'], [{ type: 'reserve', quantity: 1 }, 'STOCK_INVALID'], [{ type: 'set', quantity: 1, reason: ' ' }, 'REASON_REQUIRED'], [{ type: 'opening', quantity: 1 }, 'STOCK_TRACKED'], [{ type: 'set', quantity: 1, expected: 999 }, 'STOCK_CHANGED']];
  for (const [body, code] of rejected) assert.equal((await adjust(p._id, body)).data.code, code, JSON.stringify(body));
  assert.deepEqual(await state(p._id), [16, 0, true]);
  assert.equal((await moves(p)).length, 7); // საწყისი + 6
  const [last] = await h.InventoryMovement.find({ product: p._id }).sort('-_id');
  assert.deepEqual([last.reason, last.comment, last.staffName, last.source], ['ტესტი', 'შენიშვნა', 'გია', 'panel']);
});

test('პარალელური კორექტირება: არც ერთი არ იკარგება; ერთი მოთხოვნა ორჯერ ერთხელ სრულდება', async () => {
  const p = await create();
  const results = await Promise.all(Array.from({ length: 6 }, () => adjust(p._id, { type: 'decrease', quantity: 2 })));
  assert.equal(results.filter((r) => r.status === 200).length, 5);
  assert.deepEqual(await state(p._id), [0, 0, false]);
  const body = { type: 'increase', quantity: 4, idempotencyKey: 'abcdef0123456789-1' };
  const twice = await Promise.all([1, 2, 3].map(() => adjust(p._id, body)));
  assert.deepEqual(twice.map((r) => r.status), [200, 200, 200]);
  assert.equal(twice.filter((r) => !r.data.repeated).length, 1);
  assert.deepEqual(await state(p._id), [4, 0, true]);
});

test('ისტორია უცვლელია', async () => {
  const [m] = await h.InventoryMovement.find().limit(1);
  await assert.rejects(h.InventoryMovement.updateOne({ _id: m._id }, { change: 99 }), /უცვლელია/);
  await assert.rejects(h.InventoryMovement.deleteOne({ _id: m._id }), /უცვლელია/);
  m.change = 5;
  await assert.rejects(m.save(), /უცვლელია/);
});

test('ვარიანტები: მარაგი მხოლოდ ვარიანტზე, მშობელი ჯამია; კორექტირება ვარიანტის გარეშე უარყოფილია', async () => {
  const p = await create({ variants: [{ options: options('შავი'), price: 10, stockQuantity: 3 }, { options: options('თეთრი'), price: 12, stockQuantity: 4 }], stockQuantity: undefined });
  assert.equal((await adjust(p._id, { type: 'set', quantity: 1 })).data.code, 'VARIANT_REQUIRED');
  assert.equal((await adjust(p._id, { type: 'set', quantity: 9, variantId: p.variants[1]._id })).data.item.onHand, 9);
  assert.deepEqual(await state(p._id), [12, 0, true]);
});

test('აღრიცხვის ჩართვა საწყისი მარაგით და გამორთვა; ხელმისაწვდომობა გადამრთველით', async () => {
  const p = await create({ stockQuantity: '' });
  assert.deepEqual(await state(p._id), [null, 0, true]);
  assert.equal((await adjust(p._id, { type: 'increase', quantity: 1 })).data.code, 'STOCK_NOT_TRACKED');
  const track = (body) => h.put(`inventory-tracking-update/${p._id}`, body, as());
  assert.equal((await track({ enabled: true })).data.code, 'STOCK_INVALID'); // რაოდენობა არ გამოიგონება
  assert.equal((await track({ enabled: true, quantity: 6 })).data.item.status, 'in_stock');
  assert.equal((await place(p, 2)).status, 201);
  assert.equal((await track({ enabled: false })).data.code, 'STOCK_RESERVED');
  const free = await create();
  assert.equal((await h.put(`inventory-tracking-update/${free._id}`, { enabled: false }, as())).data.item.status, 'not_tracked');
  assert.deepEqual(await moves(free), [['opening', 10, 10, 0], ['tracking_off', -10, null, 0]]);
  assert.equal((await place(free, 5)).status, 201); // აღრიცხვის გარეშე რაოდენობა არ იზღუდება
  assert.deepEqual(await state(free._id), [null, 0, true]);
});

test('სტატუსები და ზღვარი: საერთო, პროდუქტის, ვარიანტის', async () => {
  const p = await create({ stockQuantity: 5 });
  const threshold = (id, lowStockThreshold, variantId) => h.put(`inventory-threshold-update/${id}`, { lowStockThreshold, variantId }, as());
  assert.equal((await threshold(p._id, null)).data.item.status, 'low_stock'); // საერთო: 5
  assert.equal((await threshold(p._id, 2)).data.item.status, 'in_stock');
  assert.equal((await threshold(p._id, -1)).status, 400);
  assert.equal((await h.put('inventory-settings-update', { lowStockThreshold: 3 }, as())).data.lowStockThreshold, 3);
  assert.equal((await threshold(p._id, '')).data.item.status, 'in_stock');
  await adjust(p._id, { type: 'set', quantity: 3 });
  const pub = (await h.get(`product-details/${p._id}`)).data;
  assert.deepEqual([pub.stockStatus, pub.stockQuantity, pub.reservedQuantity, pub.lowStockThreshold, pub.translationStatus], ['low_stock', 3, undefined, undefined, undefined]);
});

test('კურიერით: რეზერვი → ჩამოწერა → გაუქმებისას დაბრუნება; თითო ნაბიჯი ერთხელ', async () => {
  const p = await create({ stockQuantity: 5 });
  const { data: order } = await place(p, 2);
  assert.deepEqual(await state(p._id), [5, 2, true]);
  assert.equal((await h.get(`product-details/${p._id}`)).data.stockQuantity, 3); // მაღაზიაში — ხელმისაწვდომი
  const over = await place(p, 4);
  assert.deepEqual([over.status, over.data.code], [409, 'CART_CHANGED']);
  await Promise.all([1, 2, 3].map(() => setStatus(order._id, 'processing')));
  assert.deepEqual(await state(p._id), [3, 0, true]);
  assert.equal((await adjust(p._id, { type: 'set', quantity: 0 })).status, 200);
  await setStatus(order._id, 'cancelled');
  assert.deepEqual(await state(p._id), [2, 0, true]);
  assert.deepEqual((await moves(p)).map((m) => m[0]), ['opening', 'reserve', 'deduct', 'set', 'restock']);
});

test('ბარათი: გადახდა ერთხელ ჩამოწერს, წარუმატებელი რეზერვს ტოვებს, ვადა ათავისუფლებს', async () => {
  const p = await create({ stockQuantity: 5 });
  const card = async () => {
    const r = await place(p, 2, { paymentMethod: 'card', bank: 'BOG' });
    assert.equal(r.status, 201, JSON.stringify(r.data));
    return r.data;
  };
  const paid = await card();
  await pay(paid, 'approve');
  await Promise.all([1, 2, 3].map(() => h.get(`payment-status/${paid._id}`, as(buyer))));
  assert.deepEqual(await state(p._id), [3, 0, true]);
  await setStatus(paid._id, 'processing');
  assert.deepEqual(await state(p._id), [3, 0, true]); // მეორედ არ ჩამოიწერება

  const failed = await card();
  await pay(failed, 'decline');
  assert.deepEqual(await state(p._id), [3, 2, true]);
  assert.equal((await h.get('product-suggestions?search=x')).status, 200);
  await h.Order.updateOne({ _id: failed._id }, { reservationExpiresAt: new Date(Date.now() - 1000) });
  await Promise.all([expireUnpaidOrders(), expireUnpaidOrders()]);
  assert.deepEqual(await state(p._id), [3, 0, true]);
  assert.equal((await h.Order.findById(failed._id)).inventory.state, 'released');
  assert.deepEqual((await moves(p)).map((m) => m[0]), ['opening', 'reserve', 'deduct', 'reserve', 'release']);
});

test('გაგზავნილის გაუქმება: მარაგი მხოლოდ დადასტურებით ბრუნდება', async () => {
  for (const [stockReturned, left, saved] of [[false, 8, 'not_returned'], [true, 10, 'restocked']]) {
    const p = await create();
    const { data: order } = await place(p, 2);
    for (const s of ['processing', 'shipped']) await setStatus(order._id, s);
    assert.equal((await setStatus(order._id, 'cancelled', { stockReturned })).status, 200);
    assert.deepEqual([(await state(p._id))[0], (await h.Order.findById(order._id)).inventory.state], [left, saved]);
  }
});

test('ძველი შეკვეთა (აღრიცხვის წესებამდე): მარაგი უკვე ჩამოწერილია და გაუქმებისას ფაქტობრივს უბრუნდება', async () => {
  const p = await create({ stockQuantity: 5 });
  const { data: order } = await place(p, 2);
  await h.Product.updateOne({ _id: p._id }, { stockQuantity: 3, reservedQuantity: 0 }); // ძველი კოდი პირდაპირ ჩამოწერდა
  await h.Order.updateOne({ _id: order._id }, { $unset: { inventory: 1 } });
  await setStatus(order._id, 'processing');
  assert.deepEqual(await state(p._id), [3, 0, true]);
  await setStatus(order._id, 'cancelled');
  assert.deepEqual(await state(p._id), [5, 0, true]);
});

test('დაჯავშნილი პროდუქტი არ იშლება; ფორმა დაჯავშნილზე ნაკლებს არ იღებს; ფორმის ცვლილებაც ისტორიაშია', async () => {
  const p = await create({ stockQuantity: 5 });
  await place(p, 3);
  assert.equal((await h.del(`product-delete/${p._id}`, as())).data.code, 'STOCK_RESERVED');
  assert.equal((await h.put(`product-update/${p._id}`, { stockQuantity: 2, stockQuantityBefore: 5 }, as())).data.code, 'STOCK_RESERVED');
  assert.equal((await h.put(`product-update/${p._id}`, { stockQuantity: 9, stockQuantityBefore: 5 }, as())).status, 200);
  assert.deepEqual((await moves(p)).at(-1), ['correction', 4, 9, 3]);
});

test('სია: ერთეულები, შეჯამება ორმაგი დათვლის გარეშე, ფილტრები, დალაგება, გვერდები, CSV', async () => {
  const other = (await h.makeCategory({ slug: 'inv2', name: 'სხვა' }))._id;
  const brand = await h.Brand.create({ name: 'Inv', slug: 'inv-brand' });
  await create({ name: 'ვარიანტიანი', nameEn: 'Variable', category: other, brand: brand._id, sku: 'LST-1', variants: [{ options: options('შავი', 'Black'), price: 1, stockQuantity: 2 }, { options: options('თეთრი', 'White'), price: 1, stockQuantity: 0 }, { options: options('ლურჯი'), price: 1, stockQuantity: 50 }, { options: options('გამორთული'), price: 1, stockQuantity: 7, isActive: false }] });
  await create({ name: 'უაღრიცხვო', category: other, stockQuantity: '' });
  const list = async (query) => (await h.get(`inventory-list?category=inv2&${query}`, as())).data;
  const all = await list('');
  assert.deepEqual(all.summary, { total: 4, tracked: 3, untracked: 1, inStock: 2, lowStock: 1, outOfStock: 1, available: 52 });
  const [black] = (await list('search=black')).items;
  assert.deepEqual([black.sku, black.onHand, black.status, black.brand.name, black.category.name, black.labelEn], ['LST-1-01', 2, 'low_stock', 'Inv', 'სხვა', 'Black']);
  for (const [query, expected] of [['status=low_stock', 1], ['status=out_of_stock', 1], ['status=not_tracked', 1], ['sku=lst-1-0', 3], ['search=LST-1', 3], [`brand=${brand._id}`, 3], ['search=nothing', 0]]) assert.equal((await list(query)).total, expected, query);
  assert.deepEqual((await list('sort=available_desc&limit=2')).items.map((i) => i.available), [50, 2]);
  assert.equal((await list('limit=3&page=2')).items.length, 1);
  const csv = await h.get('inventory-export?category=inv2', as());
  assert.match(csv.data, /LST-1-01/);
  assert.equal((await h.get('admin-dashboard', as())).data.inventory.total > 4, true);
});

test('ისტორიის ფილტრები: პროდუქტი, SKU, ტიპი, თარიღი, თანამშრომელი, შეკვეთა', async () => {
  const p = await create({ sku: 'HIS-1' });
  const { data: order } = await place(p);
  await adjust(p._id, { type: 'damaged', quantity: 1 });
  const total = async (query) => (await h.get(`inventory-movement-list?${query}`, as())).data.total;
  assert.deepEqual(await Promise.all([`product=${p._id}`, 'sku=his-1', 'sku=his-1&type=damaged', `order=${order.orderNumber}`, `product=${p._id}&staff=${admin.user._id}`, `product=${p._id}&from=2000-01-01&to=2000-01-02`].map(total)), [3, 3, 1, 1, 2, 0]);
});

test('უფლებები: ყოველი ოპერაცია ცალკეა; მენეჯერს და მხოლოდ მნახველს ცვლილება არ შეუძლია', async () => {
  const p = await create();
  const manager = await h.makeStaff({ role: 'manager' });
  assert.equal((await h.get('inventory-list', as(manager))).status, 403);
  const viewer = await h.makeStaff({ permissions: ['inventory.view'] });
  assert.equal((await h.get('inventory-list', as(viewer))).status, 200);
  for (const path of ['inventory-movement-list', 'inventory-export']) assert.equal((await h.get(path, as(viewer))).status, 403, path);
  assert.equal((await adjust(p._id, { type: 'set', quantity: 1 }, viewer)).status, 403);
  for (const path of [`inventory-tracking-update/${p._id}`, `inventory-threshold-update/${p._id}`, 'inventory-settings-update']) assert.equal((await h.put(path, { lowStockThreshold: 1 }, as(viewer))).status, 403, path);
  const clerk = await h.makeStaff({ permissions: ['inventory.adjust'] });
  assert.equal((await adjust(p._id, { type: 'set', quantity: 1 }, clerk)).status, 200);
  const free = await create({ stockQuantity: '' });
  assert.equal((await adjust(free._id, { type: 'opening', quantity: 1 }, clerk)).status, 403);
  assert.ok(await h.waitFor(() => h.StaffAudit.exists({ action: 'inventory-adjust', result: 'denied' })));
  const log = await h.waitFor(() => h.StaffAudit.findOne({ action: 'inventory-adjust', result: 'success', target: String(p._id) }));
  assert.deepEqual([log.previous.quantity, log.next.quantity], [10, 1]);
});
