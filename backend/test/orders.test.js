const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');
const { expireUnpaidOrders } = require('../services/orderPayments');
const { line, orderBody } = h;

let cat, staff;
before(async () => {
  await h.start();
  cat = (await h.makeCategory())._id;
  staff = (await h.makeUser({ role: 'admin' })).token;
});
after(h.stop);
const product = (fields) => h.makeProduct({ category: cat, ...fields });
const stock = async (p) => (await h.Product.findById(p._id)).stockQuantity;

test('სტუმრის შეკვეთა: ფასი ბაზიდან, მარაგი იჭრება, წვდომა მხოლოდ ტოკენით', async () => {
  const p = await product({ stockQuantity: 3 });
  const { status, data } = await h.post('order-create', orderBody([{ ...line(p, 2), price: 1 }]));
  assert.equal(status, 201, JSON.stringify(data));
  assert.match(data.orderNumber, /^AR-/);
  assert.equal(data.itemsTotal, 200);
  assert.equal(data.totalPrice, 200 + data.delivery.cost);
  assert.equal(await stock(p), 1);
  assert.equal((await h.get(`order-details/${data._id}`)).status, 404);
  assert.equal((await h.get(`order-details/${data._id}`, { orderToken: 'x' })).status, 404);
  assert.equal((await h.get(`order-details/${data._id}`, { orderToken: data.accessToken })).status, 200);
  const mail = await h.waitFor(() => h.emails.find((m) => m.includes('type=order_confirmation') && m.includes(data.orderNumber)));
  assert.match(mail, /Arigato/);
  assert.doesNotMatch(mail, /Tam`?i/i);
});

test('ვალიდაცია: თანხმობა, მისამართი, გადახდა', async () => {
  const p = await product();
  const r = await h.post('order-create', { items: [line(p)], customerInfo: {}, paymentMethod: 'constructor' });
  assert.equal(r.status, 400);
  for (const f of ['firstName', 'phone', 'email', 'city', 'street', 'paymentMethod', 'terms']) assert.ok(r.data.fields[f], f);
  assert.equal((await h.post('order-create', orderBody([line(p, -1)]))).status, 400);
  assert.equal(await stock(p), 10);
});

test('პარალელური შეკვეთები მარაგზე მეტს ვერ ყიდის', async () => {
  const p = await product({ stockQuantity: 3 });
  const results = await Promise.all(Array.from({ length: 10 }, () => h.post('order-create', orderBody([line(p)]))));
  assert.equal(results.filter((r) => r.status === 201).length, 3);
  assert.equal(results.filter((r) => r.status === 409).length, 7);
  assert.equal(await stock(p), 0);
  assert.equal((await h.Product.findById(p._id)).inStock, false);
});

test('ნაწილობრივი რეზერვი უკან ბრუნდება', async () => {
  const [a, b] = [await product({ stockQuantity: 5 }), await product({ stockQuantity: 1 })];
  assert.equal((await h.post('order-create', orderBody([line(a, 2), line(b, 2)]))).status, 409);
  assert.equal(await stock(a), 5);
});

test('ორმაგი გაგზავნა ერთ შეკვეთას ქმნის', async () => {
  const p = await product();
  const body = orderBody([line(p)], { idempotencyKey: 'a1b2c3d4-e5f6-7890-abcd' });
  const results = await Promise.all([1, 2, 3].map(() => h.post('order-create', body)));
  assert.equal(new Set(results.map((r) => r.data._id)).size, 1);
  assert.equal(await stock(p), 9);
});

test('ფასის ცვლილება: 409 და ახალი quote', async () => {
  const p = await product();
  const r = await h.post('order-create', orderBody([line(p)], { expectedTotal: 1 }));
  assert.equal(r.status, 409);
  assert.equal(r.data.code, 'PRICE_CHANGED');
  assert.equal(r.data.quote.itemsTotal, 100);
});

test('ვარიანტები: ფასი, საკუთარი მარაგი, დაბრუნება გაუქმებისას', async () => {
  const p = await product({
    variants: [
      { options: [{ key: 'ფერი', value: 'შავი' }], price: 300, stockQuantity: 2, sku: 'V-B' },
      { options: [{ key: 'ფერი', value: 'თეთრი' }], price: 350, stockQuantity: 5, sku: 'V-W' },
    ],
    stockQuantity: 7,
  });
  assert.equal((await h.post('order-create', orderBody([line(p)]))).data.code, 'CART_CHANGED');
  const { data } = await h.post('order-create', orderBody([line(p, 2, p.variants[0]._id)]));
  assert.equal(data.itemsTotal, 600);
  assert.equal(data.items[0].variantLabel, 'შავი');
  let now = await h.Product.findById(p._id);
  assert.deepEqual([now.variants[0].stockQuantity, now.variants[1].stockQuantity, now.stockQuantity], [0, 5, 5]);
  const upd = await h.put(`order-status-update/${data._id}`, { status: 'cancelled' }, { token: staff });
  assert.equal(upd.status, 200);
  now = await h.Product.findById(p._id);
  assert.deepEqual([now.variants[0].stockQuantity, now.stockQuantity, now.salesCount], [2, 7, 0]);
  // განმეორებითი გაუქმება მარაგს აღარ ამატებს; აღდგენა ხელახლა ჯავშნის
  await h.put(`order-status-update/${data._id}`, { status: 'cancelled' }, { token: staff });
  assert.equal(await stock(p), 7);
  await h.put(`order-status-update/${data._id}`, { status: 'processing' }, { token: staff });
  assert.equal(await stock(p), 5);
});

test('პრომოკოდი: ლიმიტი პარალელურადაც, ერთ მომხმარებელზე, მინიმალური თანხა', async () => {
  const p = await product({ stockQuantity: 50 });
  const mk = (body) => h.post('promo-code-create', body, { token: staff });
  assert.equal((await mk({ code: 'ONE', type: 'percent', value: 10, usageLimit: 1 })).status, 201);
  assert.equal((await mk({ code: 'BAD', type: 'percent', value: 150 })).status, 400);
  const orders = await Promise.all([1, 2, 3, 4].map(() => h.post('order-create', orderBody([line(p)], { promoCode: 'one' }))));
  const ok = orders.filter((r) => r.status === 201);
  assert.equal(ok.length, 1);
  assert.equal(ok[0].data.discounts.promo, 10);
  assert.equal(await stock(p), 49);

  await mk({ code: 'ONCE', type: 'fixed', value: 20, usageLimitPerCustomer: 1, minOrderTotal: 150 });
  const small = (await h.post('cart-quote', { items: [line(p)], promoCode: 'ONCE' })).data;
  assert.equal(small.promo.valid, false);
  assert.equal((await h.post('order-create', orderBody([line(p, 2)], { promoCode: 'ONCE' }))).status, 201);
  const again = await h.post('order-create', orderBody([line(p, 2)], { promoCode: 'ONCE' }));
  assert.equal(again.data.code, 'PROMO_INVALID');
});

test('კომპლექტის ფასდაკლებას სერვერი ითვლის', async () => {
  const [a, b] = [await product({ price: 100 }), await product({ price: 50 })];
  await h.post('bundle-create', { title: 'ერთად', products: [a._id, b._id], discountPercent: 10 }, { token: staff });
  const q = (await h.post('cart-quote', { items: [line(a, 2), line(b, 1)] })).data;
  assert.equal(q.bundleDiscount, 15);
  assert.equal(q.subtotal, 235);
  assert.equal((await h.post('cart-quote', { items: [line(a)] })).data.bundleDiscount, 0);
  assert.equal((await h.get(`product-related/${a._id}`)).data.bundles.length, 1);
});

const cardOrder = async (p) => (await h.post('order-create', orderBody([line(p)], { paymentMethod: 'card', bank: 'BOG' }))).data;
const pay = async (order, result) => {
  const init = await h.post(`payment-init/${order._id}`, { bank: 'BOG' }, { orderToken: order.accessToken });
  assert.equal(init.status, 200, JSON.stringify(init.data));
  const url = new URL(init.data.paymentUrl).pathname;
  assert.equal((await h.get(url)).status, 200);
  const res = await h.call('POST', url, { raw: `result=${result}`, headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
  assert.equal(res.status, 303);
  return (await h.get(`payment-status/${order._id}`, { orderToken: order.accessToken })).data;
};

test('ბარათით გადახდა (sandbox): წარმატება, უარყოფა და თავიდან ცდა', async () => {
  process.env.CARD_PAYMENTS_ENABLED = 'true';
  const p = await product();
  const order = await cardOrder(p);
  assert.equal(order.payment.status, 'pending');
  assert.equal((await h.post(`payment-init/${order._id}`, { bank: 'BOG' })).status, 404);
  assert.equal((await pay(order, 'decline')).status, 'failed');
  const paid = await pay(order, 'approve');
  assert.equal(paid.status, 'paid');
  assert.equal((await h.Product.findById(p._id)).salesCount, 1);
  await h.get(`payment-status/${order._id}`, { orderToken: order.accessToken });
  assert.equal((await h.Product.findById(p._id)).salesCount, 1);
  assert.equal((await h.post(`order-cancel/${order._id}`, {}, { orderToken: order.accessToken })).status, 409);
});

test('გადაუხდელის გაუქმება და ვადის გასვლა მარაგს ერთხელ აბრუნებს', async () => {
  const p = await product();
  const a = await cardOrder(p);
  const b = await cardOrder(p);
  assert.equal(await stock(p), 8);
  await Promise.all([1, 2].map(() => h.post(`order-cancel/${a._id}`, {}, { orderToken: a.accessToken })));
  assert.equal(await stock(p), 9);
  await h.Order.updateOne({ _id: b._id }, { reservationExpiresAt: new Date(Date.now() - 1000) });
  assert.equal(await expireUnpaidOrders(), 1);
  assert.equal(await expireUnpaidOrders(), 0);
  assert.equal(await stock(p), 10);
});

test('production-ში სატესტო გადახდა მიუწვდომელია', async () => {
  const { getProviderMode } = require('../services/payments');
  process.env.NODE_ENV = 'production';
  try {
    assert.equal(getProviderMode('BOG'), null);
    assert.equal((await h.get('/api/payments/sandbox/x')).status, 404);
  } finally {
    process.env.NODE_ENV = 'test';
  }
});

test('სხვისი შეკვეთა მიუწვდომელია; ჩემი სია', async () => {
  const [one, two] = [await h.makeUser(), await h.makeUser()];
  const p = await product();
  const { data } = await h.post('order-create', orderBody([line(p)]), { token: one.token });
  assert.equal(data.accessToken, undefined);
  assert.equal((await h.get(`order-details/${data._id}`, { token: two.token })).status, 404);
  assert.equal((await h.get('order-my-list', { token: one.token })).data.length, 1);
  assert.equal((await h.get('order-my-list', { token: two.token })).data.length, 0);
});

test('BOG კალათის ჯამი ფასდაკლებით ემთხვევა შეკვეთის თანხას', async () => {
  const { buildBasket } = require('../services/payments/bog');
  if (!buildBasket) return;
  const [a, b] = [await product({ price: 33.33 }), await product({ price: 19.99 })];
  await h.PromoCode.create({ code: 'ODD', type: 'percent', value: 7 });
  const { data } = await h.post('order-create', orderBody([line(a, 3), line(b, 2)], { promoCode: 'ODD' }));
  const basket = buildBasket(await h.Order.findById(data._id));
  const sum = basket.reduce((s, i) => s + i.unit_price * i.quantity, 0);
  assert.ok(Math.abs(sum + data.delivery.cost - data.totalPrice) < 0.005, `${sum} + ${data.delivery.cost} != ${data.totalPrice}`);
});
