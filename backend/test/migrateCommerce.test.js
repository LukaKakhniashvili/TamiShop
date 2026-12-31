const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const h = require('./helpers');
const { invalidate } = require('../utils/configCache');
const { confirmWriteTarget } = require('../utils/dbTarget');
const { insertLegacyNotifications } = require('./legacyNotifications');
const { REGIONS, plan, print, apply, verify } = require('../utils/migrateCommerce');
const { GEORGIAN_CITIES } = require('../constants/checkout');
const { orderBody, line } = h;

const quiet = { log: () => {} };
const NEW = ['delivery_locations', 'delivery_methods', 'payment_methods', 'pages', 'page_revisions', 'faq_items', 'return_reasons', 'payment_transactions', 'staff_audit'];
const raw = (name) => mongoose.connection.collection(name);
const dump = async (skip = []) => {
  const names = (await mongoose.connection.db.listCollections().toArray()).map((c) => c.name).filter((n) => !skip.includes(n)).sort();
  return JSON.stringify(await Promise.all(names.map(async (n) => [n, await raw(n).find().sort({ _id: 1 }).toArray()])));
};
let buyer, product;
before(h.start);
after(h.stop);
beforeEach(async () => {
  await Promise.all(Object.values(mongoose.models).map((m) => raw(m.collection.name).deleteMany({ key: { $nin: ['admin', 'manager'] } })));
  invalidate();
  buyer = await h.makeBuyer();
  product = await h.makeProduct({ price: 100, stockQuantity: 10 });
  await h.StoreSettings.create({ key: 'store', pages: { terms: '<p>ჩვენი წესები</p>', termsEn: '<p>Our terms</p>' }, faq: [{ question: 'როდის მოვა?', answer: 'მალე' }], deliveryMethods: [{ id: 'standard', label: 'სტანდარტული', labelEn: 'Standard', cost: 7, freeFrom: 150, minDays: 2, maxDays: 6, estimate: '2-6 დღე' }, { id: 'express', label: 'ექსპრესი', cost: 12, minDays: 1, maxDays: 1, isActive: false }] });
});

test('ყველა ქალაქს ზუსტად ერთი რეგიონი აქვს', () => {
  const all = REGIONS.flatMap((r) => r.cities);
  assert.equal(new Set(all).size, all.length);
  assert.deepEqual([...all].sort(), GEORGIAN_CITIES.map((c) => c.latin).sort());
});

test('საცდელი გაშვება არაფერს წერს', async () => {
  const before = await dump();
  const report = await plan();
  const lines = [];
  print(report, (l) => lines.push(l));
  assert.deepEqual([report.blockers, report.steps[0].docs.length], [[], 1 + REGIONS.length + GEORGIAN_CITIES.length]);
  assert.match(lines.join('\n'), /მონახაზია და საიტზე არ ჩანს: about, delivery/);
  assert.equal(await dump(), before);
  assert.ok((await verify(quiet)).length > 0);
});

test('შესრულება: მაღაზია იგივეს აჩვენებს, არსებული მონაცემი უცვლელია, განმეორება უსაფრთხოა', async () => {
  await h.post('order-create', orderBody([line(product)]), buyer);
  await require('../services/notifications/outbox').processOutbox();
  const shop = async () => {
    invalidate();
    const quote = await h.post('cart-quote', { items: [line(product)], address: { city: 'გორი' }, deliveryMethod: 'standard' });
    const page = (await h.get('store-page/terms')).data;
    return { delivery: quote.data.deliveryOptions?.map((m) => [m.id, m.cost, m.available]), total: quote.data.total, methods: (await h.get('order-checkout-options')).data.paymentMethods.map((m) => m.id), page: [page.title, page.content, page.contentEn], faq: (await h.get('store-page/faq')).data.faq.map((f) => f.question) };
  };
  const [shopBefore, dataBefore] = [await shop(), await dump(NEW)];
  await apply(quiet);
  assert.deepEqual(await verify(quiet), []);
  assert.equal(await dump(NEW), dataBefore);
  assert.deepEqual(await shop(), shopBefore);
  assert.deepEqual((await h.Page.find().sort('order')).map((p) => [p.slug, p.status]).filter((p) => p[1] === 'published'), [['terms', 'published']]);
  const after = await dump();
  await apply(quiet);
  assert.equal(await dump(), after);
});

test('შეცვლილი კონფიგურაცია აღარ გადაიწერება; პარალელური გაშვება დუბლიკატს არ ქმნის', async () => {
  const results = await Promise.allSettled([apply(quiet), apply(quiet)]);
  assert.ok(results.some((r) => r.status === 'fulfilled'));
  assert.deepEqual([await h.Location.countDocuments(), await h.ReturnReason.countDocuments(), await h.FaqItem.countDocuments(), await h.StaffAudit.countDocuments({ action: 'commerce-migrate' })], [1 + REGIONS.length + GEORGIAN_CITIES.length, 5, 1, 1]);
  await h.DeliveryMethod.updateOne({ code: 'standard' }, { $set: { fee: 9 } });
  await h.ReturnReason.deleteOne({ requiresComment: false });
  await apply(quiet);
  assert.deepEqual([(await h.DeliveryMethod.findOne({ code: 'standard' })).fee, await h.ReturnReason.countDocuments()], [9, 4]);
});

test('გადახდის ჩანაწერი მხოლოდ სურვილისამებრ, მხოლოდ გადახდილზე და შეკვეთის მონაცემით', async () => {
  const now = new Date();
  const base = { user: buyer.user._id, customerInfo: h.customer, items: [{ product: product._id, name: 'x', price: 100, quantity: 1 }], itemsPrice: 100, totalPrice: 100, createdAt: now, updatedAt: now };
  await raw('orders').insertMany([{ ...base, orderNumber: 'OLD-1', status: 'completed', payment: { method: 'cod', status: 'paid', paidAt: now } }, { ...base, orderNumber: 'OLD-2', status: 'pending', payment: { method: 'cod', status: 'pay_on_delivery' } }]);
  await apply(quiet);
  assert.equal(await h.PaymentTransaction.countDocuments(), 0);
  await apply({ ...quiet, transactions: true });
  const [t, ...rest] = await h.PaymentTransaction.find().lean();
  assert.deepEqual([rest.length, t.orderNumber, t.origin, t.paidMinor, t.paidAt.getTime()], [0, 'OLD-1', 'migration', 10000, now.getTime()]);
});

test('არასწორი მონაცემი ყველაფერს აჩერებს; ბაზის სახელი დასადასტურებელია', async () => {
  await raw('storesettings').updateOne({ key: 'store' }, { $set: { 'deliveryMethods.0.id': 'BAD ID' } });
  const before = await dump(['staff_audit']);
  await assert.rejects(apply(quiet), /ბაზა უცვლელია/);
  assert.equal(await dump(['staff_audit']), before);
  const connection = (name) => ({ db: { databaseName: name }, host: 'x' });
  assert.throws(() => confirmWriteTarget(connection('tamishop_dev'), [], { authorizedDb: 'tamishop_dev' }), /confirm-db/);
  assert.throws(() => confirmWriteTarget(connection('tamishop'), ['--confirm-db=tamishop'], { authorizedDb: 'tamishop_dev' }), /აკრძალულია/);
});

test('წინა ვერსიის შეტყობინებები (key-ის გარეშე) მიგრაციას არ აჩერებს და უცვლელი რჩება', async () => {
  const Notification = h.Notification;
  await raw('notifications').dropIndex('key_1');
  const legacy = await insertLegacyNotifications(buyer.user._id, 254);
  await raw('notifications').createIndex({ createdAt: 1 }, { expireAfterSeconds: 365 * 86400 }); // წინა რელიზის ინდექსი
  const lines = [];
  const before = await dump();
  const report = await plan();
  print(report, (l) => lines.push(l));
  assert.equal(await dump(), before);
  assert.deepEqual([report.blockers, report.indexes.missing], [[], ['notifications.key_1']]);
  assert.match(lines.join('\n'), /254 ძველი სტრუქტურის ჩანაწერი უცვლელი რჩება[^]*createdAt_1[^]*წაშლის/);
  assert.ok(!(await raw('notifications').indexes()).some((i) => i.name === 'key_1'), 'საცდელი გაშვება ინდექსს არ ქმნის');

  await apply(quiet);
  await apply(quiet);
  assert.deepEqual(await verify(quiet), []);
  assert.deepEqual(await raw('notifications').find().sort({ _id: 1 }).toArray(), legacy);
  const fresh = { key: 'x:customer', audience: 'customer', user: buyer.user._id, event: 'order.confirmed', title: 'x' };
  await Notification.create(fresh);
  await assert.rejects(Notification.create(fresh), { code: 11000 });
  await assert.rejects(Notification.create({ ...fresh, key: undefined }), /key/);
  const plan_ = JSON.stringify((await raw('notifications').find({ key: 'x:customer' }).explain()).queryPlanner.winningPlan);
  assert.ok(plan_.includes('key_1') && !plan_.includes('COLLSCAN'), plan_);
});

test('ინდექსის კონფლიქტი წინასწარ ჩანს და ბაზა უცვლელი რჩება', async () => {
  const { checkIndexes } = require('../utils/indexPreflight');
  const col = raw('notifications');
  const restore = async () => {
    await col.dropIndex('key_1').catch(() => {});
    await h.Notification.createIndexes();
  };
  const stopped = async (pattern) => {
    const before = await dump();
    const indexes = JSON.stringify(await col.indexes());
    assert.match((await plan()).blockers.join('\n'), pattern);
    await assert.rejects(apply(quiet), /ბაზა უცვლელია/);
    assert.deepEqual([await dump(), JSON.stringify(await col.indexes())], [before, indexes]);
  };
  try {
    await col.dropIndex('key_1');
    await col.insertMany([{ key: 'same' }, { key: 'same' }, { key: 'other' }]);
    await stopped(/notifications: უნიკალური ინდექსი „key_1" ვერ შეიქმნება - 2 ჩანაწერში 1 მნიშვნელობა მეორდება/);
    await col.deleteMany({});
    await col.createIndex({ key: 1 }, { unique: true });
    await stopped(/„key_1" სხვა პარამეტრებით უკვე არსებობს/);
    await col.dropIndex('key_1');
    await col.createIndex({ key: 1 }, { unique: true, partialFilterExpression: { key: { $gt: '' } }, name: 'custom' });
    await stopped(/სხვა სახელით უკვე არსებობს: „custom"/);
    await col.dropIndex('custom');
  } finally {
    await restore();
  }

  // ჩვეულებრივი, sparse და შედგენილი უნიკალური ინდექსი: შემოწმება იმავეს ამბობს, რასაც MongoDB
  const { connection } = mongoose;
  const schema = new mongoose.Schema({ a: String, b: String }, { autoIndex: false, autoCreate: false });
  const cases = [
    [{ a: 1 }, { unique: true }, [{ b: '1' }, { a: null }], 1],
    [{ a: 1 }, { unique: true, sparse: true }, [{ b: '1' }, { b: '2' }], 0],
    [{ a: 1 }, { unique: true, sparse: true }, [{ a: null }, { a: null }], 1],
    [{ a: 1, b: 1 }, { unique: true }, [{ a: 'x', b: '1' }, { a: 'x', b: '2' }], 0],
    [{ a: 1, b: 1 }, { unique: true }, [{ a: 'x' }, { a: 'x', b: null }], 1],
  ];
  for (const [i, [keys, options, docs, expected]] of cases.entries()) {
    const Model = connection.model(`IndexCase${i}`, schema.clone().index(keys, options), `index_case_${i}`);
    assert.deepEqual((await checkIndexes([Model])).problems, []);
    await Model.collection.insertMany(docs);
    assert.equal((await checkIndexes([Model])).problems.length, expected, `შემთხვევა ${i}`);
    assert.equal(await Model.createIndexes().then(() => 0, () => 1), expected, `MongoDB, შემთხვევა ${i}`);
    await Model.collection.drop();
    connection.deleteModel(`IndexCase${i}`);
  }
});
