/* ეტაპი B: გადახდები და შეკვეთების მართვა. ყველა გადახდა სატესტო პროვაიდერითაა */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');
const { completeSandboxSession } = require('../services/payments/sandbox');
const { expireUnpaidOrders } = require('../services/orderPayments');
const { orderBody, line } = h;

const stepUp = { password: 'Passw0rd1' };
let admin, buyer, product;
const as = () => ({ token: admin.token });
const mine = () => ({ token: buyer.token });
const code = (r) => [r.status, r.data.code];
const order = async (paymentMethod, extra = {}) => {
  const r = await h.post('order-create', orderBody([line(product)], { paymentMethod, ...extra }), mine());
  assert.equal(r.status, 201, r.data.message);
  return r.data;
};
const init = (id, bank = 'TBC') => h.post(`payment-init/${id}`, { bank }, mine());
const callback = (sessionId, bank = 'TBC') => h.post(`/api/payments/callback/${bank}`, { PaymentId: sessionId, sessionId });
const tx = (orderId) => h.PaymentTransaction.find({ order: orderId }).sort('createdAt').lean();
const saved = (id) => h.Order.findById(id).lean();
const setStatus = (id, status, extra = {}) => h.put(`order-status-update/${id}`, { status, ...extra }, as());

before(async () => {
  process.env.CARD_PAYMENTS_ENABLED = 'true';
  await h.start();
  admin = await h.makeStaff();
  buyer = await h.makeBuyer();
  product = await h.makeProduct({ price: 40, stockQuantity: 500 });
  await h.PaymentMethod.create([
    { code: 'card', name: 'ბარათი', nameEn: 'Card', isActive: true, order: 0 },
    { code: 'cod', name: 'კურიერთან', nameEn: 'Cash on delivery', isActive: true, order: 1 },
    { code: 'bank_transfer', name: 'გადარიცხვა', nameEn: 'Bank transfer', instructions: 'სატესტო ანგარიში', instructionsEn: 'Test account', isActive: true, order: 2 },
  ]);
});
after(async () => {
  delete process.env.CARD_PAYMENTS_ENABLED;
  await h.stop();
});

test('ბარათი: სესია, წარმატება, განმეორებული და უცნობი callback ერთხელ ითვლება', async () => {
  const o = await order('card', { bank: 'TBC' });
  assert.equal(o.payment.status, 'pending');
  const { data } = await init(o._id);
  assert.match(data.paymentUrl, /\/api\/payments\/sandbox\/sbx_/);
  completeSandboxSession(data.sessionId, 'approve');
  const results = await Promise.all([1, 2, 3].map(() => callback(data.sessionId)));
  assert.ok(results.every((r) => r.status === 200));
  await callback('sbx_unknown');
  const [t, ...rest] = await tx(o._id);
  assert.deepEqual([rest.length, t.status, t.expectedMinor, t.paidMinor, t.exception?.type], [0, 'paid', 4000, 4000, undefined]);
  const now = await saved(o._id);
  assert.deepEqual([now.payment.status, now.status, now.reservationExpiresAt], ['paid', 'pending', undefined]);
  assert.equal((await h.PaymentEvent.findOne({ sessionId: data.sessionId })).count, 3);
  // საიტზე ბანკის იდენტიფიკატორები არ გადის
  await new Promise((r) => setTimeout(r, 50));
  const text = JSON.stringify((await h.get(`order-details/${o._id}`, mine())).data);
  assert.equal(text.includes(data.sessionId) || text.includes('transactionId'), false);
  await h.waitFor(() => h.Notification.findOne({ event: 'payment.succeeded', user: buyer.user._id }));
  assert.equal((await init(o._id)).data.status, 'paid');
});

test('ბარათი: უარყოფა, თავიდან ცდა, ძველი სესიით დაგვიანებული გადახდა მოქმედ შეკვეთაზე', async () => {
  const o = await order('card', { bank: 'TBC' });
  const first = (await init(o._id)).data;
  completeSandboxSession(first.sessionId, 'decline');
  await h.get(`payment-status/${o._id}`, mine());
  assert.equal((await saved(o._id)).payment.status, 'failed');
  const second = (await init(o._id)).data;
  assert.notEqual(second.sessionId, first.sessionId);
  completeSandboxSession(second.sessionId, 'approve');
  await callback(second.sessionId);
  assert.equal((await saved(o._id)).payment.status, 'paid');
  // დაგვიანებული უარყოფა წარმატებულს ვერ აუქმებს
  await callback(first.sessionId);
  assert.deepEqual((await tx(o._id)).map((t) => t.status), ['failed', 'paid']);
});

test('გაუქმებულ შეკვეთაზე მისული გადახდა გამონაკლისია: შეკვეთა არ ცოცხლდება, თანამშრომელი ხედავს', async () => {
  const o = await order('card', { bank: 'TBC' });
  const { sessionId } = (await init(o._id)).data;
  await h.Order.updateOne({ _id: o._id }, { $set: { status: 'cancelled' } });
  completeSandboxSession(sessionId, 'approve');
  await callback(sessionId);
  const [t] = await tx(o._id);
  assert.deepEqual([t.status, t.exception.type, (await saved(o._id)).status, (await saved(o._id)).payment.refundRequired], ['paid', 'late_payment', 'cancelled', true]);
  await h.waitFor(() => h.Notification.findOne({ event: 'staff.payment_exception' }));
  const list = (await h.get('transaction-list?exceptions=open', as())).data;
  assert.ok(list.items.some((x) => x._id === String(t._id)));
  assert.equal((await h.post(`transaction-exception-resolve/${t._id}`, { resolution: 'დაბრუნდა ბანკიდან' }, as())).status, 200);
  assert.deepEqual(code(await h.post(`transaction-exception-resolve/${t._id}`, { resolution: 'კიდევ ერთხელ' }, as())), [409, 'EXCEPTION_CLOSED']);
});

test('თანხის ან ვალუტის შეუსაბამობა შეკვეთას არ ადასტურებს', async () => {
  const o = await order('card', { bank: 'TBC' });
  const { sessionId } = (await init(o._id)).data;
  await h.PaymentTransaction.updateOne({ order: o._id }, { $set: { expectedMinor: 9900 } });
  completeSandboxSession(sessionId, 'approve');
  await callback(sessionId);
  const [t] = await tx(o._id);
  assert.equal(t.exception.type, 'amount_mismatch');
  assert.notEqual((await saved(o._id)).payment.status, 'paid');
});

test('გადარიცხვა: დამუშავება დადასტურებამდე შეუძლებელია; დადასტურება უფლებით, მიზეზითა და პაროლით, ერთხელ', async () => {
  const o = await order('bank_transfer', { language: 'en' });
  assert.deepEqual([o.payment.status, o.payment.instructionsEn, Boolean((await saved(o._id)).reservationExpiresAt)], ['pending', 'Test account', true]);
  assert.deepEqual(code(await setStatus(o._id, 'processing')), [409, 'PAYMENT_REQUIRED']);
  const [t] = await tx(o._id);
  const confirm = (body, who = as()) => h.post(`transaction-confirm/${t._id}`, body, who);
  const viewer = await h.makeStaff({ permissions: ['transactions.view'] });
  assert.equal((await confirm({ reason: 'ამონაწერი 1', stepUp }, viewer)).status, 403);
  assert.deepEqual(code(await confirm({ stepUp })), [400, 'REASON_REQUIRED']);
  assert.deepEqual(code(await confirm({ reason: 'ამონაწერი 1' })), [403, 'STEP_UP_REQUIRED']);
  assert.equal((await tx(o._id))[0].status, 'pending');
  const results = await Promise.all([1, 2].map(() => confirm({ reason: 'ამონაწერი 1', stepUp })));
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
  assert.equal((await saved(o._id)).payment.status, 'paid');
  assert.equal((await setStatus(o._id, 'processing')).status, 200);
  const log = await h.waitFor(() => h.StaffAudit.findOne({ action: 'transaction-confirm', result: 'success' }).lean());
  assert.deepEqual([log.confirmation, /ამონაწერი 1/.test(log.details)], ['password', true]);
  // ბარათის გადახდა ხელით ვერ დადასტურდება
  const card = await order('card', { bank: 'TBC' });
  await init(card._id);
  assert.equal((await h.post(`transaction-confirm/${(await tx(card._id))[0]._id}`, { reason: 'ხელით', stepUp }, as())).status, 409);
});

test('ვადის გასვლა: შეკვეთა უქმდება, მარაგი თავისუფლდება, სტატუსი expired', async () => {
  const p = await h.makeProduct({ price: 10, stockQuantity: 3 });
  const made = (await h.post('order-create', orderBody([line(p, 2)], { paymentMethod: 'bank_transfer' }), mine())).data;
  assert.equal((await h.Product.findById(p._id)).reservedQuantity, 2);
  await h.Order.updateOne({ _id: made._id }, { $set: { reservationExpiresAt: new Date(Date.now() - 1000) } });
  await Promise.all([expireUnpaidOrders(), expireUnpaidOrders()]);
  const o = await saved(made._id);
  assert.deepEqual([o.status, o.payment.status, (await h.Product.findById(p._id)).reservedQuantity, (await tx(o._id))[0].status], ['cancelled', 'expired', 0, 'expired']);
});

test('გადახდის მეთოდები: სერვერზე გამორთული ან დაუსრულებელი ვერ ჩაირთვება; ლიმიტი და მიწოდება', async () => {
  const update = (id, body) => h.put(`payment-method-update/${id}`, body, as());
  delete process.env.CARD_PAYMENTS_ENABLED;
  await update('card', { isActive: false });
  assert.deepEqual(code(await update('card', { isActive: true })), [409, 'CARD_DISABLED_BY_SERVER']);
  const list = (await h.get('payment-method-admin-list', as())).data.items;
  assert.equal(list.find((m) => m.code === 'card').issue, 'CARD_DISABLED_BY_SERVER');
  assert.equal(/client_?secret|api_?key/i.test(JSON.stringify(list)), false);
  process.env.CARD_PAYMENTS_ENABLED = 'true';
  assert.equal((await update('card', { isActive: true })).status, 200);
  assert.deepEqual(code(await update('bank_transfer', { instructions: '' })), [409, 'INSTRUCTIONS_REQUIRED']);
  assert.equal((await update('crypto', { isActive: true })).status, 404);
  assert.equal((await update('cod', { maxAmount: 30 })).status, 200);
  const r = await h.post('order-create', orderBody([line(product)]), mine());
  assert.deepEqual([r.status, Object.keys(r.data.fields)], [400, ['paymentMethod']]);
  assert.equal((await update('cod', { maxAmount: null })).status, 200);
  assert.equal((await update('cod', { minAmount: 50, maxAmount: 10 })).status, 400);
});

test('ტრანზაქციების სია: ძებნა, ფილტრი, ექსპორტი CSV და XLSX; უფლებები', async () => {
  const { data } = await h.get('transaction-list?method=bank_transfer&limit=5', as());
  assert.ok(data.items.length && data.items.every((t) => t.method === 'bank_transfer'));
  const found = (await h.get(`transaction-list?search=${data.items[0].orderNumber}`, as())).data;
  assert.ok(found.items.every((t) => t.orderNumber === data.items[0].orderNumber));
  assert.equal((await h.get(`transaction-details/${data.items[0]._id}`, as())).data.orderInfo.orderNumber, data.items[0].orderNumber);
  const csv = await h.get('transaction-export?format=csv', as());
  assert.match(csv.data, /ტრანზაქცია/);
  const xlsx = await h.get('transaction-export?format=xlsx', as());
  assert.deepEqual([xlsx.status, xlsx.data.subarray(0, 2).toString()], [200, 'PK']);
  const manager = await h.makeStaff({ role: 'manager' });
  for (const path of ['transaction-list', 'transaction-export', 'refund-list', 'return-admin-list']) assert.equal((await h.get(path, manager)).status, 403, path);
});

test('მიწოდების მონაცემები: თანმიმდევრობა, ბმულის შემოწმება, შიდა შენიშვნა კლიენტს არ ეგზავნება', async () => {
  const o = await order('cod');
  const ship = (body) => h.put(`order-shipping-update/${o._id}`, body, as());
  assert.deepEqual(code(await ship({ status: 'in_transit' })), [409, 'INVALID_FULFILLMENT_TRANSITION']);
  await setStatus(o._id, 'processing');
  await setStatus(o._id, 'shipped');
  assert.deepEqual(code(await ship({ trackingUrl: 'javascript:alert(1)' })), [400, 'TRACKING_URL_INVALID']);
  assert.equal((await ship({ status: 'in_transit', courier: 'კურიერი', trackingNumber: 'T-1', trackingUrl: 'https://track.example/T-1', internalNote: 'შიდა საიდუმლო', customerNote: 'ხვალ' })).status, 200);
  await h.post(`order-note-create/${o._id}`, { text: 'მხოლოდ გუნდისთვის', visibility: 'internal' }, as());
  await h.post(`order-note-create/${o._id}`, { text: 'გელოდებით', visibility: 'customer' }, as());
  const view = (await h.get(`order-details/${o._id}`, mine())).data;
  assert.deepEqual([view.status, view.fulfillment.status, view.fulfillment.trackingNumber, view.fulfillment.customerNote, view.notes.map((n) => n.text)], ['shipped', 'in_transit', 'T-1', 'ხვალ', ['გელოდებით']]);
  assert.doesNotMatch(JSON.stringify(view), /საიდუმლო|გუნდისთვის/);
  assert.equal((await ship({ status: 'failed' })).status, 200);
  await h.waitFor(() => h.Notification.findOne({ event: 'staff.delivery_issue' }));
  assert.equal((await ship({ status: 'delivered' })).status, 200);
  assert.equal((await saved(o._id)).status, 'shipped'); // მიწოდება შეკვეთას თვითონ არ ასრულებს
});

test('ჯგუფური მოქმედება: თითო შეკვეთა ცალკე, სრული ანგარიშით; გაუქმება ჯგუფურად შეუძლებელია', async () => {
  const [a, b] = [await order('cod'), await order('cod')];
  const unpaid = await order('bank_transfer');
  await setStatus(b._id, 'cancelled');
  const ids = [a._id, b._id, unpaid._id];
  const { data } = await h.post('order-bulk-status', { ids, status: 'processing' }, as());
  assert.deepEqual([data.succeeded, data.failed, data.results.map((r) => r.code)], [1, 2, [undefined, 'ORDER_CANCELLED', 'PAYMENT_REQUIRED']]);
  assert.equal((await h.post('order-bulk-status', { ids, status: 'cancelled' }, as())).status, 400);
  const assignee = await h.makeStaff({ permissions: ['orders.view'] });
  const outsider = await h.makeStaff({ permissions: ['products.view'] });
  assert.equal((await h.post('order-bulk-assign', { ids: [a._id], staffId: String(outsider.user._id) }, as())).status, 400);
  assert.ok((await h.get('order-assignee-list', as())).data.some((s) => s.id === String(assignee.user._id)));
  assert.equal((await h.post('order-bulk-assign', { ids: [a._id], staffId: String(assignee.user._id) }, as())).data.succeeded, 1);
  assert.equal((await h.get(`order-list?assignee=${assignee.user._id}`, as())).data.total, 1);
  const csv = (await h.get(`order-export?ids=${a._id}`, as())).data;
  assert.ok(csv.includes(a.orderNumber) && !csv.includes(b.orderNumber));
  const manager = await h.makeStaff({ role: 'manager' });
  assert.equal((await h.post('order-bulk-status', { ids, status: 'processing' }, manager)).status, 403);
});

test('PDF: ორივე ენა, მხოლოდ მფლობელი; კლიენტის გაუქმების წესი', async () => {
  const o = await order('cod');
  for (const lang of ['ka', 'en']) {
    const r = await h.get(`order-document/${o._id}?lang=${lang}`, mine());
    assert.deepEqual([r.status, r.data.subarray(0, 5).toString()], [200, '%PDF-']);
  }
  const other = await h.makeBuyer();
  assert.equal((await h.get(`order-document/${o._id}`, other)).status, 404);
  assert.equal((await h.get(`order-admin-document/${o._id}?lang=en`, as())).status, 200);
  assert.deepEqual(code(await h.post(`order-cancel/${o._id}`, {}, mine())), [409, 'CANCELLATION_NOT_ALLOWED']);
  await h.StoreSettings.updateOne({ key: 'store' }, { $set: { 'commerce.customerCancellation': 'pending' } });
  assert.equal((await h.get(`order-details/${o._id}`, mine())).data.actions.cancel, true);
  assert.equal((await h.post(`order-cancel/${o._id}`, {}, mine())).data.cancelled, true);
  await h.StoreSettings.updateOne({ key: 'store' }, { $set: { 'commerce.customerCancellation': 'unpaid' } });
});
