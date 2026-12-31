/* ანალიტიკა, CRM, შეთავაზებები, თანხმობა, კალათები, შეხსენებები და კამპანიები */
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');
const { orderBody, line } = h;
const { parseRange, buckets } = require('../services/analytics/range');
const carts = require('../services/marketing/carts');
const alerts = require('../services/marketing/alerts');
const campaigns = require('../services/marketing/campaigns');
const { unsubscribeToken } = require('../services/marketing/consent');
const outbox = require('../services/notifications/outbox');
const { lineValues } = require('../services/refunds');

let admin;
let category, child, brand, a, b;
const as = (who = admin) => ({ token: who.token });
const settings = (values) => h.StoreSettings.updateOne({ key: 'store' }, { $set: Object.fromEntries(Object.entries(values).map(([k, v]) => [`marketing.${k}`, v])) }, { upsert: true, setDefaultsOnInsert: true });
const agree = (user, ...keys) => h.put('marketing-consent-update', { changes: Object.fromEntries(keys.map((k) => [k, true])) }, as(user));
const DAY = 86400000;
let n = 0;
/** შეკვეთა ისტორიაში: სქემის ვალიდური ჩანაწერი მითითებული თარიღით */
const history = async (user, at, { items = [[a, 1]], status = 'completed', payment = 'paid', method = 'cod', ...extra } = {}) => {
  const lines = items.map(([p, quantity]) => ({ product: p._id, name: p.name, price: p.price, quantity, category: p.category, brand: p.brand }));
  const total = lines.reduce((s, l) => s + l.price * l.quantity, 0);
  const promo = extra.discounts?.promo || 0;
  const order = await h.Order.create({ orderNumber: `H-${++n}`, user: user.user._id, customerInfo: { ...h.customer, phone: '+995555111222' }, items: lines, itemsTotal: total, totalPrice: total - promo + 5, delivery: { method: 'standard', label: 'სტანდარტული', cost: 5 }, status, payment: { method, status: payment, ...(payment === 'paid' ? { paidAt: at } : {}) }, createdAt: at, ...extra });
  if (['paid', 'partially_refunded', 'refunded'].includes(payment)) await h.PaymentTransaction.create({ number: `HT-${n}`, order: order._id, orderNumber: order.orderNumber, user: user.user._id, method, expectedMinor: order.totalPrice * 100, paidMinor: order.totalPrice * 100, status: payment, paidAt: at, createdAt: at });
  return order;
};

before(async () => {
  await h.start();
  admin = await h.makeStaff();
  category = await h.makeCategory({ name: 'მშობელი' });
  child = await h.makeCategory({ name: 'შვილი', parentId: category._id });
  brand = await h.Brand.create({ name: 'Brand A', slug: 'brand-a' });
  a = await h.makeProduct({ name: 'ა', price: 100, category: child, brand: brand._id, stockQuantity: 1000 });
  b = await h.makeProduct({ name: 'ბ', price: 40, stockQuantity: 1000 });
});
after(h.stop);
beforeEach(async () => {
  delete process.env.MARKETING_DELIVERY;
  await Promise.all([h.PromoCode.deleteMany({}), h.StoreSettings.deleteMany({})]);
  await h.StoreSettings.create({ key: 'store' });
});

// ---------------------------------------------------------------- ანალიტიკა
test('პერიოდი თბილისის დროით, წინა ტოლფასი პერიოდი, ცარიელი ინტერვალები', () => {
  const now = Date.parse('2027-03-01T21:30:00Z'); // თბილისში უკვე 2 მარტი
  const today = parseRange({ range: 'today' }, now);
  assert.deepEqual([today.view.from, today.from.toISOString(), today.view.previous.from], ['2027-03-02', '2027-03-01T20:00:00.000Z', '2027-03-01']);
  const month = parseRange({ range: 'month' }, now).view;
  assert.deepEqual([month.from, month.to, month.previous], ['2027-03-01', '2027-03-02', { from: '2027-02-01', to: '2027-02-02' }]);
  assert.deepEqual(parseRange({ range: 'prev_month' }, now).view.previous, { from: '2027-01-01', to: '2027-01-31' });
  const custom = parseRange({ range: 'custom', from: '2027-01-30', to: '2027-02-02', unit: 'week' }, now);
  assert.deepEqual([custom.days, buckets(custom, 'week')], [4, ['2027-01-25', '2027-02-01']]);
  for (const bad of [{ range: 'x' }, { range: 'custom', from: '2027-02-30', to: '2027-03-01' }, { range: 'custom', from: '2027-02-02', to: '2027-02-01' }, { range: 'custom', from: '1990-01-01', to: '2027-02-01' }]) assert.throws(() => parseRange(bad, now), /პერიოდი|თარიღი/);
});

test('გაყიდვები: გადაუხდელი და გაუქმებული შემოსავალი არ არის; დაბრუნება, ფასდაკლება და მიწოდება ცალკეა', async () => {
  const user = await h.makeBuyer();
  const at = new Date('2026-05-10T10:00:00Z');
  await history(user, at, { items: [[a, 2]], discounts: { promo: 20 } }); // 200 - 20 + 5
  const refunded = await history(user, at, { items: [[b, 1]], payment: 'partially_refunded', refundedTotal: 40 });
  await h.Refund.create({ number: 'RF-1', idempotencyKey: 'k'.repeat(16), order: refunded._id, transaction: (await h.PaymentTransaction.findOne({ order: refunded._id }))._id, channel: 'manual', amountMinor: 4000, items: [{ line: 0, quantity: 1, amountMinor: 4000 }], reason: 'test', status: 'completed', completedAt: new Date('2026-05-11T10:00:00Z') });
  await history(user, at, { status: 'pending', payment: 'pay_on_delivery' });
  await history(user, at, { status: 'cancelled', payment: 'expired', method: 'card' });
  const { status, data } = await h.get('analytics-sales?range=custom&from=2026-05-01&to=2026-05-31&unit=day', as());
  assert.equal(status, 200);
  const t = Object.fromEntries(Object.entries(data.totals).map(([k, v]) => [k, v.value]));
  assert.deepEqual([t.orders, t.sold, t.gross, t.discounts, t.refundedGoods, t.net, t.shipping, t.received, t.refunded, t.awaiting, t.awaitingValue, t.cancelled, t.cancelledValue, t.averageOrder], [4, 2, 240, 20, 40, 180, 10, 230, 40, 1, 105, 1, 105, 115]);
  assert.deepEqual([data.points.length, data.points.find((p) => p.date === '2026-05-10').net, data.points.find((p) => p.date === '2026-05-11').refunded], [31, 180, 40]);
  assert.equal(data.totals.net.previous, 0);

  const products = (await h.get('analytics-products?range=custom&from=2026-05-01&to=2026-05-31', as())).data;
  assert.deepEqual(products.items.map((i) => [i.name, i.quantity, i.gross, i.discount, i.refundedQuantity, i.net, i.cancelledQuantity]), [['ა', 2, 200, 20, 0, 180, 1], ['ბ', 1, 40, 0, 1, 0, 0]]);
  const cats = (await h.get('analytics-products?dimension=category&range=custom&from=2026-05-01&to=2026-05-31', as())).data;
  assert.equal(cats.items[0].name, 'მშობელი');
  const sub = (await h.get(`analytics-products?dimension=category&category=${category._id}&range=custom&from=2026-05-01&to=2026-05-31`, as())).data;
  assert.deepEqual(sub.items.map((i) => i.name), ['შვილი']);
  assert.equal((await h.get('analytics-products?dimension=brand&range=custom&from=2026-05-01&to=2026-05-31', as())).data.items[0].name, 'Brand A');
  assert.equal((await h.get('analytics-products?view=unsold&range=custom&from=2026-05-01&to=2026-05-31', as())).data.items.some((i) => i.name === 'ა'), false);
});

test('კლიენტები, გადახდები, მიწოდება, დაბრუნება და მიმოხილვა', async () => {
  const [first, returning] = [await h.makeBuyer(), await h.makeBuyer()];
  await history(returning, new Date('2026-06-20T08:00:00Z'));
  await history(returning, new Date('2026-07-05T08:00:00Z'));
  await history(first, new Date('2026-07-06T08:00:00Z'), { fulfillment: { status: 'delivered', dispatchedAt: new Date('2026-07-06T18:00:00Z'), deliveredAt: new Date('2026-07-07T18:00:00Z') } });
  const q = '?range=custom&from=2026-07-01&to=2026-07-31';
  const c = (await h.get(`analytics-customers${q}`, as())).data;
  assert.deepEqual([c.totals.active.value, c.totals.firstTime.value, c.totals.returning.value, c.top.items.length, c.top.items[0].email.includes('@')], [2, 1, 1, 2, true]);
  const limited = await h.makeStaff({ permissions: ['analytics.customers.view'] });
  const masked = (await h.get(`analytics-customers${q}`, as(limited))).data;
  assert.deepEqual([masked.named, masked.top.items[0].email, masked.top.items[0].name], [false, undefined, undefined]);
  assert.equal((await h.get(`analytics-sales${q}`, as(limited))).status, 403);
  const d = (await h.get(`analytics-delivery${q}`, as())).data;
  assert.deepEqual([d.totals.orders, d.totals.fulfillmentHours, d.totals.deliveryHours, d.totals.fulfillmentSample], [2, 10, 24, 1]);
  const p = (await h.get(`analytics-payments${q}`, as())).data;
  assert.deepEqual([p.totals.paid, p.totals.paidAmount, p.totals.successRate], [2, 210, 100]);
  for (const path of ['overview', 'orders', 'returns']) assert.equal((await h.get(`analytics-${path}${q}`, as())).status, 200, path);
});

test('ექსპორტი: უფლებები, პირადი მონაცემი, ფორმულისგან დაცვა, აუდიტი', async () => {
  const evil = await h.makeProduct({ name: '=HYPERLINK("x")', price: 7 });
  const user = await h.makeBuyer({ firstName: '+cmd' });
  await history(user, new Date('2026-08-02T08:00:00Z'), { items: [[evil, 1]] });
  const q = 'range=custom&from=2026-08-01&to=2026-08-31';
  const csv = await h.get(`analytics-export?report=products&${q}`, as());
  assert.match(csv.data, /'=HYPERLINK/);
  for (const report of ['sales', 'orders', 'customers', 'payments', 'delivery']) for (const format of ['csv', 'xlsx']) assert.equal((await h.get(`analytics-export?report=${report}&format=${format}&lang=en&${q}`, as())).status, 200, `${report} ${format}`);
  assert.equal((await h.get(`analytics-export?report=returns&${q}`, as())).status, 404);
  const analyst = await h.makeStaff({ permissions: ['analytics.export', 'analytics.customers.view'] });
  const anonymous = await h.get(`analytics-export?report=customers&${q}`, as(analyst));
  assert.ok(anonymous.status === 200 && !anonymous.data.includes('@'));
  assert.ok((await h.get(`analytics-export?report=customers&${q}`, as())).data.includes('@'));
  assert.equal((await h.get(`analytics-export?report=sales&${q}`, as(analyst))).status, 403);
  await h.waitFor(() => h.StaffAudit.findOne({ action: 'analytics-export', target: 'customers' }));
});

// ---------------------------------------------------------------- CRM
test('ჭდეები: შექმნა, მინიჭება, მასობრივი გადახედვა, დაცული წაშლა; კლიენტს არ უჩანს', async () => {
  const [x, y] = [await h.makeBuyer(), await h.makeBuyer()];
  const { data: tag } = await h.post('crm-tag-create', { name: 'VIP', nameEn: 'VIP', color: 'orange' }, as());
  assert.equal((await h.put(`crm-tag-assign/${x.user._id}`, { add: [tag._id] }, as())).data.tags[0].name, 'VIP');
  const body = { tag: tag._id, customers: [String(x.user._id), String(y.user._id)] };
  assert.deepEqual((await h.post('crm-tag-bulk-assign', { ...body, preview: true }, as())).data, { selected: 2, affected: 1 });
  assert.equal((await h.post('crm-tag-bulk-assign', { ...body, expected: 2 }, as())).status, 409);
  assert.equal((await h.post('crm-tag-bulk-assign', { ...body, expected: 1 }, as())).status, 200);
  assert.equal((await h.del(`crm-tag-delete/${tag._id}`, as())).data.code, 'TAG_IN_USE');
  const list = (await h.get(`customer-list?page=1&tag=${tag._id}`, as())).data;
  assert.deepEqual([list.total, list.items[0].tags[0].name], [2, 'VIP']);
  for (const path of ['auth-profile', 'account-overview']) assert.ok(!JSON.stringify((await h.get(path, as(x))).data).includes(tag._id), path);
  assert.equal((await h.get('crm-tag-list', as(x))).status, 401);
  await h.put(`crm-tag-update/${tag._id}`, { isActive: false }, as());
  assert.equal((await h.put(`crm-tag-assign/${y.user._id}`, { add: [tag._id] }, as())).status, 400);
});

test('სეგმენტები: წესები, და/ან, გადახედვა; ოპერატორის ჩანერგვა უარყოფილია', async () => {
  const buyer = await h.makeBuyer({ addresses: [{ city: 'ბათუმი', street: 'x', region: 'აჭარა' }] });
  await history(buyer, new Date(Date.now() - 3 * DAY), { items: [[a, 5]] });
  await history(buyer, new Date(Date.now() - 2 * DAY), { items: [[a, 6]] });
  const count = async (rules, match = 'all') => { const r = await h.post('crm-segment-preview', { name: 'x', rules, match }, as()); assert.equal(r.status, 200, JSON.stringify(r.data)); return r.data.count; };
  const only = { field: 'city', op: 'in', value: ['ბათუმი'] };
  assert.equal(await count([only]), 1);
  for (const [field, op, value, expected] of [['orderCount', 'gte', 2, 1], ['orderCount', 'eq', 3, 0], ['totalValue', 'gte', 1100, 1], ['averageValue', 'lte', 100, 0], ['lastPurchaseDays', 'lte', 5, 1], ['lastPurchaseDays', 'gte', 5, 0], ['purchaseInterval', 'lte', 2, 1], ['category', 'in', [String(category._id)], 1], ['category', 'not_in', [String(category._id)], 0], ['brand', 'in', [String(brand._id)], 1], ['consent', 'in', ['email'], 0], ['registeredDays', 'lte', 1, 1], ['status', 'eq', 'active', 1], ['region', 'in', ['აჭარა'], 1]]) assert.equal(await count([only, { field, op, value }]), expected, `${field} ${op} ${value}`);
  assert.equal(await count([only, { field: 'orderCount', op: 'gte', value: 100 }], 'any'), 1);
  for (const rule of [{ field: '$where', op: 'eq', value: '1' }, { field: 'orderCount', op: '$gt', value: 1 }, { field: 'totalValue', op: 'gte', value: { $gt: 0 } }, { field: 'city', op: 'in', value: [{ $ne: null }] }, { field: 'category', op: 'in', value: ['x'] }, { field: 'constructor', op: 'eq', value: 1 }]) assert.equal((await h.post('crm-segment-preview', { rules: [rule] }, as())).status, 400, JSON.stringify(rule));
  const { data: s } = await h.post('crm-segment-create', { name: 'ბათუმელები', rules: [only] }, as());
  assert.equal(s.count, 1);
  assert.equal((await h.get(`crm-segment-customer-list/${s._id}`, as())).data.total, 1);
  assert.equal((await h.get(`customer-list?page=1&segment=${s._id}`, as())).data.total, 1);
  assert.equal((await h.put(`crm-segment-update/${s._id}`, { name: 'x', rules: [only], revision: 5 }, as())).status, 409);
  assert.equal((await h.get(`crm-customer-details/${buyer.user._id}`, as())).data.segments[0].name, 'ბათუმელები');
  const manual = (await h.post('crm-segment-create', { name: 'სია', kind: 'manual', members: [String(buyer.user._id)] }, as())).data;
  assert.equal(manual.count, 1);
  assert.equal((await h.del(`crm-segment-delete/${manual._id}`, as())).status, 200);
});

test('შენიშვნები: ავტორი ასწორებს, ისტორია რჩება, შინაარსი აუდიტში არ ხვდება; უფლებები ცალკეა', async () => {
  const customer = await h.makeBuyer();
  const id = customer.user._id;
  const { data: note } = await h.post(`crm-note-create/${id}`, { text: 'საიდუმლო ტექსტი' }, as());
  const other = await h.makeStaff({ permissions: ['crm.notes.update'] });
  assert.equal((await h.put(`crm-note-update/${note._id}`, { text: 'y' }, as(other))).status, 403);
  assert.equal((await h.post(`crm-note-create/${id}`, { text: 'y' }, as(other))).status, 403);
  assert.equal((await h.put(`crm-note-update/${note._id}`, { text: 'ახალი' }, as())).data.history[0].text, 'საიდუმლო ტექსტი');
  assert.equal((await h.del(`crm-note-delete/${note._id}`, as())).status, 200);
  assert.deepEqual([(await h.get(`crm-note-list/${id}`, as())).data.items.length, (await h.get(`crm-note-list/${id}?archived=true`, as())).data.items.length], [0, 1]);
  const audit = await h.waitFor(async () => { const rows = await h.StaffAudit.find({ action: /^crm-note/, result: 'success' }).lean(); return rows.length >= 3 && rows; });
  assert.ok(!JSON.stringify(audit).includes('საიდუმლო'));
});

test('ახალი უფლება მენეჯერს არ ენიჭება', async () => {
  const manager = await h.makeStaff({ role: 'manager' });
  for (const path of ['analytics-overview', 'crm-tag-list', 'marketing-overview', 'system-health']) assert.equal((await h.get(path, as(manager))).status, 403, path);
});

// ---------------------------------------------------------------- შეთავაზებები
const quote = async (items, extra = {}, who) => (await h.post('cart-quote', { items, ...extra }, who && as(who))).data;
test('პრომოკოდის შეზღუდვები: კატეგორია, რაოდენობა, კომპლექტი; ფასდაკლება მხოლოდ შესაბამის ნივთზე', async () => {
  await h.PromoCode.create({ code: 'CAT10', type: 'percent', value: 10, categories: [category._id], minQuantity: 2 });
  assert.match((await quote([line(b)], { promoCode: 'CAT10' })).promo.message, /პროდუქტი არ არის/);
  assert.match((await quote([line(a)], { promoCode: 'CAT10' })).promo.message, /მინიმუმ 2 ცალზე/);
  const q = await quote([line(a, 2), line(b)], { promoCode: 'CAT10' });
  assert.deepEqual([q.promoDiscount, q.lines.map((l) => l.discount), q.promo.shares], [20, [20, 0], undefined]);
  const buyer = await h.makeBuyer();
  const { data, status } = await h.post('order-create', orderBody([line(a, 2), line(b)], { promoCode: 'CAT10', expectedTotal: q.total }), as(buyer));
  assert.equal(status, 201, JSON.stringify(data));
  const order = await h.Order.findById(data._id).lean();
  assert.deepEqual(lineValues(order), [18000, 4000], 'დაბრუნება ფასდაკლებას მხოლოდ თავის ნივთს აკლებს');
  assert.deepEqual([String(order.items[0].category), String(order.items[0].brand)], [String(child._id), String(brand._id)]);
});

test('ავტომატური შეთავაზებები: რიგი, შეთავსება და უცვლელი ძველი კოდი', async () => {
  await h.PromoCode.create([{ code: 'OLD', type: 'fixed', value: 5 }, { code: 'AUTO-A', title: 'A', automatic: true, type: 'percent', value: 10, priority: 5, stackable: true }, { code: 'AUTO-B', title: 'B', automatic: true, type: 'fixed', value: 10, priority: 1, stackable: true }, { code: 'AUTO-C', title: 'C', automatic: true, type: 'fixed', value: 1, priority: 9 }]);
  assert.deepEqual((await quote([line(a)])).promotions.map((p) => [p.title, p.amount]), [['C', 1]], 'არაშეთავსებადი უმაღლესი რიგით მარტო რჩება');
  await h.PromoCode.updateOne({ code: 'AUTO-C' }, { isActive: false });
  const q = await quote([line(a)]);
  assert.deepEqual([q.promotions.map((p) => p.amount), q.promoDiscount, q.subtotal], [[10, 10], 20, 80]);
  const old = await quote([line(a)], { promoCode: 'OLD' });
  assert.deepEqual([old.promotions.map((p) => p.code), old.promoDiscount], [['OLD'], 5]);
});

test('პერსონალური შეთავაზება: მხოლოდ ადრესატი ხედავს და იყენებს', async () => {
  const [mine, stranger] = [await h.makeBuyer(), await h.makeBuyer()];
  const create = (body) => h.post('marketing-offer-create', { title: 'შენთვის', titleEn: 'For you', type: 'percent', value: 15, ...body }, as());
  assert.equal((await create({})).status, 400);
  const { data: offer } = await create({ customers: [String(mine.user._id)], usageLimitPerCustomer: 1 });
  const seen = (await h.get('offer-list', as(mine))).data.items;
  assert.deepEqual([seen.length, seen[0].code, seen[0].customers, seen[0].segments], [1, offer.code, undefined, undefined]);
  assert.equal((await h.get('offer-list', as(stranger))).data.items.length, 0);
  assert.equal((await quote([line(a)], { promoCode: offer.code }, stranger)).promo.message, 'პრომოკოდი არასწორია');
  assert.equal((await quote([line(a)], { promoCode: offer.code })).promo.valid, false);
  assert.equal((await quote([line(a)], { promoCode: offer.code }, mine)).promo.valid, true);
  assert.equal((await h.get('promo-code-admin-list', as())).data.items.length, 0, 'პრომოკოდების სიაში არ ერევა');
  assert.equal((await h.put(`promo-code-update/${offer._id}`, { value: 99 }, as())).status, 404);
  assert.equal((await h.post('order-create', orderBody([line(a)], { promoCode: offer.code }), as(mine))).status, 201);
  assert.equal((await h.get('offer-list', as(mine))).data.items.length, 0, 'გამოყენებული აღარ ჩანს');
  assert.equal((await h.get('marketing-offer-list', as())).data.items[0].usage.orders, 1);
  assert.equal((await h.del(`marketing-offer-delete/${offer._id}`, as())).data.code, 'OFFER_USED');
});

test('კლიენტის ლიმიტი და პირველი შეკვეთა პარალელურ გაფორმებაზეც მოქმედებს; გაუქმება აბრუნებს', async () => {
  for (const rule of [{ code: 'ONCE', usageLimitPerCustomer: 1 }, { code: 'FIRST', firstOrderOnly: true }]) {
    await h.PromoCode.create({ type: 'fixed', value: 5, ...rule });
    const buyer = await h.makeBuyer();
    const results = await Promise.all([1, 2, 3].map(() => h.post('order-create', orderBody([line(a)], { promoCode: rule.code, customerInfo: { ...h.customer, email: buyer.user.email } }), as(buyer))));
    assert.deepEqual(results.map((r) => r.status).sort(), [201, 409, 409], `${rule.code}: ${JSON.stringify(results.map((r) => r.data.message))}`);
    assert.equal((await h.PromoCode.findOne({ code: rule.code })).usedCount, 1);
    const order = results.find((r) => r.status === 201).data;
    assert.equal((await h.put(`order-status-update/${order._id}`, { status: 'cancelled' }, as())).status, 200);
    assert.equal((await h.PromoCode.findOne({ code: rule.code })).usedCount, 0);
    assert.equal((await quote([line(a)], { promoCode: rule.code }, buyer)).promo.valid, true);
  }
});

// ---------------------------------------------------------------- თანხმობა და შეტყობინებები
test('თანხმობა: წინასწარ არცერთი, ისტორია, გამოწერის გაუქმება წერილიდან, ყალბი ბმული', async () => {
  const buyer = await h.makeBuyer({ notificationPreferences: { promotions: true } });
  const read = async () => (await h.get('marketing-consent-details', as(buyer))).data.consent;
  assert.ok(Object.values(await read()).every((c) => c.granted === false));
  assert.equal((await agree(buyer, 'email', 'promotional')).data.consent.email.granted, true);
  await agree(buyer, 'email');
  assert.equal(await h.ConsentRecord.countDocuments({ user: buyer.user._id }), 2);
  assert.equal((await h.put('marketing-consent-update', { changes: { email: 'yes' } }, as(buyer))).status, 400);
  assert.equal((await h.put('marketing-consent-update', { changes: { __proto__x: true } }, as(buyer))).status, 400);
  const token = unsubscribeToken(buyer.user._id, 'email');
  assert.equal((await h.post('marketing-unsubscribe', { token: `${token.slice(0, -1)}${token.endsWith('A') ? 'B' : 'A'}` })).status, 400);
  assert.equal((await h.post('marketing-unsubscribe', { token: `${token.slice(0, -1)}ა` })).status, 400, 'სხვა ანბანის სიმბოლო სერვერის შეცდომას არ იწვევს');
  assert.equal((await h.post('marketing-unsubscribe', { token })).status, 200);
  assert.deepEqual([(await read()).email.granted, (await read()).promotional.granted], [false, true]);
  assert.equal((await h.ConsentRecord.findOne({ user: buyer.user._id }).sort('-at')).source, 'unsubscribe_link');
});

const abandon = async (buyer, hours) => {
  await h.put('cart-save', { items: [line(a, 2)] }, as(buyer));
  await h.User.updateOne({ _id: buyer.user._id }, { $set: { cartUpdatedAt: new Date(Date.now() - hours * 3600000) } });
};
test('მიტოვებული კალათა: აღმოჩენა, შეხსენების ლიმიტი, თანხმობა, შეკვეთის შემდეგ აღდგენილია', async () => {
  const [yes, no] = [await h.makeBuyer(), await h.makeBuyer()];
  await agree(yes, 'inApp', 'promotional');
  await abandon(yes, 5);
  await abandon(no, 5);
  assert.deepEqual(await carts.detectAbandoned(), { closed: 0, detected: 2, reminded: 0 });
  await carts.detectAbandoned();
  assert.equal(await h.NotificationDelivery.countDocuments({ event: 'cart.reminder' }), 0, 'ავტომატიზაცია ნაგულისხმევად გამორთულია');
  await settings({ abandonedCart: true, inAppEnabled: true, maxReminders: 2 });
  assert.equal((await carts.detectAbandoned()).reminded, 1);
  assert.equal((await carts.detectAbandoned()).reminded, 0, 'ინტერვალი');
  await outbox.processOutbox();
  const inbox = (await h.get('notification-list', as(yes))).data;
  assert.deepEqual([inbox.items[0].event, inbox.items[0].body.includes('200.00'), (await h.get('notification-list', as(no))).data.total], ['cart.reminder', true, 0]);
  assert.equal((await h.post('order-create', orderBody([line(a, 2)]), as(yes))).status, 201);
  await h.put('cart-save', { items: [] }, as(no));
  assert.equal((await carts.detectAbandoned()).closed, 2);
  const summary = (await h.get('marketing-cart-list', as())).data.summary;
  assert.deepEqual([summary.recovered, summary.recoveredAfterReminder, summary.open], [1, 1, 0]);
});

test('შეხსენება პროდუქტზე: თანხმობა, დუბლიკატი, ვალიდური გადასვლა, მფლობელობა', async () => {
  await settings({ backInStock: true, priceDrop: true, inAppEnabled: true, priceDropPercent: 10 });
  const [buyer, other] = [await h.makeBuyer(), await h.makeBuyer()];
  const p = await h.makeProduct({ price: 50, stockQuantity: 0, inStock: false });
  const create = (kind, consent, who = buyer, product = p) => h.post('product-alert-create', { productId: String(product._id), kind, consent }, as(who));
  assert.equal((await create('back_in_stock')).data.code, 'CONSENT_REQUIRED');
  const { data: alert } = await create('back_in_stock', { inApp: true });
  assert.equal((await create('back_in_stock', {})).data._id, alert._id, 'განმეორება იმავეს აბრუნებს');
  assert.equal((await create('back_in_stock', { inApp: true }, buyer, a)).data.code, 'ALREADY_AVAILABLE');
  await create('price_drop', {});
  assert.equal((await h.del(`product-alert-delete/${alert._id}`, as(other))).status, 404);
  assert.deepEqual([(await alerts.processAlerts()).notified, (await h.get('product-alert-list', as(buyer))).data.items.length], [0, 2]);
  await h.Product.updateOne({ _id: p._id }, { $set: { stockQuantity: 3, inStock: true, price: 46 } });
  assert.equal((await alerts.processAlerts()).notified, 1, '8% ზღვარზე ნაკლებია');
  await h.Product.updateOne({ _id: p._id }, { $set: { price: 45 } });
  assert.equal((await alerts.processAlerts()).notified, 1);
  assert.equal((await alerts.processAlerts()).notified, 0);
  await outbox.processOutbox();
  assert.deepEqual((await h.get('notification-list', as(buyer))).data.items.map((i) => [i.event, i.link.type]).sort(), [['product.back_in_stock', 'product'], ['product.price_drop', 'product']]);
});

test('კამპანია: მხოლოდ თანხმობით, რაოდენობის დადასტურება, ერთხელ თითოზე, პაუზა და გაუქმება, შედეგი', async () => {
  await settings({ inAppEnabled: true, batchSize: 10 });
  const seg = await h.CustomerSegment.create({ name: 'კამპანია', kind: 'manual', members: [] });
  const people = [];
  for (let i = 0; i < 12; i++) { const u = await h.makeBuyer(); if (i < 11) await agree(u, 'inApp', 'promotional'); people.push(u); }
  await h.CustomerSegment.updateOne({ _id: seg._id }, { members: people.map((u) => u.user._id) });
  const make = async (extra = {}) => (await h.post('marketing-campaign-create', { name: 'K', channel: 'in_app', audience: 'segment', segment: String(seg._id), subject: 'სიახლე', body: 'ტექსტი', link: '/shop', ...extra }, as())).data;
  assert.equal((await h.post('marketing-campaign-create', { name: 'K', subject: 'x', body: 'y', link: 'https://evil.test' }, as())).status, 400);
  const c = await make();
  const act = (id, action, body = {}, who = admin) => h.post(`marketing-campaign-${action}/${id}`, body, as(who));
  assert.deepEqual((await act(c._id, 'preview')).data, { total: 12, eligible: 11, withoutConsent: 1, issue: null });
  assert.equal((await act(c._id, 'send', { expected: 12 })).data.code, 'PREVIEW_CHANGED');
  const editor = await h.makeStaff({ permissions: ['marketing.campaigns.create', 'marketing.campaigns.update'] });
  assert.equal((await act(c._id, 'send', { expected: 11 }, editor)).status, 403);
  assert.equal((await act(c._id, 'send', { expected: 11 })).status, 200);
  assert.equal((await act(c._id, 'send', { expected: 11 })).status, 409);
  await h.waitFor(async () => (await h.CampaignRecipient.countDocuments({ campaign: c._id })) === 11);
  await Promise.all([campaigns.dispatch(), campaigns.dispatch()]);
  await outbox.processOutbox();
  await h.waitFor(async () => { await campaigns.dispatch(); return (await h.MarketingCampaign.findById(c._id)).status === 'completed'; });
  assert.equal(await h.Notification.countDocuments({ event: 'marketing.campaign' }), 11);
  await h.post('order-create', orderBody([line(b)]), as(people[0]));
  await h.Order.updateOne({ user: people[0].user._id }, { $set: { 'payment.status': 'paid' } });
  const { stats } = (await h.get(`marketing-campaign-details/${c._id}`, as())).data;
  assert.deepEqual([stats.eligible, stats.accepted, stats.skipped, stats.conversions.customers], [11, 11, 0, 1]);
  assert.equal((await h.put(`marketing-campaign-update/${c._id}`, { name: 'z', subject: 'x', body: 'y' }, as())).status, 409);
  assert.equal((await h.get('marketing-report?range=today', as())).data.items.length, 1);
  assert.equal((await h.get('marketing-report-export?range=today', as())).status, 200);

  const later = await make({ name: 'L' });
  assert.equal((await act(later._id, 'schedule', { expected: 11, scheduledAt: new Date(0) })).status, 400);
  assert.equal((await act(later._id, 'schedule', { expected: 11, scheduledAt: new Date(Date.now() + 60000) })).status, 200);
  assert.deepEqual([(await act(later._id, 'pause')).data.status, (await act(later._id, 'resume')).data.status, (await act(later._id, 'cancel')).data.status], ['paused', 'scheduled', 'cancelled']);
  await h.MarketingCampaign.updateOne({ _id: later._id }, { scheduledAt: new Date(0) });
  await campaigns.dispatch();
  assert.equal(await h.CampaignRecipient.countDocuments({ campaign: later._id }), 0);
  assert.equal((await h.del(`marketing-campaign-delete/${later._id}`, as())).status, 409);
});

test('გარე გაგზავნა ორმაგად იკეტება; კვირის ლიმიტი და თანხმობის გაუქმება გაგზავნისასაც მოწმდება', async () => {
  const buyer = await h.makeBuyer();
  await agree(buyer, 'email', 'promotional');
  const seg = await h.CustomerSegment.create({ name: 'ერთი', kind: 'manual', members: [buyer.user._id] });
  const make = async () => (await h.post('marketing-campaign-create', { name: 'E', channel: 'email', audience: 'segment', segment: String(seg._id), subject: 'სიახლე', body: '<p>ტექსტი</p><script>x</script>' }, as())).data;
  const c = await make();
  assert.ok(!c.body.includes('script'));
  const send = (id) => h.post(`marketing-campaign-send/${id}`, { expected: 1 }, as());
  await settings({ emailEnabled: true, externalDelivery: true, maxPerWeek: 1 });
  assert.equal((await send(c._id)).data.code, 'MARKETING_DELIVERY_DISABLED');
  process.env.MARKETING_DELIVERY = 'enabled';
  await settings({ externalDelivery: false });
  assert.equal((await send(c._id)).data.code, 'MARKETING_DELIVERY_DISABLED');
  await settings({ externalDelivery: true });
  h.emails.length = 0;
  assert.equal((await send(c._id)).status, 200);
  await h.waitFor(() => h.CampaignRecipient.exists({ campaign: c._id }));
  await outbox.processOutbox();
  const mail = await h.waitFor(() => h.emails.find((m) => m.includes(`To: ${buyer.user.email}`)));
  assert.match(mail, /type=marketing/);
  const second = await make();
  await send(second._id);
  const row = await h.waitFor(() => h.CampaignRecipient.findOne({ campaign: second._id }));
  assert.deepEqual([row.status, row.reason], ['skipped', 'FREQUENCY_LIMIT']);
  // რიგში ჩაყენების შემდეგ თანხმობა გაუქმდა
  await settings({ maxPerWeek: 5 });
  const { queueMarketing, USER_FIELDS } = require('../services/marketing/messages');
  await h.NotificationDelivery.deleteMany({ campaign: c._id });
  await queueMarketing({ key: 'late', event: 'marketing.campaign', user: await h.User.findById(buyer.user._id).select(USER_FIELDS).lean(), channels: ['email'], campaign: c._id });
  await h.put('marketing-consent-update', { changes: { email: false } }, as(buyer));
  await outbox.processOutbox();
  const d = await h.NotificationDelivery.findOne({ key: 'late/email' });
  assert.deepEqual([d.status, d.error], ['skipped', 'NO_CONSENT']);
});
