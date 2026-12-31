/* ეტაპი D: შეტყობინებები, შაბლონები, გაგზავნის რიგი, კლიენტის ანგარიში */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');
const { insertLegacyNotifications } = require('./legacyNotifications');
const outbox = require('../services/notifications/outbox');
const { orderBody, line } = h;

let admin;
const as = () => ({ token: admin.token });
const code = (r) => [r.status, r.data.code];
const template = 'notification-template-update';
const settings = (set) => h.StoreSettings.findOneAndUpdate({ key: 'store' }, { $set: set }, { upsert: true, setDefaultsOnInsert: true });

before(async () => {
  await h.start();
  admin = await h.makeStaff();
});
after(h.stop);

test('ერთი მოვლენა — ერთი შეტყობინება და ერთი წერილი; განმეორება დუბლიკატს არ ქმნის', async () => {
  const buyer = await h.makeBuyer();
  const p = await h.makeProduct();
  const { data: order } = await h.post('order-create', orderBody([line(p)]), buyer);
  await h.waitFor(() => h.NotificationDelivery.findOne({ order: order._id, event: 'order.confirmed', status: 'captured' }));
  const key = (await h.NotificationEvent.findOne({ order: order._id, event: 'order.confirmed' })).key;
  await outbox.emit('order.confirmed', { key, order: order._id, user: buyer.user._id });
  await h.NotificationEvent.updateOne({ key }, { $set: { status: 'pending', nextAttemptAt: new Date() } }); // დამუშავება შუაში გაწყდა და თავიდან იწყება
  await outbox.processOutbox();
  assert.deepEqual([await h.Notification.countDocuments({ user: buyer.user._id, event: 'order.confirmed' }), await h.NotificationDelivery.countDocuments({ order: order._id, event: 'order.confirmed' })], [1, 1]);
  const { data } = await h.get('notification-list', buyer);
  const n = data.items.find((x) => x.event === 'order.confirmed');
  assert.deepEqual([n.link.type, n.link.id, n.title.includes(order.orderNumber), n.titleEn.includes('received')], ['order', order._id, true, true]);
});

test('კლიენტი მხოლოდ საკუთარს ხედავს და კითხულობს', async () => {
  const [a, b] = [await h.makeBuyer(), await h.makeBuyer()];
  await outbox.emit('customer.registered', { key: 'reg-a', user: a.user._id });
  await outbox.processOutbox();
  const { data } = await h.get('notification-list', a);
  assert.deepEqual([data.items.length, data.unread, (await h.get('notification-list', b)).data.items.length], [1, 1, 0]);
  await h.post(`notification-read/${data.items[0]._id}`, {}, b);
  assert.equal((await h.get('notification-count', a)).data.unread, 1);
  await h.post(`notification-read/${data.items[0]._id}`, {}, a);
  assert.equal((await h.get('notification-count', a)).data.unread, 0);
  assert.equal((await h.get('notification-list')).status, 401);
});

test('წინა ვერსიის შეტყობინებები (key-ის გარეშე) ახალ ცენტრს არ უშლის და უცვლელი რჩება', async () => {
  const buyer = await h.makeBuyer();
  const [staffBefore, legacy] = [(await h.get('admin-notification-list', as())).data, await insertLegacyNotifications(buyer.user._id, 5)];
  const list = async (query = '') => (await h.get(`notification-list${query}`, buyer)).data;
  const first = await list();
  assert.deepEqual([first.total, first.archived, (await h.get('notification-count', buyer)).data.unread], [0, 5, 0]);
  // არქივი: მხოლოდ მიმღები ხედავს, დღევანდელ ფორმატში, შიდა ველების გარეშე
  const archive = await list('?archive=true');
  assert.deepEqual([archive.total, archive.items[0].title, archive.items[0].bodyEn, archive.items[0].event], [5, 'შეკვეთა', 'Order L-0', 'legacy']);
  assert.deepEqual(Object.keys(archive.items[0]).sort(), ['_id', 'body', 'bodyEn', 'createdAt', 'event', 'link', 'readAt', 'severity', 'title', 'titleEn']);
  assert.equal((await h.get('notification-list?archive=true', await h.makeBuyer())).data.total, 0);

  // ერთი მოვლენის პარალელური დამუშავება: ერთი შეტყობინება
  await outbox.emit('customer.registered', { key: 'reg-legacy', user: buyer.user._id });
  await Promise.all([outbox.processOutbox(), outbox.processOutbox(), outbox.processOutbox()]);
  await h.waitFor(() => h.NotificationEvent.findOne({ key: 'reg-legacy', status: 'done' }));
  const shown = await list('?unread=true');
  assert.deepEqual([shown.total, shown.unread], [1, 1]);

  assert.equal((await h.post(`notification-read/${legacy[0]._id}`, {}, buyer)).status, 404);
  assert.equal((await h.post('notification-read-all', {}, buyer)).data.unread, 0);
  const staff = await h.get('admin-notification-list', as());
  assert.deepEqual([staff.status, staff.data.items.filter((n) => !n.event).length], [200, 0]);
  assert.ok(staff.data.total <= staffBefore.total + 1);
  await h.post('admin-notification-read', {}, as());
  const collection = h.Notification.collection;
  assert.deepEqual(await collection.find({ key: { $exists: false } }).sort({ _id: 1 }).toArray(), legacy);
  await collection.deleteMany({ _id: { $in: legacy.map((n) => n._id) } });
});

test('თანამშრომლის შეტყობინება მხოლოდ შესაბამისი უფლებით ჩანს', async () => {
  const stock = await h.makeStaff({ permissions: ['inventory.view'] });
  const seller = await h.makeStaff({ permissions: ['orders.view'] });
  const list = async (s) => (await h.get('admin-notification-list', s)).data;
  assert.ok((await list(seller)).items.some((n) => n.event === 'staff.order_new'));
  assert.equal((await list(stock)).items.some((n) => n.event === 'staff.order_new'), false);
  const before = (await list(seller)).unread;
  const adminBefore = (await list(admin)).unread;
  assert.equal((await h.post('admin-notification-read', {}, seller)).data.unread, 0);
  assert.ok(before > 0);
  assert.equal((await list(admin)).unread, adminBefore); // წაკითხვა თითო თანამშრომელს თავისი აქვს
});

test('შაბლონი: უცნობი ცვლადი და გამოსახულება უარყოფილია, HTML სუფთავდება, პარალელური ცვლილება 409', async () => {
  const get = async () => (await h.get('notification-template-details?event=order.confirmed&channel=email', as())).data;
  const t = await get();
  const body = { event: 'order.confirmed', channel: 'email', subject: 'შეკვეთა {{orderNumber}}', subjectEn: 'Order {{orderNumber}}', body: '<p>{{customerName}}</p><script>alert(1)</script><p onclick="x()">ტექსტი</p>', bodyEn: '', version: t.version };
  for (const bad of ['{{password}}', '{{constructor}}', '{{ orderNumber.constructor }}']) assert.deepEqual(code(await h.put(template, { ...body, subject: bad }, as())), [400, 'PLACEHOLDER_UNKNOWN'], bad);
  assert.deepEqual(code(await h.put(template, { ...body, subject: '{{#if x}}' }, as())), [400, 'PLACEHOLDER_INVALID']);
  assert.equal((await h.put(template, { ...body, event: 'security.password_reset' }, as())).status, 404);
  const saved = await h.put(template, body, as());
  assert.equal(saved.status, 200);
  assert.doesNotMatch(saved.data.body, /script|onclick|alert/);
  assert.deepEqual(code(await h.put(template, body, as())), [409, 'TEMPLATE_CONFLICT']);
  const preview = await h.post('notification-template-preview', { ...body, language: 'en' }, as());
  assert.equal(preview.data.subject, 'Order AR-270101-0A1B2');
  assert.equal(preview.data.html.includes('{{'), false);
  const reset = await h.post('notification-template-reset', { event: 'order.confirmed', channel: 'email', version: saved.data.version }, as());
  assert.deepEqual([reset.status, reset.data.subject, reset.data.history.length], [200, t.subject, 2]);
});

test('ცვლადის მნიშვნელობა წერილში ეკრანირდება', async () => {
  const buyer = await h.makeBuyer();
  const p = await h.makeProduct();
  const { data } = await h.post('order-create', orderBody([line(p)], { customerInfo: { ...h.customer, firstName: '<img src=x onerror=alert(1)>', email: 'inject@example.com' } }), buyer);
  await h.waitFor(() => h.NotificationDelivery.findOne({ order: data._id, status: 'captured' }));
  const order = await h.Order.findById(data._id).lean();
  const { render } = require('../services/notifications/templates');
  const bodyHtml = render('<p>{{customerName}}</p>', { customerName: order.customerInfo.firstName }, { html: true });
  const { html } = require('../services/email/orderEmail').orderEmail({ order, subject: 'x', bodyHtml, url: 'http://shop.test', language: 'ka', storeName: 'Arigato' });
  assert.equal(html.includes('<img src=x'), false);
  assert.match(html, /&lt;img src=x/);
});

test('სტატუსის წერილი გამორთვადია, აუცილებელი — არა; შიდა შეტყობინება მაინც იქმნება', async () => {
  const buyer = await h.makeBuyer({ notificationPreferences: { orderUpdates: false, promotions: false } });
  const p = await h.makeProduct();
  const { data } = await h.post('order-create', orderBody([line(p)]), buyer);
  await h.put(`order-status-update/${data._id}`, { status: 'processing' }, as());
  await h.waitFor(() => h.Notification.findOne({ user: buyer.user._id, event: 'order.processing' }));
  await outbox.processOutbox();
  const events = (await h.NotificationDelivery.find({ order: data._id })).map((d) => d.event);
  assert.deepEqual(events, ['order.confirmed']);
});

test('წარუმატებელი გაგზავნა: შეზღუდული მცდელობა, შეკვეთა უცვლელია, ხელით განმეორება; მისამართი დაფარულია', async () => {
  const buyer = await h.makeBuyer();
  const p = await h.makeProduct();
  const { data } = await h.post('order-create', orderBody([line(p)]), buyer);
  await h.waitFor(() => h.NotificationDelivery.findOne({ order: data._id, status: 'captured' }));
  const mailer = require('../services/email/mailer');
  assert.equal(typeof mailer.sendEmail, 'function');
  const d = await h.NotificationDelivery.findOne({ order: data._id });
  await h.Order.collection.updateOne({ _id: d.order }, { $set: { 'customerInfo.email': '' } });
  await h.User.collection.updateOne({ _id: buyer.user._id }, { $set: { email: '' } });
  await h.NotificationDelivery.updateOne({ _id: d._id }, { $set: { status: 'queued', attempts: 0, nextAttemptAt: new Date() } });
  await outbox.processOutbox();
  const failed = await h.NotificationDelivery.findById(d._id);
  assert.deepEqual([failed.status, failed.error, (await h.Order.findById(data._id)).status], ['failed', 'RECIPIENT_MISSING', 'pending']);
  assert.ok(await h.Notification.findOne({ event: 'staff.delivery_failed' }));
  const shown = (await h.get(`notification-delivery-list?search=${data.orderNumber}`, as())).data.items[0];
  assert.deepEqual([shown.recipient, shown.data], ['b***@example.com', undefined]);
  await h.Order.collection.updateOne({ _id: d.order }, { $set: { 'customerInfo.email': 'buyer@example.com' } });
  assert.equal((await h.post(`notification-delivery-retry/${d._id}`, {}, as())).status, 200);
  await h.waitFor(() => h.NotificationDelivery.findOne({ _id: d._id, status: 'captured' }));
  assert.deepEqual(code(await h.post(`notification-delivery-retry/${d._id}`, {}, as())), [409, 'DELIVERY_NOT_FAILED']);
});

test('SMS მხოლოდ სატესტო ადაპტერით და კლიენტის თანხმობით', async () => {
  process.env.SMS_PROVIDER = 'test';
  try {
    const p = await h.makeProduct();
    const sms = async (preferences) => {
      const buyer = await h.makeBuyer({ notificationPreferences: preferences });
      const { data } = await h.post('order-create', orderBody([line(p)]), buyer);
      for (const status of ['processing', 'shipped']) await h.put(`order-status-update/${data._id}`, { status }, as());
      await h.waitFor(() => h.Notification.findOne({ user: buyer.user._id, event: 'order.shipped' }));
      await outbox.processOutbox();
      return h.NotificationDelivery.find({ order: data._id, channel: 'sms' });
    };
    assert.equal((await sms({ sms: false })).length, 0);
    const sent = await sms({ sms: true });
    assert.ok(sent.length > 0);
    assert.ok(sent.every((d) => d.status === 'captured' && /^\*\*\*\d{3}$/.test(d.recipient)));
  } finally {
    delete process.env.SMS_PROVIDER;
  }
});

test('გამორთული ცენტრი აპლიკაციის შეტყობინებას აჩერებს, წერილს — არა', async () => {
  await settings({ 'features.notifications': false });
  const buyer = await h.makeBuyer();
  const p = await h.makeProduct();
  const { data } = await h.post('order-create', orderBody([line(p)]), buyer);
  await h.waitFor(() => h.NotificationDelivery.findOne({ order: data._id, status: 'captured' }));
  assert.equal(await h.Notification.countDocuments({ user: buyer.user._id }), 0);
  await settings({ 'features.notifications': true });
});

test('ელ. ფოსტის შეცვლა: პაროლი, კოდი, დაკავებული მისამართი, მცდელობების ლიმიტი', async () => {
  const buyer = await h.makeBuyer();
  const other = await h.makeBuyer();
  const codeFor = (email) => /(\d{6})/.exec(h.emails.findLast((m) => m.includes(`To: ${email}`)).split('Subject')[1])[1];
  assert.deepEqual(code(await h.post('auth-email-change-send', { email: 'new1@example.com', password: 'wrong' }, buyer)), [400, 'PASSWORD_INVALID']);
  assert.equal((await h.post('auth-email-change-send', { email: 'new1@example.com', password: 'Passw0rd1' }, buyer)).status, 200);
  assert.deepEqual(code(await h.post('auth-email-change-send', { email: 'new1@example.com', password: 'Passw0rd1' }, buyer)), [429, 'RESEND_COOLDOWN']);
  assert.equal((await h.User.findById(buyer.user._id)).email, buyer.user.email); // კოდამდე უცვლელია
  assert.deepEqual(code(await h.post('auth-email-change-verify', { code: '000000' }, buyer)), [400, 'CODE_INVALID']);
  assert.equal((await h.post('auth-email-change-verify', { code: codeFor('new1@example.com') }, buyer)).status, 200);
  assert.equal((await h.User.findById(buyer.user._id)).email, 'new1@example.com');
  await h.waitFor(() => h.emails.find((m) => m.includes(`To: ${buyer.user.email}`)));
  assert.equal((await h.post('auth-email-change-verify', { code: codeFor('new1@example.com') }, buyer)).status, 400);
  // დაკავებული მისამართი მხოლოდ სწორი კოდის შემდეგ ირკვევა
  await h.EmailChange.deleteMany({});
  assert.equal((await h.post('auth-email-change-send', { email: other.user.email, password: 'Passw0rd1' }, buyer)).status, 200);
  assert.deepEqual(code(await h.post('auth-email-change-verify', { code: codeFor(other.user.email) }, buyer)), [409, 'EMAIL_TAKEN']);
  await h.EmailChange.deleteMany({});
  await h.post('auth-email-change-send', { email: 'new2@example.com', password: 'Passw0rd1' }, buyer);
  const right = codeFor('new2@example.com');
  const wrong = right === '111111' ? '222222' : '111111';
  for (let i = 0; i < 5; i++) await h.post('auth-email-change-verify', { code: wrong }, buyer);
  assert.deepEqual(code(await h.post('auth-email-change-verify', { code: right }, buyer)), [400, 'CODE_EXPIRED']);
});

test('მისამართები: სრული ველები, ერთი ნაგულისხმევი, სხვისი მიუწვდომელია', async () => {
  const [a, b] = [await h.makeBuyer(), await h.makeBuyer()];
  const full = { label: 'სახლი', recipient: 'ნინო', phone: '+995599000000', city: 'თბილისი', street: 'ჭავჭავაძის 1', building: '1', apartment: '2', floor: '3', postalCode: '0179', instructions: 'კოდი 5', isDefault: true };
  const list = (await h.post('address-create', full, a)).data;
  const first = list.find((x) => x.label === 'სახლი');
  assert.deepEqual([first.floor, first.instructions, first.isDefault], ['3', 'კოდი 5', true]);
  await h.post('address-create', { ...full, label: 'სამსახური' }, a);
  assert.equal((await h.get('address-list', a)).data.filter((x) => x.isDefault).length, 1);
  assert.equal((await h.put(`address-update/${first._id}`, { ...full, street: 'სხვისი' }, b)).status, 404);
  await h.del(`address-delete/${first._id}`, b);
  assert.equal((await h.get('address-list', a)).data.length, 2);
  assert.equal((await h.post('address-create', { label: 'x' }, a)).status, 400);
});

test('IDOR: სხვისი შეკვეთა, დოკუმენტი, განმეორება, გადახდა და გაუქმება 404-ია', async () => {
  const [a, b] = [await h.makeBuyer(), await h.makeBuyer()];
  const p = await h.makeProduct();
  const { data } = await h.post('order-create', orderBody([line(p)]), a);
  for (const path of [`order-details/${data._id}`, `order-document/${data._id}`, `order-reorder/${data._id}`, `payment-status/${data._id}`, `return-options/${data._id}`]) assert.equal((await h.get(path, b)).status, 404, path);
  assert.equal((await h.post(`order-cancel/${data._id}`, {}, b)).status, 404);
  assert.equal((await h.post(`payment-init/${data._id}`, {}, b)).status, 404);
  const pdf = await h.get(`order-document/${data._id}?lang=en`, a);
  assert.deepEqual([pdf.status, pdf.headers.get('content-type'), pdf.data.subarray(0, 5).toString()], [200, 'application/pdf', '%PDF-']);
});

test('განმეორებითი შეკვეთა: დღევანდელი ფასი, შემცირებული რაოდენობა, აღარ იყიდება', async () => {
  const buyer = await h.makeBuyer();
  const [same, pricier, gone] = [await h.makeProduct({ stockQuantity: 9 }), await h.makeProduct({ price: 50, stockQuantity: 9 }), await h.makeProduct()];
  const { data } = await h.post('order-create', orderBody([line(same, 2), line(pricier, 3), line(gone)]), buyer);
  await h.Product.updateOne({ _id: pricier._id }, { $set: { price: 60, stockQuantity: 5 } }); // 3 დაჯავშნილია → ხელმისაწვდომი 2
  await h.Product.updateOne({ _id: gone._id }, { $set: { isActive: false } });
  const r = (await h.get(`order-reorder/${data._id}`, buyer)).data;
  assert.deepEqual(r.items.map((i) => i.quantity), [2, 2]);
  assert.deepEqual(r.changed.map((c) => [c.oldPrice, c.price, c.requested, c.quantity]), [[50, 60, 3, 2]]);
  assert.equal(r.unavailable.length, 1);
});

test('მიმოხილვა მხოლოდ საკუთარ მონაცემს ითვლის', async () => {
  const buyer = await h.makeBuyer();
  const p = await h.makeProduct();
  await h.post('order-create', orderBody([line(p)]), buyer);
  await h.waitFor(() => h.Notification.findOne({ user: buyer.user._id }));
  const { data } = await h.get('account-overview', buyer);
  assert.deepEqual([data.orderCount, data.activeOrders, data.recentOrders.length, data.unreadNotifications, data.wishlistCount], [1, 1, 1, 1, 0]);
  assert.equal(data.recentOrders[0].idempotencyKey, undefined);
});
