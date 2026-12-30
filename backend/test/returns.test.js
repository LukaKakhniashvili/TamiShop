/* ეტაპი C: დაბრუნება, თანხის დაბრუნება და გაცვლა */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const sharp = require('sharp');
const h = require('./helpers');
const { orderBody, line } = h;

const stepUp = { password: 'Passw0rd1' };
let admin, buyer, reason, commentReason, png;
let keys = 0;
const key = () => `test-idempotency-${String(++keys).padStart(6, '0')}`;
const as = () => ({ token: admin.token });
const mine = () => ({ token: buyer.token });
const code = (r) => [r.status, r.data.code];
const stockOf = async (p) => (await h.Product.findById(p._id)).stockQuantity;
/** დასრულებული და გადახდილი შეკვეთა */
const completed = async (items, extra) => {
  const { data } = await h.post('order-create', orderBody(items, extra), mine());
  for (const status of ['processing', 'shipped', 'completed']) assert.equal((await h.put(`order-status-update/${data._id}`, { status }, as())).status, 200);
  return data;
};
const request = (id, items, extra = {}) => h.post(`return-create/${id}`, { type: 'refund', reasonId: String(reason._id), items, ...extra }, mine());
const move = (id, status, extra = {}) => h.put(`return-status-update/${id}`, { status, ...extra }, as());
const inspected = async (id, disposition = 'sellable') => {
  for (const s of ['approved', 'received']) assert.equal((await move(id, s)).status, 200);
  const { items } = (await h.get(`return-admin-details/${id}`, as())).data;
  return h.post(`return-inspect/${id}`, { items: items.map((i) => ({ line: i.line, disposition })) }, as());
};
const refund = (orderId, body, extra = {}) => h.post(`refund-create/${orderId}`, { reason: 'სატესტო დაბრუნება', idempotencyKey: key(), stepUp, ...body, ...extra }, as());
const options = async (orderId) => (await h.get(`refund-options/${orderId}`, as())).data;

before(async () => {
  await h.start();
  admin = await h.makeStaff();
  buyer = await h.makeBuyer();
  await h.StoreSettings.findOneAndUpdate({ key: 'store' }, { $set: { 'features.returns': true } }, { upsert: true, setDefaultsOnInsert: true });
  [reason, commentReason] = await h.ReturnReason.create([{ name: 'დაზიანებული', nameEn: 'Damaged' }, { name: 'სხვა', nameEn: 'Other', requiresComment: true }]);
  png = await sharp({ create: { width: 40, height: 40, channels: 3, background: 'red' } }).png().toBuffer();
});
after(h.stop);

test('უფლებამოსილება: ეტაპი, ვადა, გამონაკლისი, სხვისი შეკვეთა, რაოდენობა', async () => {
  const p = await h.makeProduct({ price: 30, stockQuantity: 20 });
  const pending = (await h.post('order-create', orderBody([line(p)]), mine())).data;
  assert.deepEqual(code(await request(pending._id, [{ line: 0, quantity: 1 }])), [409, 'RETURN_STATUS']);
  const o = await completed([line(p, 3)]);
  const { data } = await h.get(`return-options/${o._id}`, mine());
  assert.deepEqual([data.eligible, data.items[0].available, data.periodDays, data.reasons.length, data.claimed], [true, 3, 14, 2, undefined]);
  assert.deepEqual(code(await request(o._id, [{ line: 0, quantity: 4 }])), [409, 'RETURN_QUANTITY']);
  for (const items of [[], [{ line: 9, quantity: 1 }], [{ line: 0, quantity: 1.5 }], [{ line: 0, quantity: -1 }]]) assert.equal((await request(o._id, items)).status, 400);
  assert.equal((await request(o._id, [{ line: 0, quantity: 1 }], { reasonId: String(commentReason._id) })).status, 400);
  const other = await h.makeBuyer();
  assert.equal((await h.get(`return-options/${o._id}`, other)).status, 404);
  assert.equal((await h.post(`return-create/${o._id}`, { type: 'refund', reasonId: String(reason._id), items: [{ line: 0, quantity: 1 }] }, other)).status, 404);
  await h.Order.updateOne({ _id: o._id }, { $set: { 'fulfillment.deliveredAt': new Date(Date.now() - 15 * 86400000) } });
  assert.deepEqual(code(await request(o._id, [{ line: 0, quantity: 1 }])), [409, 'RETURN_EXPIRED']);
  await h.Order.updateOne({ _id: o._id }, { $set: { 'fulfillment.deliveredAt': new Date() } });
  await h.StoreSettings.updateOne({ key: 'store' }, { $set: { 'returns.excludedProducts': [p._id] } });
  assert.deepEqual(code(await request(o._id, [{ line: 0, quantity: 1 }])), [409, 'RETURN_NOTHING_LEFT']);
  await h.StoreSettings.updateOne({ key: 'store' }, { $set: { 'returns.excludedProducts': [] } });
});

test('ერთი და იგივე ცალი ორ მოთხოვნაში ვერ მოხვდება; უარყოფის შემდეგ ისევ ხელმისაწვდომია', async () => {
  const p = await h.makeProduct({ price: 30, stockQuantity: 20 });
  const o = await completed([line(p, 2)]);
  const results = await Promise.all([1, 2, 3].map(() => request(o._id, [{ line: 0, quantity: 2 }])));
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 409, 409]);
  const { _id } = results.find((r) => r.status === 201).data;
  assert.equal((await h.Order.findById(o._id)).returnStatus, 'requested');
  assert.deepEqual(code(await move(_id, 'rejected')), [400, 'REASON_REQUIRED']);
  assert.equal((await move(_id, 'rejected', { reason: 'ნახმარია' })).status, 200);
  assert.equal((await h.get(`return-details/${_id}`, mine())).data.statusHistory.at(-1).reason, 'ნახმარია');
  assert.deepEqual(code(await move(_id, 'approved')), [409, 'INVALID_RETURN_TRANSITION']);
  assert.equal((await request(o._id, [{ line: 0, quantity: 1 }])).status, 201);
});

test('სრული გზა: დამტკიცება მარაგს არ ცვლის, შემოწმება ერთხელ აბრუნებს, თანხა ცალკე და ზუსტი', async () => {
  const p = await h.makeProduct({ price: 33.33, stockQuantity: 10 });
  const o = await completed([line(p, 3)]);
  assert.equal(await stockOf(p), 7);
  const r = (await request(o._id, [{ line: 0, quantity: 2 }])).data;
  await move(r._id, 'approved');
  assert.deepEqual([await stockOf(p), (await h.Order.findById(o._id)).payment.status], [7, 'paid']);
  const early = await options(o._id);
  assert.deepEqual(code(await refund(o._id, { transactionId: early.transactions[0].id, returnId: r._id, items: [{ line: 0, quantity: 2 }] })), [409, 'RETURN_NOT_INSPECTED']);
  await move(r._id, 'received');
  const inspect = () => h.post(`return-inspect/${r._id}`, { items: [{ line: 0, disposition: 'sellable' }] }, as());
  assert.deepEqual(code(await h.post(`return-inspect/${r._id}`, { items: [] }, as())), [400, 'DISPOSITION_REQUIRED']);
  const twice = await Promise.all([inspect(), inspect()]);
  assert.deepEqual(twice.map((x) => x.status).sort(), [200, 409]);
  assert.equal(await stockOf(p), 9);
  assert.equal((await h.InventoryMovement.countDocuments({ order: o._id, type: 'return' })), 1);

  const { transactions } = await options(o._id);
  const body = { transactionId: transactions[0].id, returnId: r._id, items: [{ line: 0, quantity: 2 }] };
  assert.deepEqual(code(await h.post(`refund-create/${o._id}`, { ...body, reason: 'მიზეზი', idempotencyKey: key() }, as())), [403, 'STEP_UP_REQUIRED']);
  const same = key();
  const made = await Promise.all([1, 2].map(() => refund(o._id, body, { idempotencyKey: same })));
  assert.deepEqual([made.map((x) => x.status).sort(), new Set(made.map((x) => x.data._id)).size], [[200, 201], 1]);
  const f = made[0].data;
  assert.deepEqual([f.amount, f.channel, f.status], [66.66, 'manual', 'pending']);
  assert.equal((await h.get(`return-admin-details/${r._id}`, as())).data.status, 'refund_pending');
  assert.equal((await h.Order.findById(o._id)).payment.status, 'paid'); // შექმნა ჯერ დაბრუნება არ არის
  assert.deepEqual(code(await h.post(`refund-confirm/${f._id}`, { stepUp }, as())), [400, 'REFERENCE_REQUIRED']);
  const confirms = await Promise.all([1, 2].map(() => h.post(`refund-confirm/${f._id}`, { reference: 'BANK-1', stepUp }, as())));
  assert.deepEqual(confirms.map((x) => x.status).sort(), [200, 409]);
  const saved = await h.Order.findById(o._id);
  assert.deepEqual([saved.payment.status, saved.refundedTotal, saved.returnStatus], ['partially_refunded', 66.66, 'partially_returned']);
  assert.equal((await h.ReturnRequest.findById(r._id)).status, 'completed');
  assert.equal(await stockOf(p), 9); // თანხის დაბრუნება მარაგს აღარ ცვლის
  await h.waitFor(() => h.Notification.findOne({ event: 'refund.completed', user: buyer.user._id }));
});

test('დაზიანებული საქონელი გასაყიდ მარაგს არ ემატება; მარაგის უფლება ცალკეა', async () => {
  const p = await h.makeProduct({ price: 30, stockQuantity: 5 });
  const o = await completed([line(p, 1)]);
  const r = (await request(o._id, [{ line: 0, quantity: 1 }])).data;
  for (const s of ['approved', 'received']) await move(r._id, s);
  const receiver = await h.makeStaff({ permissions: ['returns.receive'] });
  assert.equal((await h.post(`return-inspect/${r._id}`, { items: [{ line: 0, disposition: 'sellable' }] }, receiver)).status, 403);
  assert.equal((await h.post(`return-inspect/${r._id}`, { items: [{ line: 0, disposition: 'damaged' }] }, receiver)).status, 200);
  assert.equal(await stockOf(p), 4);
  assert.deepEqual(code(await move(r._id, 'completed')), [400, 'REASON_REQUIRED']); // თანხის გარეშე დახურვა ახსნას ითხოვს
  assert.equal((await move(r._id, 'completed', { reason: 'შეთანხმებით' })).status, 200);
});

test('დაბრუნება მიღებულ თანხას ვერ გადააჭარბებს — პარალელურადაც; ხაზი, მიწოდება და ფასდაკლება', async () => {
  const p = await h.makeProduct({ price: 50, stockQuantity: 50 });
  await h.PromoCode.create({ code: 'TEN', type: 'percent', value: 10 });
  const o = await completed([line(p, 2)], { promoCode: 'TEN' }); // 100 - 10 = 90
  const { transactions, items } = await options(o._id);
  assert.deepEqual([transactions[0].refundable, items[0].units], [90, [45, 45]]);
  const id = transactions[0].id;
  assert.deepEqual(code(await refund(o._id, { transactionId: id, other: 90.01 })), [409, 'REFUND_EXCEEDS']);
  assert.deepEqual(code(await refund(o._id, { transactionId: id, delivery: 1 })), [409, 'REFUND_DELIVERY']);
  for (const other of [-5, 1.001, 'abc']) assert.equal((await refund(o._id, { transactionId: id, other })).status, 400);
  const many = await Promise.all(Array.from({ length: 5 }, () => refund(o._id, { transactionId: id, other: 40 })));
  assert.deepEqual(many.map((r) => r.status).sort(), [201, 201, 409, 409, 409]);
  const [first, second] = many.filter((r) => r.status === 201).map((r) => r.data);
  assert.equal((await h.post(`refund-cancel/${first._id}`, { reason: 'შეცდომით' }, as())).data.status, 'cancelled');
  assert.equal((await options(o._id)).transactions[0].refundable, 50);
  await h.post(`refund-confirm/${second._id}`, { reference: 'R', stepUp }, as());
  await refund(o._id, { transactionId: id, other: 50 }).then((r) => h.post(`refund-confirm/${r.data._id}`, { reference: 'R2', stepUp }, as()));
  assert.equal((await h.Order.findById(o._id)).payment.status, 'refunded');
  assert.deepEqual(code(await refund(o._id, { transactionId: id, other: 1 })), [409, 'REFUND_EXCEEDS']);
});

test('გაცვლა: სხვაობა, ახალი შეკვეთა, კრედიტი მეორედ არ გამოიყენება; გაუქმება კრედიტს აბრუნებს', async () => {
  const [p, dearer] = [await h.makeProduct({ price: 40, stockQuantity: 10 }), await h.makeProduct({ price: 70, stockQuantity: 10 })];
  const o = await completed([line(p, 1)]);
  const r = (await request(o._id, [{ line: 0, quantity: 1 }], { type: 'exchange' })).data;
  await inspected(r._id);
  const items = [line(dearer)];
  assert.deepEqual((({ credit, total, difference }) => ({ credit, total, difference }))((await h.post(`return-exchange-quote/${r._id}`, { items }, as())).data), { credit: 40, total: 70, difference: 30 });
  const create = (extra) => h.post(`return-exchange-create/${r._id}`, { items, paymentMethod: 'cod', stepUp, ...extra }, as());
  assert.deepEqual(code(await create({ expectedDifference: 10 })), [409, 'PRICE_CHANGED']);
  assert.deepEqual(code(await create({ stepUp: undefined })), [403, 'STEP_UP_REQUIRED']);
  const results = await Promise.all([create({ expectedDifference: 30 }), create({ expectedDifference: 30 })]);
  assert.deepEqual(results.map((x) => x.status).sort(), [201, 409]);
  const replacement = await h.Order.findOne({ 'exchangeOf.returnNumber': r.number });
  assert.deepEqual([replacement.totalPrice, replacement.discounts.exchange, replacement.delivery.cost, replacement.payment.status, String(replacement.user)], [30, 40, 0, 'pay_on_delivery', String(buyer.user._id)]);
  assert.deepEqual([(await h.ReturnRequest.findById(r._id)).status, (await options(o._id)).transactions[0].refundable, (await h.Order.countDocuments({ 'exchangeOf.returnNumber': r.number }))], ['completed', 0, 1]);
  assert.deepEqual([(await h.Product.findById(dearer._id)).reservedQuantity, (await h.get(`order-details/${replacement._id}`, mine())).data.actions.cancel], [1, false]);
  assert.equal((await h.put(`order-status-update/${replacement._id}`, { status: 'cancelled' }, as())).status, 200);
  assert.equal((await options(o._id)).transactions[0].refundable, 40);
});

test('იაფზე გაცვლა: სხვაობა თანხით ბრუნდება და მოთხოვნა მანამდე ღიაა', async () => {
  const [p, cheaper] = [await h.makeProduct({ price: 40, stockQuantity: 10 }), await h.makeProduct({ price: 25, stockQuantity: 10 })];
  const o = await completed([line(p, 1)]);
  const r = (await request(o._id, [{ line: 0, quantity: 1 }], { type: 'exchange' })).data;
  await inspected(r._id);
  const made = await h.post(`return-exchange-create/${r._id}`, { items: [line(cheaper)], stepUp }, as());
  assert.deepEqual([made.status, made.data.status, made.data.exchange.difference], [201, 'inspected', -15]);
  const replacement = await h.Order.findOne({ 'exchangeOf.returnNumber': r.number });
  assert.deepEqual([replacement.totalPrice, replacement.payment.method, replacement.payment.status], [0, 'exchange', 'paid']);
  const { transactions } = await options(o._id);
  assert.equal(transactions[0].refundable, 15);
  const f = (await refund(o._id, { transactionId: transactions[0].id, returnId: r._id, other: 15 })).data;
  await h.post(`refund-confirm/${f._id}`, { reference: 'X', stepUp }, as());
  assert.equal((await h.ReturnRequest.findById(r._id)).status, 'completed');
  for (const s of ['processing', 'shipped', 'completed']) assert.equal((await h.put(`order-status-update/${replacement._id}`, { status: s }, as())).status, 200, s);
});

test('სურათები პირადია: მხოლოდ მფლობელი და returns.view; საჯარო მისამართი უარყოფილია; SVG არ მიიღება', async () => {
  const p = await h.makeProduct({ price: 30, stockQuantity: 5 });
  const o = await completed([line(p, 1)]);
  const upload = (raw, opts = mine()) => h.post('return-image-upload', undefined, { ...opts, raw, headers: { 'Content-Type': 'image/png' } });
  assert.equal((await upload(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>1</script></svg>'))).status, 400);
  const { id } = (await upload(png)).data;
  const other = await h.makeBuyer();
  assert.equal((await h.post(`return-create/${o._id}`, { type: 'refund', reasonId: String(reason._id), items: [{ line: 0, quantity: 1 }], images: [(await upload(png, other)).data.id] }, mine())).status, 400); // სხვისი სურათი
  assert.equal((await h.get(`return-admin-image/${id}`, as())).status, 404); // ჯერ მიუმაგრებელია
  assert.equal((await request(o._id, [{ line: 0, quantity: 1 }], { images: [id] })).status, 201);
  assert.equal((await h.get(`image/${id}`)).status, 404);
  const own = await h.get(`return-image/${id}`, mine());
  assert.deepEqual([own.status, own.headers.get('cache-control')], [200, 'private, max-age=300']);
  assert.equal((await h.get(`return-image/${id}`, other)).status, 404);
  assert.equal((await h.get(`return-admin-image/${id}`, as())).status, 200);
  assert.equal((await h.get(`return-admin-image/${id}`, await h.makeStaff({ permissions: ['orders.view'] }))).status, 403);
  assert.equal((await h.get('media-list', as())).data.items.some((i) => i._id === id), false);
});

test('კლიენტი აუქმებს მიღებამდე; გამორთული მოდული ახალ მოთხოვნას აჩერებს; პირადი შენიშვნა არ ჩანს', async () => {
  const p = await h.makeProduct({ price: 30, stockQuantity: 9 });
  const o = await completed([line(p, 2)]);
  const r = (await request(o._id, [{ line: 0, quantity: 1 }])).data;
  await h.post(`return-note-create/${r._id}`, { text: 'შიდა ჩანაწერი', visibility: 'internal' }, as());
  assert.doesNotMatch(JSON.stringify((await h.get(`return-details/${r._id}`, mine())).data), /შიდა ჩანაწერი/);
  const other = await h.makeBuyer();
  assert.equal((await h.post(`return-cancel/${r._id}`, {}, other)).status, 404);
  assert.equal((await h.post(`return-cancel/${r._id}`, {}, mine())).data.status, 'cancelled');
  await h.StoreSettings.updateOne({ key: 'store' }, { $set: { 'features.returns': false } });
  assert.deepEqual(code(await request(o._id, [{ line: 0, quantity: 1 }])), [403, 'FEATURE_DISABLED']);
  assert.equal((await h.get(`return-details/${r._id}`, mine())).status, 200); // არსებული მოთხოვნა ისევ იკითხება
  await h.StoreSettings.updateOne({ key: 'store' }, { $set: { 'features.returns': true } });
});
