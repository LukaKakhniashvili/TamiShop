const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');
const { LOCALIZED, translationStatus, needsTranslation } = require('../constants/localization');

let admin;
let cat;
const as = (s = admin) => ({ token: s.token });
before(async () => {
  await h.start();
  admin = await h.makeStaff();
  cat = (await h.post('category-create', { name: 'ტელეფონები', nameEn: 'Phones', filterConfiguration: [{ key: 'ფერი', label: 'ფერი', labelEn: 'Color' }] }, as())).data;
});
after(h.stop);
const create = (fields = {}) => h.post('product-create', { name: 'შავი ტელეფონი', category: cat._id, price: 10, ...fields }, as());

test('სისრულე: მხოლოდ ქართულ ტექსტს სჭირდება თარგმანი', () => {
  assert.deepEqual(['iPhone 15', '256 GB', '', 'შავი', '<p>&nbsp;</p>'].map(needsTranslation), [false, false, false, true, false]);
  assert.equal(translationStatus('product', { name: 'iPhone' }), 'full');
  assert.equal(translationStatus('product', { name: 'შავი' }), 'missing');
  assert.equal(translationStatus('product', { name: 'შავი', nameEn: 'Black', description: '<p>ტექსტი</p>' }), 'partial');
  assert.equal(translationStatus('product', { name: 'x', variants: [{ options: [{ key: 'ფერი', keyEn: 'Color', value: 'შავი' }] }] }), 'partial');
});

test('რეესტრის ყველა ველს მოდელში თარგმანი აქვს', () => {
  const models = { product: h.Product, category: h.Category, brand: h.Brand, banner: h.Banner, campaign: h.Promotion, bundle: h.Bundle, faq: h.FaqItem };
  for (const [entity, { fields, lists }] of Object.entries(LOCALIZED)) {
    for (const f of fields) assert.ok(models[entity].schema.path(`${f}En`), `${entity}.${f}En`);
    for (const [path, names] of Object.entries(lists)) for (const f of names) assert.ok(models[entity].schema.path(`${path}.${f}En`), `${entity}.${path}.${f}En`);
  }
});

test('პროდუქტი: ინგლისური არასავალდებულოა, HTML სუფთავდება, სტატუსი და ფილტრი ახლდება', async () => {
  const { status, data } = await create();
  assert.deepEqual([status, data.translationStatus], [201, 'missing']);
  const body = { nameEn: 'Black Phone', description: '<p>აღწერა</p>', descriptionEn: '<p onclick="x">Text</p><script>1</script>', specifications: [{ key: 'წონა', keyEn: 'Weight', value: '1 კგ', valueEn: '1 kg' }] };
  const upd = (await h.put(`product-update/${data._id}`, body, as())).data;
  assert.deepEqual([upd.translationStatus, upd.descriptionEn, upd.name], ['full', '<p>Text</p>', 'შავი ტელეფონი']);
  await h.put(`product-update/${data._id}`, { nameEn: '' }, as());
  const names = async (translation) => (await h.get(`product-admin-list?translation=${translation}`, as())).data.products.length;
  assert.deepEqual([await names('full'), await names('partial'), await names('missing')], [0, 1, 0]);
});

test('ძიება ორივე ენაზე; ფილტრის იდენტიფიკატორი ენაზე არ არის დამოკიდებული', async () => {
  const { data } = await create({ nameEn: 'Silver Case', attributes: [{ key: 'ფერი', value: 'ვერცხლისფერი', valueEn: 'Silver' }] });
  for (const q of ['silver', 'Case', 'ტელეფონი', 'phones', 'ვერცხლისფერი']) {
    const ids = (await h.get(`product-list?search=${encodeURIComponent(q)}`)).data.products.map((p) => p._id);
    assert.ok(ids.includes(data._id), q);
  }
  const facet = (await h.get(`product-facets?category=${encodeURIComponent(cat.slug)}`)).data.attributes[0];
  assert.deepEqual([facet.key, facet.labelEn, facet.values], ['ფერი', 'Color', [{ value: 'ვერცხლისფერი', label: 'ვერცხლისფერი', labelEn: 'Silver', count: 1 }]]);
  const url = `product-list?${encodeURIComponent('attr.ფერი')}=${encodeURIComponent('ვერცხლისფერი')}`;
  assert.equal((await h.get(url)).data.products.length, 1);
});

test('კატეგორია, ბრენდი, ბანერი, კამპანია: თარგმანი ინახება, URL უცვლელია', async () => {
  const b = (await h.post('brand-create', { name: 'ბრენდი', nameEn: 'Brand' }, as())).data;
  assert.equal(b.nameEn, 'Brand');
  const updated = (await h.put(`category-update/${cat._id}`, { nameEn: 'Mobile phones' }, as())).data;
  assert.deepEqual([updated.name, updated.nameEn, updated.slug], ['ტელეფონები', 'Mobile phones', cat.slug]);
  const pub = (await h.get('category-list')).data;
  assert.equal(JSON.stringify(pub).includes('Mobile phones'), true);
});

test('შეკვეთა ორივე ენის ასლს ინახავს; ძველი შეკვეთა არ იცვლება', async () => {
  const buyer = await h.makeBuyer();
  const { deliveryMethods } = (await h.get('store-settings-full', as())).data;
  const stored = await h.put('store-settings-update', { deliveryMethods: deliveryMethods.map((m) => ({ ...m, labelEn: `EN ${m.id}` })) }, as());
  assert.equal(stored.status, 200, JSON.stringify(stored.data));
  const p = (await create({ nameEn: 'Order Phone', variants: [{ options: [{ key: 'ფერი', keyEn: 'Color', value: 'შავი', valueEn: 'Black' }], price: 9, stockQuantity: 3 }] })).data;
  const { data: order } = await h.post('order-create', h.orderBody([h.line(p, 1, p.variants[0]._id)]), as(buyer));
  assert.deepEqual([order.items[0].name, order.items[0].nameEn, order.items[0].variantLabelEn], ['შავი ტელეფონი', 'Order Phone', 'Black']);
  assert.ok(order.delivery.labelEn);
  await h.put(`product-update/${p._id}`, { name: 'სხვა', nameEn: 'Other' }, as());
  const saved = (await h.get(`order-details/${order._id}`, as(buyer))).data;
  assert.deepEqual([saved.items[0].name, saved.items[0].nameEn], ['შავი ტელეფონი', 'Order Phone']);
});
