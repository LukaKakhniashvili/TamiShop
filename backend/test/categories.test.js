const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const h = require('./helpers');
const { CATEGORY_ICONS } = require('../constants/categoryIcons');
const { DEFAULT_ROLES } = require('../constants/permissions');

const NAV = 'categories.navigation.manage';
let admin;
const as = (s = admin) => ({ token: s.token });
const create = async (name, parent, fields = {}) => {
  const { status, data } = await h.post('category-create', { name, parentId: parent?._id || null, ...fields }, as());
  assert.equal(status, 201, JSON.stringify(data));
  return data;
};
const update = (c, body, who = admin) => h.put(`category-update/${c._id}`, body, as(who));
const publicList = async () => (await h.get('category-list')).data;
const adminList = async () => (await h.get('category-admin-list', as())).data;
const children = async (parent) => (await adminList()).filter((c) => (c.parentId || null) === (parent?._id || null)).map((c) => c.name);
/** აუდიტი პასუხის შემდეგ იწერება — ტესტი თავის ჩანაწერს ელოდება */
const auditOf = async (filter) => {
  for (let i = 0; i < 100; i++) {
    const found = await h.StaffAudit.findOne(filter).lean();
    if (found) return found;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error('აუდიტის ჩანაწერი არ არის');
};
let root;
let phones;
let smart;
let deep;
let audio;
before(async () => {
  await h.start();
  admin = await h.makeStaff();
  root = await create('ელექტრონიკა', null, { nameEn: 'Electronics', icon: 'smartphone' });
  phones = await create('ტელეფონები', root, { nameEn: 'Phones', image: '/api/images/1' });
  smart = await create('სმარტფონები', phones);
  deep = await create('დასაკეცი', smart);
  audio = await create('აუდიო', root);
});
after(h.stop);

test('ნაგულისხმევი: კატალოგში ჩანს, მთავარ გვერდზე არა; ადგილი თავის დონეზე ბოლოშია', async () => {
  assert.deepEqual([phones.showInCatalog, phones.isFeatured, phones.homeOrder, phones.order, audio.order, smart.order], [true, false, null, 0, 1, 0]);
  const list = await publicList();
  assert.deepEqual(list.filter((c) => c.inCatalog).length, 5); // ოთხი დონე, შეზღუდვის გარეშე
  assert.equal(list.find((c) => c.name === 'დასაკეცი').parentId, smart._id);
});

test('საჯარო პასუხში მხოლოდ მაღაზიის ველებია', async () => {
  const allowed = ['_id', 'parentId', 'name', 'nameEn', 'slug', 'description', 'descriptionEn', 'icon', 'image', 'order', 'isActive', 'isFeatured', 'homeOrder', 'inCatalog'];
  for (const c of await publicList()) assert.deepEqual(Object.keys(c).filter((k) => !allowed.includes(k)), []);
  const details = (await h.get(`category-details/${phones.slug}`)).data;
  assert.deepEqual(Object.keys(details).filter((k) => ![...allowed, 'breadcrumbs', 'children'].includes(k)), []);
});

test('ძველი ჩანაწერი ახალი ველების გარეშე ჩანს და რიგითობით ბოლოში დგას', async () => {
  const { insertedId } = await h.Category.collection.insertOne({ name: 'ძველი', slug: 'legacy', parentId: new mongoose.Types.ObjectId(root._id), isActive: true });
  const c = (await publicList()).find((x) => x.slug === 'legacy');
  assert.deepEqual([c.inCatalog, c.isFeatured, c.homeOrder], [true, false, null]);
  assert.deepEqual(await children(root), ['ტელეფონები', 'აუდიო', 'ძველი']);
  await h.Category.collection.deleteOne({ _id: insertedId });
});

test('დამალული ან გამორთული მშობელი შთამომავლებს მალავს და მათ პარამეტრს არ ცვლის', async () => {
  const shown = async () => (await publicList()).filter((c) => c.inCatalog).map((c) => c.name).sort();
  const all = await shown();
  await update(phones, { showInCatalog: false });
  assert.deepEqual(await shown(), ['აუდიო', 'ელექტრონიკა']);
  assert.ok((await publicList()).some((c) => c._id === smart._id)); // პირდაპირი ბმული და ფილტრი მუშაობს
  assert.equal((await h.get(`category-details/${encodeURIComponent(smart.slug)}`)).status, 200);
  assert.equal((await adminList()).find((c) => c._id === smart._id).showInCatalog, true);
  await update(phones, { showInCatalog: true, isActive: false });
  assert.equal((await publicList()).some((c) => c._id === smart._id), false);
  assert.equal((await h.get(`category-details/${encodeURIComponent(smart.slug)}`)).status, 404);
  await update(phones, { isActive: true });
  assert.deepEqual(await shown(), all);
});

test('მთავარი გვერდი კატალოგისგან დამოუკიდებელია, მაგრამ მშობლის აქტიურობას ემორჩილება', async () => {
  await update(smart, { isFeatured: true, showInCatalog: false });
  await update(audio, { isFeatured: true });
  const home = async () => (await publicList()).filter((c) => c.isFeatured).map((c) => [c.name, c.homeOrder, c.inCatalog]);
  assert.deepEqual((await home()).sort(), [['აუდიო', 1, true], ['სმარტფონები', 0, false]]);
  await update(phones, { isActive: false });
  assert.deepEqual(await home(), [['აუდიო', 1, true]]);
  await update(phones, { isActive: true });
  // გამორთვა რიგითობას არ შლის
  await update(smart, { homeOrder: 7 });
  await update(smart, { isFeatured: false });
  assert.equal((await update(smart, { isFeatured: true })).data.homeOrder, 7);
  await update(smart, { showInCatalog: true });
});

test('რიგითობა: მხოლოდ ერთი მშობელი, სრული სია, შენახვა და აუდიტი', async () => {
  const reorder = (items, extra = {}, who = admin) => h.put('category-reorder', { ids: items.map((c) => c._id), ...extra }, as(who));
  assert.equal((await reorder([audio, phones])).status, 200);
  assert.deepEqual(await children(root), ['აუდიო', 'ტელეფონები']);
  const audit = await auditOf({ action: 'category-reorder', target: root._id });
  assert.deepEqual([audit.details, audit.previous, audit.next, audit.target], ['ელექტრონიკა', ['1. ტელეფონები', '2. აუდიო'], ['1. აუდიო', '2. ტელეფონები'], root._id]);

  assert.equal((await reorder([audio, smart])).status, 400); // სხვა მშობელი
  assert.equal((await reorder([audio])).status, 409); // არასრული სია
  assert.equal((await reorder([audio, audio])).status, 400);
  assert.equal((await reorder([phones, audio], { expected: [phones._id, audio._id] })).data.code, 'CATEGORY_ORDER_CHANGED'); // ძველი ეკრანი
  assert.equal((await reorder([phones, audio], { scope: 'x' })).status, 400);
  assert.deepEqual(await children(root), ['აუდიო', 'ტელეფონები']);

  assert.equal((await reorder([smart, audio], { scope: 'home' })).status, 200);
  assert.deepEqual((await adminList()).filter((c) => c.isFeatured).map((c) => [c.name, c.homeOrder]).sort(), [['აუდიო', 1], ['სმარტფონები', 0]]);
  assert.equal((await reorder([smart, phones], { scope: 'home' })).status, 400);
  assert.deepEqual(await children(root), ['აუდიო', 'ტელეფონები']);
});

test('პარალელური გადალაგება: ერთი სრულდება, არეული რიგითობა არ რჩება', async () => {
  const parent = await create('პარალელური');
  const items = [];
  for (const n of ['ა', 'ბ', 'გ', 'დ']) items.push(await create(n, parent));
  const ids = items.map((c) => c._id);
  const orders = [[3, 2, 1, 0], [1, 0, 3, 2], [2, 3, 0, 1]].map((o) => o.map((i) => ids[i]));
  const results = await Promise.all(orders.map((next) => h.put('category-reorder', { ids: next, expected: ids }, as())));
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409, 409]);
  const saved = (await adminList()).filter((c) => c.parentId === parent._id);
  assert.deepEqual(saved.map((c) => c._id), orders[results.findIndex((r) => r.status === 200)]);
  assert.deepEqual(saved.map((c) => c.order), [0, 1, 2, 3]);
});

test('იერარქია: წრე, საკუთარი თავი, არარსებული მშობელი — უარყოფილია პარალელურადაც', async () => {
  for (const parentId of [root._id, smart._id, deep._id, 'abc', '507f1f77bcf86cd799439011']) assert.equal((await update(root, { parentId })).status, 400, parentId);
  assert.equal((await h.post('category-create', { name: 'ობოლი', parentId: '507f1f77bcf86cd799439011' }, as())).status, 400);
  const [a, b] = [await create('წრე ა'), await create('წრე ბ')];
  const both = await Promise.all([update(a, { parentId: b._id }), update(b, { parentId: a._id })]);
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 400]);
  // წაშლა და შვილის დამატება ერთდროულად: ობოლი კატეგორია არ რჩება
  const c = await create('წასაშლელი');
  await Promise.all([h.del(`category-delete/${c._id}`, as()), h.post('category-create', { name: 'შვილი', parentId: c._id }, as())]);
  const list = await adminList();
  assert.ok(list.every((x) => !x.parentId || list.some((p) => p._id === x.parentId)));
});

test('მშობლის შეცვლა: ID, slug, სურათი და ხატულა რჩება, ადგილი ბოლოშია, აუდიტში ჩანს', async () => {
  const c = await create('გადასატანი', null, { icon: 'camera', image: '/api/images/9' });
  const moved = (await update(c, { parentId: phones._id })).data;
  assert.deepEqual([moved._id, moved.slug, moved.icon, moved.image, moved.order], [c._id, c.slug, 'camera', '/api/images/9', 1]);
  const audit = await auditOf({ action: 'category-update', target: c._id });
  assert.deepEqual([audit.previous.parentId, audit.next.parentId], ['', phones._id]);
});

test('ერთი სახელი: სხვადასხვა მშობელში დაშვებულია, ერთში — არა', async () => {
  const [men, women] = [await create('კაცი'), await create('ქალი')];
  const [x, y] = [await create('შარვლები', men), await create('შარვლები', women)];
  assert.notEqual(x.slug, y.slug);
  const twice = await h.post('category-create', { name: 'შარვლები', parentId: men._id }, as());
  assert.equal(twice.status, 409);
  assert.match(twice.data.message, /უკვე არსებობს/);
  assert.equal((await update(y, { parentId: men._id })).status, 409);
});

test('ნავიგაციის უფლება: მენეჯერს არ აქვს და ზოგადი რედაქტირებით ვერ გვერდს აუვლის', async () => {
  assert.equal(DEFAULT_ROLES.find((r) => r.key === 'manager').permissions.includes(NAV), false);
  const manager = await h.makeStaff({ role: 'manager' });
  const target = await create('უფლებები', null, { icon: 'tag', image: '/api/images/5' });
  for (const body of [{ showInCatalog: false }, { isFeatured: true }, { order: 90 }, { homeOrder: 3 }]) {
    assert.equal((await update(target, { name: 'უფლებები', ...body }, manager)).status, 403, JSON.stringify(body));
    assert.equal((await h.post('category-create', { name: 'ახალი', ...body }, as(manager))).status, 403);
  }
  assert.equal((await h.put('category-reorder', { ids: [target._id] }, as(manager))).status, 403);
  // უცვლელი მნიშვნელობებით და ჩვეულებრივი ველებით რედაქტირება მუშაობს
  assert.equal((await update(target, { nameEn: 'Rights', showInCatalog: true, isFeatured: false, order: target.order }, manager)).status, 200);
  assert.equal((await h.post('category-create', { name: 'მენეჯერის' }, as(manager))).status, 201);

  const navigator = await h.makeStaff({ permissions: [NAV] });
  const saved = await update(target, { showInCatalog: false, isFeatured: true }, navigator);
  assert.deepEqual([saved.status, saved.data.icon, saved.data.image, saved.data.nameEn], [200, 'tag', '/api/images/5', 'Rights']);
  assert.equal((await update(target, { name: 'სხვა' }, navigator)).status, 403);
  assert.equal((await update(target, { isActive: false }, navigator)).status, 403);
  const audit = await auditOf({ action: 'category-update', staff: navigator.user._id });
  assert.deepEqual([audit.previous.showInCatalog, audit.next.showInCatalog, audit.next.isFeatured], [true, false, true]);
});

test('რიგითობის ველი: მხოლოდ მთელი არაუარყოფითი რიცხვი', async () => {
  for (const order of [-1, 1.5, 'x', '', null, 1e9]) assert.equal((await update(audio, { order })).status, 400, String(order));
  assert.equal((await update(audio, { order: '4' })).data.order, 4);
});

test('ხატულების რეესტრი სამივე აპლიკაციაში ერთნაირია და ყველა დახატულია', () => {
  for (const app of ['frontend', 'admin-frontend']) {
    const read = (file) => fs.readFileSync(path.join(__dirname, '../..', app, 'src', file), 'utf8');
    const list = [.../CATEGORY_ICONS = \[(.*?)\]/s.exec(read('utils/categoryIcon.js'))[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
    assert.deepEqual(list, CATEGORY_ICONS, app);
    for (const icon of list) assert.match(read('components/Icon.jsx'), new RegExp(`^\\s*'?${icon}'?:`, 'm'), `${app}: ${icon}`);
  }
});
