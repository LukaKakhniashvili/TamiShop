const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');
const { normalize } = require('../services/search');
const reindex = require('../utils/reindexSearch');

let admin;
let electronics;
let audio;
let brand;
let other;
const as = () => ({ token: admin.token });
const find = async (search, extra = {}) => (await h.get(`product-list?${new URLSearchParams({ search, ...extra })}`)).data;
const names = async (search, extra) => (await find(search, extra)).products.map((p) => p.name);

before(async () => {
  await h.start();
  admin = await h.makeStaff();
  electronics = await h.makeCategory({ name: 'ელექტრონიკა', nameEn: 'Electronics' });
  audio = await h.makeCategory({
    name: 'უსადენო ყურსასმენები', nameEn: 'Wireless Headphones', parentId: electronics._id, searchAliases: [{ text: 'ბლუთუზ ყურსასმენი', textEn: 'Bluetooth earbuds' }],
    filterConfiguration: [{ key: 'ფერი', label: 'ფერი', labelEn: 'Color', type: 'multi', values: [{ value: 'შავი', valueEn: 'Black' }] }, { key: 'შიდა', label: 'შიდა', searchable: false }],
  });
  other = await h.makeCategory({ name: 'სხვადასხვა' });
  brand = await h.Brand.create({ name: 'Sony', slug: 'sony' });
  await h.makeProduct({
    name: 'ყურსასმენი WH-1000XM5', nameEn: 'WH-1000XM5 Headphones', sku: 'ARG-100001', brand: brand._id, category: audio._id, description: '<strong>აკუსტიკური კომფორტი</strong>', descriptionEn: 'Quiet <b>comfort</b>',
    features: [{ text: 'ხმაურის ჩახშობა', textEn: 'Noise cancelling' }], attributes: [{ key: 'ფერი', value: 'შავი', valueEn: 'Black' }, { key: 'შიდა', value: 'საიდუმლო' }],
    specifications: [{ key: 'სიმძლავრე', value: '30 W', keyEn: 'Power', valueEn: '30 W' }, { key: 'ქვეკატეგორია', value: 'ძველიკატეგორია' }, { key: 'პროდუქტის კოდი', value: 'OLD777' }, { key: 'მარაგი', value: '4321' }],
  });
  await h.makeProduct({ name: 'სვიტერი', nameEn: 'Sweater', sku: 'ARG-100002', category: other._id, variants: [{ sku: 'SW-RED-M', options: [{ key: 'ფერი', keyEn: 'Color', value: 'წითელი', valueEn: 'Red' }], price: 1, stockQuantity: 77 }], description: 'sony comfort' });
});
after(h.stop);

test('ნორმალიზაცია', () => assert.deepEqual(['  WH-1000XM5,  Black!! ', '6,1" ეკრანი.', '___'].map(normalize), ['wh 1000xm5 black', '6.1 ეკრანი', '']));

test('ორივე ენა, SKU, ბრენდი, კატეგორიის სრული გზა, სინონიმი, მახასიათებელი, უპირატესობა, აღწერა', async () => {
  const PHONES = 'ყურსასმენი WH-1000XM5';
  for (const q of ['ყურსასმენი', 'headphones', 'HEADPH', 'arg-100001', 'wh 1000xm5', 'WH1000XM5', 'wh-1000', 'უსადენო', 'wireless', 'ელექტრონიკა', 'electronics', 'ბლუთუზ', 'bluetooth earbuds', 'noise cancelling', 'ხმაურის', 'შავი', 'black', 'color black', '30w', '30 W', 'აკუსტიკური', 'sony   headphones  black', 'Sony, Black!']) {
    assert.ok((await names(q)).includes(PHONES), q);
    assert.ok((await names(q, { lang: 'en' })).includes(PHONES), `${q} (en)`);
  }
  for (const q of ['SW-RED-M', 'red', 'წითელი', 'sweater red']) assert.deepEqual(await names(q), ['სვიტერი'], q);
  // მარაგი, ძველი კლასიფიკაცია, შიდა კოდი, HTML და არაძებნადი მახასიათებელი ინდექსში არ არის
  for (const q of ['4321', '77', 'OLD777', 'ძველიკატეგორია', 'საიდუმლო', 'strong', '---', '.*', 'sony zzz']) assert.deepEqual(await names(q), [], q);
});

test('რელევანტურობა: SKU, ზუსტი სახელი, ნაწილობრივი, ბრენდი/კატეგორია, მახასიათებელი, აღწერა', async () => {
  const cat = await h.makeCategory({ name: 'ზეტა კატეგორია' });
  const plain = await h.makeCategory({ filterConfiguration: [{ key: 'x', label: 'x' }] });
  await h.makeProduct({ name: '6 აღწერა', description: 'ზეტა', category: other._id, salesCount: 900 });
  await h.makeProduct({ name: '5 მახასიათებელი', category: plain._id, attributes: [{ key: 'x', value: 'ზეტა' }], salesCount: 800 });
  await h.makeProduct({ name: '4 კატეგორია', category: cat._id, salesCount: 700 });
  await h.makeProduct({ name: 'დიდი ზეტა მოდელი', category: other._id, salesCount: 600 });
  await h.makeProduct({ name: 'ზეტა პლუსი', category: other._id, salesCount: 500 });
  await h.makeProduct({ name: 'ზეტა', category: other._id });
  const order = ['ზეტა', 'ზეტა პლუსი', 'დიდი ზეტა მოდელი', '4 კატეგორია', '5 მახასიათებელი', '6 აღწერა'];
  assert.deepEqual(await names('ზეტა'), order);
  assert.deepEqual(await names('ზეტა', { sort: 'recommended' }), order);
  assert.deepEqual([...(await names('ზეტა', { limit: 4, page: 1 })), ...(await names('ზეტა', { limit: 4, page: 2 }))], order);
  // აშკარად არჩეული დალაგება უცვლელია და ფილტრთან ერთად მუშაობს
  await h.Product.updateOne({ name: '6 აღწერა' }, { price: 1 });
  assert.equal((await names('ზეტა', { sort: 'price_asc' }))[0], '6 აღწერა');
  assert.deepEqual(await names('ზეტა', { category: cat.slug }), ['4 კატეგორია']);
  // სხვის სახელში ჩაწერილი კოდი ზუსტ SKU-ს ვერ უსწრებს; ვარიანტის SKU-ც ზუსტად ითვლება
  await h.makeProduct({ name: 'SW-RED-M ჩანთა', category: other._id, salesCount: 999 });
  assert.deepEqual(await names('sw-red-m'), ['სვიტერი', 'SW-RED-M ჩანთა']);
  const suggested = (await h.get(`product-suggestions?q=${encodeURIComponent('sw-red-m')}`)).data;
  assert.equal(suggested.products[0].name, 'სვიტერი');
});

test('ინდექსი ახლდება კატეგორიის, ბრენდის, მახასიათებლისა და პროდუქტის ცვლილებისას', async () => {
  const ok = async (r) => assert.equal((await r).status, 200);
  await ok(h.put(`category-update/${electronics._id}`, { nameEn: 'Gadgets', searchAliases: [{ text: 'ტექნიკა', textEn: 'Tech' }] }, as()));
  assert.equal((await names('gadgets')).length, 1);
  assert.equal((await names('tech')).length, 1);
  assert.deepEqual(await names('electronics'), []);
  await ok(h.put(`brand-update/${brand._id}`, { name: 'Sanyo' }, as()));
  assert.equal((await names('sanyo')).length, 1);
  const { filterConfiguration } = await h.Category.findById(audio._id).lean();
  await ok(h.put(`category-update/${audio._id}`, { filterConfiguration: [{ ...filterConfiguration[0], values: [{ value: 'შავი', valueEn: 'Jet black' }], labelEn: 'Shade' }, filterConfiguration[1]] }, as()));
  assert.equal((await names('shade jet')).length, 1);
  const p = await h.Product.findOne({ sku: 'ARG-100001' });
  await ok(h.put(`product-update/${p._id}`, { nameEn: 'Studio Cans', features: [] }, as()));
  assert.equal((await names('studio cans')).length, 1);
  assert.deepEqual(await names('noise cancelling'), []);
});

test('reindex:search: მშრალი გაშვება, შესრულება, შემოწმება; მხოლოდ ინდექსი იცვლება', async () => {
  const quiet = { log: () => {} };
  assert.deepEqual(await reindex.verify(quiet), []);
  await h.Product.collection.updateMany({}, { $unset: { search: '', searchText: '', facets: '' } });
  const data = async () => JSON.stringify((await h.Product.collection.find().sort({ _id: 1 }).toArray()).map(({ search, searchText, facets, ...p }) => p));
  const before = await data();
  assert.equal((await names('studio')).length, 1); // ინდექსის გარეშეც იძებნება სახელით
  const plan = await reindex.plan();
  assert.equal(plan.stale.length, plan.total);
  assert.equal(await h.Product.countDocuments({ search: { $exists: true } }), 0);
  assert.ok((await reindex.verify(quiet)).length);
  assert.equal(await reindex.apply(quiet), plan.total);
  assert.deepEqual(await reindex.verify(quiet), []);
  assert.equal(await reindex.apply(quiet), 0);
  assert.equal(await data(), before);
});
