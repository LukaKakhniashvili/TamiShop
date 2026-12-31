/* სტაბილურობა: ფონური სამუშაოები, გაგზავნის ეტაპები, პროქსი, ვადები, სისტემის მდგომარეობა და მიგრაცია */
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const h = require('./helpers');
const mailer = require('../services/email/mailer');
const email = { result: { sent: true }, sent: [] };
// outbox-ის ჩატვირთვამდე ვერ იცვლება: helpers უკვე ტვირთავს, ამიტომ პროვაიდერს ვცვლით
const config = require('../services/email/config');
const jobs = require('../services/jobs');
const outbox = require('../services/notifications/outbox');
const { cleanup, retentionPlan } = require('../services/notifications/retention');
const { parseTrustProxy } = require('../utils/proxy');
const { clean } = require('../utils/logger');
const migration = require('../utils/migrateBusiness');
const { insertLegacyNotifications } = require('./legacyNotifications');
const { EmailError } = require('../services/email/errors');
const smtp = require('../services/email/providers/smtp');

let admin;
const as = () => ({ token: admin.token });
const saved = {};
before(async () => {
  await h.start();
  admin = await h.makeStaff();
  // რეალური გამგზავნი გზა ყალბი პროვაიდერით: ქსელს არ ეხება
  for (const k of ['EMAIL_DELIVERY', 'EMAIL_PROVIDER', 'SMTP_HOST', 'SMTP_USER', 'SMTP_PASS']) saved[k] = process.env[k];
  Object.assign(process.env, { EMAIL_DELIVERY: 'live', EMAIL_PROVIDER: 'smtp', SMTP_HOST: 'x', SMTP_USER: 'shop@example.com', SMTP_PASS: 'x' });
  smtp.send = async (m) => {
    email.sent.push(m);
    if (email.result.error) throw new EmailError(email.result.error);
    return { messageId: 'm' };
  };
});
after(async () => {
  for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  await h.stop();
});
beforeEach(() => { email.result = { sent: true }; email.sent = []; outbox.resetPauses(); });

const deliver = async (key) => {
  const { user } = await h.makeBuyer();
  await outbox.emit('customer.registered', { key, user: user._id });
  await outbox.processOutbox();
  return () => h.NotificationDelivery.findOne({ key }).lean();
};
const dueNow = (key) => h.NotificationDelivery.updateOne({ key }, { $set: { nextAttemptAt: new Date(0) } });

test('გაგზავნა: ყალბი პროვაიდერი მოქმედებს', () => assert.equal(config.isConsoleOnly(), false) || assert.ok(mailer));

test('დროებითი შეცდომა: ექსპონენციალური განმეორება, ლიმიტის შემდეგ წარუმატებელი; ხელით ცდაც შეზღუდულია', async () => {
  email.result = { error: 'EMAIL_TIMEOUT' };
  const read = await deliver('retry-1');
  let d = await read();
  assert.deepEqual([d.status, d.attempts, d.error], ['retry', 1, 'EMAIL_TIMEOUT']);
  const waits = [];
  for (let i = 0; i < 4; i++) {
    waits.push((d.nextAttemptAt - Date.now()) / 60000);
    await dueNow('retry-1');
    await outbox.processOutbox();
    d = await read();
  }
  assert.ok(waits[0] > 0.9 && waits[0] < 1.3 && waits[1] > 3.9 && waits[1] < 5 && waits[2] > 15 && waits[2] < 20, waits.join());
  assert.deepEqual([d.status, d.attempts, email.sent.length], ['failed', 5, 5]);
  await dueNow('retry-1');
  await outbox.processOutbox();
  assert.equal(email.sent.length, 5, 'საბოლოო შეცდომა თავისით აღარ მეორდება');
  for (let i = 0; i < outbox.MAX_MANUAL_RETRIES; i++) {
    assert.equal((await h.post(`notification-delivery-retry/${d._id}`, {}, as())).status, 200);
    await outbox.processOutbox();
    await h.waitFor(async () => (await read()).status === 'failed');
  }
  assert.equal((await h.post(`notification-delivery-retry/${d._id}`, {}, as())).status, 409);
});

test('მუდმივი შეცდომა მაშინვე ჩერდება; პროვაიდერის ლიმიტი მცდელობას არ ხარჯავს და არხს აჩერებს', async () => {
  email.result = { error: 'EMAIL_RECIPIENT_INVALID' };
  assert.equal((await (await deliver('perm-1'))()).status, 'failed');
  email.result = { error: 'EMAIL_RATE_LIMITED' };
  email.sent = [];
  const read = await deliver('rate-1');
  const second = await deliver('rate-2');
  assert.deepEqual([(await read()).status, (await read()).attempts, (await second()).status, email.sent.length], ['retry', 0, 'queued', 1]);
  email.result = { sent: true };
  outbox.resetPauses();
  await dueNow('rate-1');
  await outbox.processOutbox();
  assert.deepEqual([(await read()).status, (await second()).status, Boolean((await read()).sentAt)], ['sent', 'sent', true]);
});

test('გაჩერებული პროცესის დაკავებული შეტყობინება თავიდან მუშავდება, დასრულებული — არა', async () => {
  const read = await deliver('crash-1');
  assert.equal((await read()).status, 'sent');
  await h.NotificationDelivery.updateOne({ key: 'crash-1' }, { $set: { status: 'processing', lockedUntil: new Date(Date.now() + 60000), nextAttemptAt: new Date(0) } });
  await outbox.processOutbox();
  assert.equal((await read()).status, 'processing');
  await h.NotificationDelivery.updateOne({ key: 'crash-1' }, { $set: { lockedUntil: new Date(0) } });
  await outbox.processOutbox();
  assert.deepEqual([(await read()).status, email.sent.length], ['sent', 2]);
});

test('სამუშაო: ერთდროულად ერთხელ, განრიგით, შეცდომა ინახება, ვადაგასული საკეტი იხსნება', async () => {
  await h.JobState.deleteMany({});
  let runs = 0;
  const original = jobs.JOBS['order-expiry'].run;
  try {
    jobs.JOBS['order-expiry'].run = async () => { runs += 1; await new Promise((r) => setTimeout(r, 50)); return { cancelled: 2 }; };
    const results = await Promise.all([jobs.runJob('order-expiry'), jobs.runJob('order-expiry')]);
    assert.deepEqual([runs, results.filter(Boolean).length], [1, 1]);
    assert.equal(await jobs.runJob('order-expiry'), null, 'დრო ჯერ არ მოსულა');
    // სხვა პროცესს უჭირავს
    await h.JobState.updateOne({ _id: 'order-expiry' }, { $set: { lockedUntil: new Date(Date.now() + 60000), lastStartedAt: new Date(0) } });
    assert.equal(await jobs.runJob('order-expiry', { force: true }), null);
    await h.JobState.updateOne({ _id: 'order-expiry' }, { $set: { lockedUntil: new Date(0) } });
    assert.deepEqual(await jobs.runJob('order-expiry'), { cancelled: 2 });
    jobs.JOBS['order-expiry'].run = async () => { throw Object.assign(new Error('secret detail'), { code: 'ETEST' }); };
    await h.JobState.updateOne({ _id: 'order-expiry' }, { $set: { lastStartedAt: new Date(0) } });
    await jobs.runJob('order-expiry');
    const status = (await jobs.jobStatus()).find((j) => j.name === 'order-expiry');
    assert.deepEqual([status.status, status.lastError, status.failures, status.lastResult], ['failed', 'ETEST', 1, { cancelled: 2 }]);
  } finally {
    jobs.JOBS['order-expiry'].run = original;
  }
  assert.throws(() => jobs.JOBS.missing.run());
  for (const name of Object.keys(jobs.JOBS)) {
    await h.JobState.deleteMany({});
    const result = await jobs.runJob(name);
    assert.ok(result && !result.error, `${name}: ${result?.error}`);
  }
});

test('შენახვის ვადა მხოლოდ ახალ ფორმატს ეხება', async () => {
  const { user } = await h.makeBuyer();
  const legacy = await insertLegacyNotifications(user._id, 3);
  const collection = h.Notification.collection;
  await collection.updateMany({ _id: { $in: legacy.map((n) => n._id) } }, { $set: { createdAt: new Date(0) } });
  await h.Notification.create({ key: 'old-new', audience: 'customer', user: user._id, event: 'customer.registered', title: 'x', createdAt: new Date(0) });
  const plan = await retentionPlan();
  assert.deepEqual([plan.expired, plan.legacy], [1, 3]);
  assert.deepEqual(await cleanup(), { deleted: 1 });
  assert.equal(await collection.countDocuments({ recipient: user._id }), 3);
  await collection.deleteMany({ recipient: user._id });
});

test('TRUST_PROXY: მნიშვნელობების შემოწმება და მისამართის გაყალბება', async () => {
  assert.deepEqual(['', '0', 'false', '1', '2'].map((v) => parseTrustProxy(v).value), [false, false, false, 1, 2]);
  assert.deepEqual(parseTrustProxy('loopback, 10.0.0.0/8').value, ['loopback', '10.0.0.0/8']);
  for (const bad of ['true', '*', '99', '10.0.0.0/99', '0.0.0.0/0', 'abc']) assert.deepEqual([parseTrustProxy(bad).value, Boolean(parseTrustProxy(bad).error)], [false, true], bad);
  const ipWith = async (value, forwarded) => {
    const app = express();
    app.set('trust proxy', parseTrustProxy(value).value);
    app.get('/', (req, res) => res.send(req.ip));
    const server = await new Promise((r) => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
    const text = await (await fetch(`http://127.0.0.1:${server.address().port}`, { headers: { 'X-Forwarded-For': forwarded } })).text();
    server.closeAllConnections();
    server.close();
    return text;
  };
  // კლიენტმა 6.6.6.6 მიაწერა; პროქსიმ ნამდვილი 203.0.113.9 დაამატა მარჯვნიდან
  assert.equal(await ipWith('', '6.6.6.6, 203.0.113.9'), '127.0.0.1');
  assert.equal(await ipWith('1', '6.6.6.6, 203.0.113.9'), '203.0.113.9');
  assert.equal(await ipWith('2', '6.6.6.6, 203.0.113.9, 10.0.0.1'), '203.0.113.9');
});

test('სისტემის მდგომარეობა: მხოლოდ უფლებით, საიდუმლოს გარეშე; საჯარო health არაფერს ამხელს', async () => {
  const other = await h.makeStaff({ permissions: ['orders.view', 'settings.view'] });
  assert.equal((await h.get('system-health', other)).status, 403);
  const { status, data } = await h.get('system-health', as());
  assert.equal(status, 200);
  assert.equal(data.jobs.length, Object.keys(jobs.JOBS).length);
  assert.ok(data.database.ok && data.build.version);
  assert.ok(!/shop@example.com|test-secret|mongodb:/.test(JSON.stringify(data)));
  const health = await h.get('health?ready=1');
  assert.deepEqual([health.status, health.data], [200, { status: 'ok' }]);
  assert.match(health.headers.get('x-request-id'), /^[\w-]{8,}$/);
});

test('ლოგში საიდუმლო ველი ვერ ხვდება', () => {
  assert.deepEqual(clean({ path: '/x', password: 'p', authToken: 't', userEmail: 'e', phone: '1', ms: 3 }), { path: '/x', ms: 3 });
});

test('ვადის გარეშე და ვადაგადაცილებული შეკვეთა სიაში ჩანს და თავისით არ უქმდება', async () => {
  const product = await h.makeProduct();
  const { user } = await h.makeBuyer();
  const base = { user: user._id, customerInfo: { ...h.customer, phone: '+995555111222' }, items: [{ product: product._id, name: 'x', price: 10, quantity: 1 }], totalPrice: 10, status: 'pending', payment: { method: 'card', status: 'pending' } };
  const old = await h.Order.create({ ...base, orderNumber: 'NO-DEADLINE' });
  await h.Order.create({ ...base, orderNumber: 'FRESH', reservationExpiresAt: new Date(Date.now() + 60000) });
  await require('../services/orderPayments').expireUnpaidOrders();
  assert.equal((await h.Order.findById(old._id)).status, 'pending');
  const { data } = await h.get('order-list?stale=true', as());
  assert.deepEqual(data.orders.map((o) => o.orderNumber), ['NO-DEADLINE']);
  assert.equal((await h.get('system-health', as())).data.orders.unpaidWithoutDeadline, 1);
});

test('პარამეტრები: გაგზავნის და მარკეტინგის სექციები მოწმდება და უფლებას ითხოვს', async () => {
  const revision = async () => (await h.get('store-settings-full', as())).data.revision;
  const save = async (section, values, who = as()) => h.put(`store-settings-section-update/${section}`, { values, revision: await revision() }, who);
  assert.equal((await save('communications', { maxAttempts: 3 })).status, 200);
  assert.equal((await save('communications', { maxAttempts: 99 })).status, 400);
  assert.equal((await save('marketing', { batchSize: '' })).status, 400);
  assert.equal((await save('marketing', { priceDrop: true, maxPerWeek: 2 })).data.marketing.maxPerWeek, 2);
  const general = await h.makeStaff({ permissions: ['settings.general.update'] });
  assert.equal((await save('marketing', { externalDelivery: true }, general)).status, 403);
  const { data } = await h.get('store-settings');
  assert.ok(!JSON.stringify(data).includes('externalDelivery'), 'საჯარო პარამეტრებში შიდა სექცია არ ჩანს');
});

test('მიგრაცია: საცდელი არაფერს ცვლის; შესრულება განმეორებადია, ძველი შეტყობინება და TTL; უკან დაბრუნება', async () => {
  const quiet = { log: () => {} };
  const col = h.Notification.collection;
  const legacy = await insertLegacyNotifications((await h.makeBuyer()).user._id, 4);
  await col.createIndex({ createdAt: 1 }, { expireAfterSeconds: 31536000 });
  const dry = await migration.plan();
  assert.deepEqual([dry.blockers, dry.segments.length, Boolean(dry.ttl), dry.legacy, await h.CustomerSegment.countDocuments()], [[], 7, true, 4, 0]);
  assert.ok((await migration.verify(quiet)).length > 0);
  await migration.apply(quiet);
  assert.deepEqual(await migration.verify(quiet), []);
  await h.CustomerSegment.updateOne({ key: 'vip' }, { $set: { name: 'ჩემი VIP' }, $inc: { revision: 1 } });
  await migration.apply(quiet);
  assert.deepEqual([await h.CustomerSegment.countDocuments(), (await h.CustomerSegment.findOne({ key: 'vip' })).name], [7, 'ჩემი VIP']);
  assert.deepEqual(await col.find({ key: { $exists: false } }).sort({ _id: 1 }).toArray(), legacy);
  assert.equal((await migration.rollback(quiet)).removed, 6);
  assert.ok((await col.indexes()).some((i) => i.expireAfterSeconds));
  await col.dropIndex('createdAt_1');
});
