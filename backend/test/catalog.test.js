const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const sharp = require('sharp');
const h = require('./helpers');

let staff, phones, cases, hidden, apple, samsung, iphone, galaxy, cover, secret;
before(async () => {
  await h.start();
  staff = (await h.makeStaff({ role: 'admin' })).token;
  phones = await h.makeCategory({ name: 'ტელეფონები', slug: 'phones', filterConfiguration: [{ key: 'მეხსიერება', label: 'მეხსიერება' }] });
  cases = await h.makeCategory({ name: 'ქეისები', slug: 'cases', parentId: phones._id });
  hidden = await h.makeCategory({ name: 'დამალული', slug: 'hidden', isActive: false });
  apple = await h.Brand.create({ name: 'Apple', slug: 'apple' });
  samsung = await h.Brand.create({ name: 'Samsung', slug: 'samsung' });
  iphone = await h.makeProduct({ name: 'iPhone 15', slug: 'iphone-15', sku: 'IP15', price: 2500, oldPrice: 3000, onSale: true, brand: apple._id, category: phones._id, attributes: [{ key: 'მეხსიერება', value: '128 GB' }] });
  galaxy = await h.makeProduct({ name: 'Galaxy S24', slug: 'galaxy-s24', price: 2000, brand: samsung._id, category: phones._id, attributes: [{ key: 'მეხსიერება', value: '256 GB' }], stockQuantity: 0, inStock: false });
  cover = await h.makeProduct({ name: 'Silicone Case (15)', slug: 'case', price: 50, brand: apple._id, category: cases._id });
  secret = await h.makeProduct({ name: 'Secret iPhone', slug: 'secret', category: hidden._id });
});
after(h.stop);

const names = async (query, opts) => (await h.get(`product-list?limit=50&${query}`, opts)).data.products.map((p) => p.slug).sort();

test('ფილტრები, სორტირება და ხილვადობა', async () => {
  assert.deepEqual(await names(''), ['case', 'galaxy-s24', 'iphone-15']);
  assert.deepEqual(await names('category=phones'), ['case', 'galaxy-s24', 'iphone-15']);
  assert.deepEqual(await names('category=cases'), ['case']);
  assert.deepEqual(await names('category=nope'), []);
  assert.deepEqual(await names('brand=apple&minPrice=100'), ['iphone-15']);
  assert.deepEqual(await names('brand=apple,samsung&category=phones&inStock=true'), ['case', 'iphone-15']);
  assert.deepEqual(await names('discounted=true'), ['iphone-15']);
  assert.deepEqual(await names(`${encodeURIComponent('attr.მეხსიერება')}=${encodeURIComponent('256 GB')}`), ['galaxy-s24']);
  assert.deepEqual(await names('admin=true'), ['case', 'galaxy-s24', 'iphone-15']);
  assert.deepEqual((await h.get('product-admin-list?limit=50', { token: staff })).data.products.map((p) => p.slug).sort(), ['case', 'galaxy-s24', 'iphone-15', 'secret']);
  const order = async (sort) => (await h.get(`product-list?limit=50&sort=${sort}`)).data.products.map((p) => p.slug);
  assert.deepEqual(await order('price_asc'), ['case', 'galaxy-s24', 'iphone-15']);
  assert.deepEqual(await order('name_desc'), ['case', 'iphone-15', 'galaxy-s24']);
  assert.equal((await order('discount_desc'))[0], 'iphone-15');
  const page2 = (await h.get('product-list?limit=2&page=2&sort=price_asc')).data;
  assert.equal(page2.pages, 2);
  assert.equal(page2.products.length, 1);
  assert.equal((await h.get('product-list?limit=-5&page=abc&minPrice=foo')).status, 200);
});

test('facets: საკუთარი ფილტრი რაოდენობებს არ ზღუდავს', async () => {
  const { data } = await h.get('product-facets?category=phones&brand=apple');
  assert.deepEqual(data.brands.map((b) => [b.slug, b.count]), [['apple', 2], ['samsung', 1]]);
  assert.deepEqual(data.attributes[0].values, [{ value: '128 GB', label: '128 GB', labelEn: '', count: 1 }]);
  assert.deepEqual(data.categories.map((c) => c.slug), ['cases']);
  assert.deepEqual(data.price, { min: 50, max: 2500 });
  // სხვა კატეგორიიდან გადმოყოლილი მნიშვნელობა შეუთავსებელია; სხვა ფილტრით 0-მდე დასული — არა
  const mem = encodeURIComponent('attr.მეხსიერება');
  const stale = (await h.get(`product-facets?category=phones&brand=apple,nokia&${mem}=${encodeURIComponent('256 GB')}&${mem}=1TB&attr.x=1`)).data;
  assert.deepEqual(stale.incompatible.map((i) => i.value).sort(), ['1', '1TB', 'nokia']);
  assert.deepEqual((await h.get(`product-facets?${mem}=1TB`)).data.incompatible, []);
  const picked = (await h.get('product-facets?within=phones&category=cases')).data;
  assert.deepEqual(picked.categories.map((c) => [c.slug, c.count]), [['cases', 1]]);
  assert.deepEqual((await h.get('product-facets?within=&category=cases')).data.categories.map((c) => [c.slug, c.count]), [['phones', 3]]);
});

test('ძიება: სახელი, ბრენდი, SKU, კატეგორია, მახასიათებელი; regex სიმბოლოები უსაფრთხოა', async () => {
  const find = async (q) => (await h.get(`product-suggestions?q=${encodeURIComponent(q)}`)).data;
  assert.equal((await find('iphone')).products[0].slug, 'iphone-15');
  assert.equal((await find('iphone')).total, 1);
  assert.equal((await find('ip15')).products[0].slug, 'iphone-15');
  assert.equal((await find('samsung 256')).products[0].slug, 'galaxy-s24');
  assert.equal((await find('ქეისები')).categories[0].slug, 'cases');
  assert.equal((await find('sam')).brands[0].slug, 'samsung');
  assert.equal((await find('(15)')).products[0].slug, 'case');
  assert.equal((await find('.*')).total, 0);
});

test('პროდუქტის გვერდი: breadcrumbs, დამალული — 404, მოხსნილი by-ids-ში მონიშნულია', async () => {
  const { data } = await h.get('product-details/case');
  assert.deepEqual(data.breadcrumbs.map((b) => b.slug), ['phones', 'cases']);
  assert.equal((await h.get('product-details/secret')).status, 404);
  const list = (await h.get(`product-by-ids?ids=${cover._id},${secret._id}`)).data;
  assert.deepEqual(list.map((p) => p.unavailable), [false, true]);
});

test('ადმინი: ვარიანტები განსაზღვრავს ფასსა და მარაგს; HTML სანიტიზდება; მარაგი უცვლელი რჩება გაყიდვის შემდეგ', async () => {
  const variant = (value, price, stockQuantity) => ({ options: [{ key: 'ფერი', value }], price, stockQuantity, isActive: true });
  const created = await h.post('product-create', { name: 'Phone X', description: '<p onclick="x()">ok</p><script>alert(1)</script>', price: 1, category: phones._id, variants: [variant('შავი', 900, 0), variant('თეთრი', 1000, 4)] }, { token: staff });
  assert.equal(created.status, 201, JSON.stringify(created.data));
  assert.equal(created.data.price, 1000); // ყველაზე იაფი ხელმისაწვდომი
  assert.equal(created.data.stockQuantity, 4);
  assert.doesNotMatch(created.data.description, /script|onclick/);

  const p = await h.makeProduct({ category: phones._id, stockQuantity: 10 });
  await h.Product.updateOne({ _id: p._id }, { stockQuantity: 7 }); // გაიყიდა რედაქტირების დროს
  const upd = await h.put(`product-update/${p._id}`, { name: 'ახალი სახელი', stockQuantity: 10, stockQuantityBefore: 10 }, { token: staff });
  assert.equal(upd.data.stockQuantity, 7);
  assert.equal((await h.put(`product-update/${p._id}`, { stockQuantity: 0, stockQuantityBefore: 7 }, { token: staff })).data.inStock, false);
});

test('კატეგორიები: ციკლი, არაცარიელის წაშლა და ბრენდის წაშლა იბლოკება', async () => {
  assert.equal((await h.put(`category-update/${phones._id}`, { parentId: cases._id }, { token: staff })).status, 400);
  assert.equal((await h.del(`category-delete/${phones._id}`, { token: staff })).status, 409);
  assert.equal((await h.del(`category-delete/${cases._id}`, { token: staff })).status, 409);
  assert.equal((await h.del(`brand-delete/${apple._id}`, { token: staff })).status, 409);
  const list = (await h.get('category-list?withStats=true')).data;
  assert.equal(list.some((c) => c.slug === 'hidden'), false);
  assert.ok(list.find((c) => c.slug === 'phones').productCount >= 3);
});

test('ბანერები და კამპანიები ჩანს მხოლოდ განრიგის ფარგლებში', async () => {
  const day = 86400000;
  const at = (d) => new Date(Date.now() + d * day).toISOString();
  const mk = (title, extra) => h.post('banner-create', { title, ...extra }, { token: staff });
  await mk('now', { endsAt: at(1), targetUrl: 'javascript:alert(1)' });
  await mk('future', { startsAt: at(1) });
  await mk('past', { endsAt: at(-1) });
  await mk('off', { isActive: false });
  const banners = (await h.get('banner-list')).data;
  assert.deepEqual(banners.map((b) => b.title), ['now']);
  assert.equal(banners[0].targetUrl, '');
  assert.equal((await mk('bad', { startsAt: at(2), endsAt: at(1) })).status, 400);
  const campaign = await h.post('campaign-create', { title: 'Flash', type: 'flash', products: [iphone._id, secret._id], endsAt: at(1) }, { token: staff });
  const live = (await h.get('campaign-list')).data;
  assert.deepEqual(live[0].products.map((p) => p.slug), ['iphone-15']);
  assert.deepEqual(await names(`campaign=${campaign.data.slug}`), ['iphone-15']);
});

test('სურათის ატვირთვა → WebP, მუდმივი ქეში; არასურათი უარყოფილია', async () => {
  const png = await sharp({ create: { width: 900, height: 600, channels: 3, background: '#ff6000' } }).png().toBuffer();
  const up = await h.call('POST', 'image-upload', { raw: png, token: staff, headers: { 'Content-Type': 'image/png' } });
  assert.equal(up.status, 201);
  const small = await h.get(`${up.data.url}?w=480`);
  assert.equal(small.headers.get('content-type'), 'image/webp');
  assert.match(small.headers.get('cache-control'), /immutable/);
  assert.equal((await sharp(small.data).metadata()).width, 480);
  const bad = await h.call('POST', 'image-upload', { raw: Buffer.from('<svg onload=alert(1)>'), token: staff, headers: { 'Content-Type': 'image/png' } });
  assert.equal(bad.status, 400);
});

test('მაღაზიის პარამეტრები: ცარიელი ინფორმაცია არ ჩანს, შევსებული ჩანს სანიტიზებულად', async () => {
  let s = (await h.get('store-settings')).data;
  assert.equal(s.contact.phone, '');
  assert.deepEqual(s.availablePages, []);
  const upd = await h.put('store-settings-update', { contact: { phone: '+995 32 2000000' }, pages: { returns: '<p>14 დღე</p><script>x</script>' }, faq: [{ question: 'Q', answer: 'A' }, { question: '' }] }, { token: staff });
  assert.equal(upd.status, 200);
  s = (await h.get('store-settings')).data;
  assert.deepEqual([s.contact.phone, s.availablePages, s.hasFaq], ['+995 32 2000000', ['returns'], true]);
  assert.equal((await h.get('store-page/returns')).data.content, '<p>14 დღე</p>');
  assert.equal((await h.get('store-page/constructor')).status, 404);
});

test('sitemap და robots; გვერდის meta/JSON-LD', async () => {
  const map = (await h.get('/sitemap.xml')).data;
  assert.match(map, /http:\/\/shop\.test\/product\/iphone-15/);
  assert.doesNotMatch(map, /secret|\/hidden/);
  assert.match((await h.get('/robots.txt')).data, /Disallow: \/checkout/);
  const { render, resolvePage } = require('../services/seo');
  const page = await resolvePage('/product/iphone-15');
  const html = render('<head><title>x</title><meta property="og:title" content="" /></head><body><div id="root"></div></body>', page);
  assert.match(html, /<title>iPhone 15 - Arigato<\/title>/);
  assert.match(html, /"@type":"Product"/);
  assert.doesNotMatch(html, /aggregateRating/);
  assert.equal(await resolvePage('/product/secret'), null);
  assert.equal((await resolvePage('/checkout')).noindex, true);
});
