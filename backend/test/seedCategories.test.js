const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const h = require('./helpers');
const { confirmWriteTarget } = require('../utils/dbTarget');
const TAXONOMY = require('../utils/categorySeedData');
const { apply, flatten, parseOptions, plan, print, verify } = require('../utils/seedCategories');

const quiet = { log: () => {} };
const cats = () => mongoose.connection.collection('categories');
const oid = () => new mongoose.Types.ObjectId();
const dump = async () => {
  const names = (await mongoose.connection.db.listCollections().toArray()).map((c) => c.name).sort();
  return JSON.stringify(await Promise.all(names.map(async (n) => [n, await mongoose.connection.collection(n).find().sort({ _id: 1 }).toArray(), (await mongoose.connection.collection(n).indexes()).map((i) => i.name)])));
};
const keep = { resolve: { smartphones: 'keep' } };
const move = { resolve: { smartphones: 'move' } };
let roots;
let phones;
let apple;
before(h.start);
after(h.stop);
/** იგივე მდგომარეობა, რაც ნამდვილ ბაზაშია: ძველი ჩანაწერები ახალი ველების გარეშე, ძველი ინდექსი და სმარტფონები მეორე დონეზე */
beforeEach(async () => {
  await Promise.all(['categories', 'products', 'staff_audit'].map((n) => mongoose.connection.collection(n).deleteMany({})));
  roots = TAXONOMY.map(([slug, name], order) => ({ _id: oid(), name, slug, parentId: null, order, isActive: true, icon: '', image: order ? '' : '/api/images/x', __v: 0 }));
  phones = { _id: oid(), name: 'სმარტფონები', slug: 'სმარტფონები', parentId: roots[0]._id, order: 9, isActive: true, icon: 'smartphone', image: '/api/images/s' };
  apple = { _id: oid(), name: 'Apple', slug: 'apple', parentId: phones._id, order: 10, isActive: true, icon: 'smartphone', filterConfiguration: [{ key: 'ram', label: 'RAM' }] };
  await cats().insertMany([...roots, phones, apple]);
  await cats().createIndex({ name: 1 }, { unique: true, name: 'name_1' });
  await h.makeProduct({ category: roots[0]._id, price: 55, stockQuantity: 3 });
  await h.makeProduct({ category: apple._id });
});

test('მონაცემი სწორია: 9 მთავარი, 29 ქვეკატეგორია, 95 მესამე დონე, ორი ენა, რეესტრის ხატულები', () => {
  const nodes = flatten();
  assert.deepEqual([1, 2, 3].map((l) => nodes.filter((n) => n.level === l).length), [9, 37, 105]);
  assert.throws(() => flatten([['a', 'ა', 'A', 'cpu']]), /ხატულა/);
  assert.throws(() => flatten([['a', 'ა', 'A', 'tag', [['a', 'ბ', 'B', 'tag']]]]), /მეორდება/);
  assert.throws(() => flatten([['a', 'ა', '', 'tag']]), /სახელი/);
});

test('dry run არაფერს წერს და სრულ ანგარიშს ბეჭდავს', async () => {
  const initial = await dump();
  const report = await plan(keep);
  const lines = [];
  print(report, (x) => lines.push(x));
  assert.equal(await dump(), initial);
  assert.deepEqual([report.counts, report.blockers, report.oldIndex], [{ children: 37, grandchildren: 104, create: 141, update: 0 }, [], true]);
  assert.match(lines.join('\n'), /მობილური ტელეფონები \/ Mobile Phones \[mobile-phones\] ხატულა: smartphone/);
  assert.equal(report.roots.missingNamesEn.length, 9);
});

test('კონფლიქტი აშკარა გადაწყვეტის გარეშე: apply უარს ამბობს და ბაზა უცვლელია', async () => {
  const report = await plan();
  assert.deepEqual(report.conflicts.map((c) => [c.slug, String(c.category._id)]), [['smartphones', String(phones._id)]]);
  const initial = await dump();
  await assert.rejects(apply(quiet), /უცვლელია/);
  assert.equal(await dump(), initial);
});

test('keep: არსებული უცვლელია, ახალი სწორ მშობელშია; ხელახალი გაშვება არაფერს ამატებს', async () => {
  const productsBefore = JSON.stringify(await mongoose.connection.collection('products').find().toArray());
  await apply({ ...quiet, ...keep });
  assert.deepEqual(await verify({ ...quiet, ...keep }), []);
  for (const c of [...roots, phones, apple]) assert.deepEqual(await cats().findOne({ _id: c._id }), c); // ID, სახელი, ხატულა, სურათი, რიგითობა, ფილტრები
  assert.equal(JSON.stringify(await mongoose.connection.collection('products').find().toArray()), productsBefore);

  const all = await h.Category.find().lean();
  assert.equal(all.length, 11 + 141);
  const bySlug = (slug) => all.find((c) => c.slug === slug);
  assert.equal(String(bySlug('smart-home-devices').parentId), String(bySlug('smart-devices')._id));
  assert.equal(String(bySlug('smart-devices').parentId), String(roots[0]._id));
  assert.deepEqual(['mobile-phones', 'audio-equipment', 'charging-accessories', 'smart-devices'].map((s) => bySlug(s).order), [10, 11, 12, 13]); // არსებული 9-ის შემდეგ
  assert.deepEqual(['laptops', 'desktop-computers', 'computer-components', 'peripherals'].map((s) => bySlug(s).order), [0, 1, 2, 3]);
  const created = bySlug('graphics-cards');
  assert.deepEqual([created.isActive, created.showInCatalog, created.isFeatured, created.image, created.nameEn, created.icon], [true, true, false, '', 'Graphics Cards', 'gamepad']);
  assert.equal(all.filter((c) => c.name === 'შარვლები').length, 3);

  const audit = await h.StaffAudit.findOne({ action: 'category-seed' }).lean();
  assert.deepEqual([audit.system, audit.next.length], [true, 141]);
  const settled = await dump();
  assert.equal((await apply({ ...quiet, ...keep })).counts.create, 0);
  assert.equal(await dump(), settled);

  // მაღაზია ცარიელ კატეგორიებსაც ხედავს
  const list = (await h.get('category-list?withStats=true')).data;
  assert.equal(list.filter((c) => c.inCatalog).length, 152);
  assert.equal(list.find((c) => c.slug === 'graphics-cards').productCount, 0);
  assert.equal((await h.get('product-list?category=graphics-cards')).data.total, 0);
  assert.equal((await h.get('product-list?category=electronics')).data.total, 2); // მშობელი შთამომავლების პროდუქტებსაც აჩვენებს
});

test('move: ID, slug, სურათი, შვილები და პროდუქტები რჩება, იცვლება მხოლოდ მშობელი და რიგითობა', async () => {
  const report = await apply({ ...quiet, ...move });
  assert.deepEqual([report.counts.create, report.counts.update], [141, 1]);
  const parent = await h.Category.findOne({ slug: 'mobile-phones' }).lean();
  assert.deepEqual(await cats().findOne({ _id: phones._id }), { ...phones, parentId: parent._id, order: 0, updatedAt: (await cats().findOne({ _id: phones._id })).updatedAt });
  assert.equal(parent.order, 0);
  assert.deepEqual(await cats().findOne({ _id: apple._id }), apple);
  assert.deepEqual(await verify(quiet), []); // გადატანის შემდეგ კონფლიქტი აღარ არის
  assert.equal((await h.get('product-list?category=mobile-phones')).data.total, 1);
});

test('create: ახალიც იქმნება და მეორე გაშვებას გადაწყვეტა აღარ სჭირდება', async () => {
  await apply({ ...quiet, resolve: { smartphones: 'create' } });
  assert.equal(await h.Category.countDocuments({ name: 'სმარტფონები' }), 2);
  assert.deepEqual(await verify(quiet), []);
});

test('ხელით შეცვლილი კატეგორია სიდის მნიშვნელობებით არ გადაიწერება', async () => {
  await apply({ ...quiet, ...keep });
  await h.Category.updateOne({ slug: 'laptops' }, { name: 'ნოუთბუქები', nameEn: 'Notebooks', icon: 'tag', order: 40, isActive: false, showInCatalog: false });
  const changed = await h.Category.findOne({ slug: 'laptops' }).lean();
  await apply({ ...quiet, ...keep });
  assert.deepEqual(await h.Category.findOne({ slug: 'laptops' }).lean(), changed);
});

test('slug სხვა მშობელში, ორაზროვანი დამთხვევა და დაზიანებული იერარქია ჩერდება', async () => {
  await cats().insertOne({ name: 'სხვა ლეპტოპი', slug: 'laptops', parentId: roots[6]._id, order: 0, isActive: true });
  assert.deepEqual((await plan(keep)).conflicts.map((c) => c.slug).sort(), ['laptops', 'smartphones']);
  await cats().updateOne({ slug: 'laptops' }, { $set: { parentId: roots[2]._id } });
  await cats().insertOne({ name: 'ლეპტოპები', slug: 'other', parentId: roots[2]._id, order: 1, isActive: true });
  assert.match((await plan(keep)).blockers.join(), /ორაზროვანია/);
  await cats().deleteMany({ slug: { $in: ['laptops', 'other'] } });
  const a = oid();
  await cats().insertOne({ _id: a, name: 'ობოლი', slug: 'orphan', parentId: oid(), order: 0, isActive: true });
  assert.match((await plan(keep)).blockers.join(), /იერარქია/);
});

test('მთავარი კატეგორია არ იქმნება; აკლია — მისი შტო გამოტოვებულია', async () => {
  await cats().deleteOne({ slug: 'sports' });
  const report = await apply({ ...quiet, ...keep });
  assert.deepEqual([report.missingRoots.length, report.counts.create], [1, 141 - 15]);
  assert.equal(await h.Category.countDocuments({ slug: 'sports' }), 0);
});

test('მთავარი კატეგორიების არასავალდებულო პარამეტრები მხოლოდ შეუვსებელს ავსებს', async () => {
  await cats().updateOne({ _id: roots[1]._id }, { $set: { nameEn: 'Fashion' } });
  await apply({ ...quiet, ...keep, rootNames: true, rootHomepage: true });
  const saved = await h.Category.find({ parentId: null }).sort('order').lean();
  assert.deepEqual(saved.map((c) => c.nameEn).slice(0, 3), ['Electronics', 'Fashion', 'Computers and Laptops']);
  assert.deepEqual(saved.map((c) => [c.isFeatured, c.homeOrder]), saved.map((_, i) => [true, i]));
  assert.deepEqual(saved.map((c) => [c.name, c.image]), roots.map((c) => [c.name, c.image]));
  await h.Category.updateOne({ _id: roots[0]._id }, { homeOrder: 50 });
  await apply({ ...quiet, ...keep, rootNames: true, rootHomepage: true });
  assert.equal((await h.Category.findById(roots[0]._id)).homeOrder, 50);
});

test('პარამეტრები და ბაზის დადასტურება ზუსტია', () => {
  assert.deepEqual(parseOptions(['--apply', '--resolve=smartphones=move', '--confirm-db=x']).resolve, { smartphones: 'move' });
  for (const bad of ['--resolve=smartphones', '--resolve=a=b', '--force']) assert.throws(() => parseOptions([bad]));
  const target = (name) => ({ db: { databaseName: name }, host: 'test' });
  assert.throws(() => confirmWriteTarget(target('tamishop_dev'), ['--confirm-db=tamishop'], { authorizedDb: 'tamishop_dev' }), /დაადასტურეთ/);
  assert.throws(() => confirmWriteTarget(target('tamishop_prod'), ['--confirm-db=tamishop_prod'], { authorizedDb: 'tamishop_dev' }), /აკრძალულია/);
  confirmWriteTarget(target('tamishop_dev'), ['--confirm-db=tamishop_dev'], { authorizedDb: 'tamishop_dev' });
});
