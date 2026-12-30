/* ეტაპი E: გვერდები, კითხვები, მთავარი გვერდი, მედია, პარამეტრები, ტექნიკური რეჟიმი */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const sharp = require('sharp');
const h = require('./helpers');
const { orderBody, line } = h;

let admin, editor;
const as = () => ({ token: admin.token });
const code = (r) => [r.status, r.data.code];
const pic = (color, size = 60) => sharp({ create: { width: size, height: size, channels: 3, background: color } }).png().toBuffer();
const upload = (raw, name, who = as(), query = '') => h.post(`media-upload?name=${encodeURIComponent(name)}${query}`, undefined, { ...who, raw, headers: { 'Content-Type': 'image/png' } });
const section = async (name, values, who = as()) => h.put(`store-settings-section-update/${name}`, { values, revision: (await h.get('store-settings-full', as())).data.revision }, who);

before(async () => {
  await h.start();
  admin = await h.makeStaff();
  editor = await h.makeStaff({ permissions: ['pages.create', 'pages.update', 'homepage.update', 'media.upload'] });
});
after(h.stop);

test('გვერდი: მონახაზი საიტზე არ ჩანს, გამოქვეყნება ვერსიას ქმნის, რედაქტირება გამოქვეყნებულს არ ცვლის, აღდგენა', async () => {
  const { data: page } = await h.post('page-create', { slug: 'about', title: 'შესახებ', titleEn: 'About', content: '<h2>ვერსია 1</h2><script>x</script><table><tr><td>1</td></tr></table>', contentEn: '<p>One</p>' }, editor);
  assert.doesNotMatch(page.draft.content, /script/);
  assert.match(page.draft.content, /<table>/);
  assert.equal((await h.get('store-page/about')).data.content, '');
  assert.equal((await h.post(`page-publish/${page._id}`, {}, editor)).status, 403);
  assert.equal((await h.post(`page-publish/${page._id}`, {}, as())).data.version, 1);
  assert.match((await h.get('store-page/about')).data.content, /ვერსია 1/);
  await h.put(`page-update/${page._id}`, { content: '<p>ვერსია 2</p>' }, editor);
  assert.match((await h.get('store-page/about')).data.content, /ვერსია 1/);
  await h.post(`page-publish/${page._id}`, {}, as());
  assert.match((await h.get('store-page/about')).data.content, /ვერსია 2/);
  await h.post(`page-revision-restore/${page._id}`, { version: 1 }, as());
  assert.match((await h.get('store-page/about')).data.content, /ვერსია 2/);
  assert.match((await h.get(`page-admin-details/${page._id}`, as())).data.draft.content, /ვერსია 1/);
  assert.equal((await h.put(`page-update/${page._id}`, { slug: 'other' }, as())).status, 409); // ბმულები არ უნდა გაფუჭდეს
  assert.deepEqual(code(await h.put(`page-update/${page._id}`, { title: 'ძველი', updatedAt: new Date(0).toISOString() }, as())), [409, 'EDIT_CONFLICT']);
  assert.equal((await h.post(`page-unpublish/${page._id}`, {}, as())).status, 200);
  assert.equal((await h.get('store-page/about')).data.content, '');
});

test('მისამართი: სისტემური, გამეორებული და არასწორი უარყოფილია', async () => {
  for (const slug of ['checkout', 'admin', 'API', 'Has Space', '../x', '']) assert.equal((await h.post('page-create', { slug, title: 'x' }, as())).status, 400, slug);
  assert.equal((await h.post('page-create', { slug: 'sizes', title: 'ზომები' }, as())).status, 201);
  assert.ok([400, 409].includes((await h.post('page-create', { slug: 'sizes', title: 'ზომები' }, as())).status));
  assert.equal((await h.get('store-page/sizes')).status, 404);
});

test('თანხმობის გვერდი: შეკვეთაში ვერსია იწერება, საიტიდან მოხსნა დაბლოკილია', async () => {
  const { data: page } = await h.post('page-create', { slug: 'terms', title: 'წესები', content: '<p>წესები</p>', checkoutAcknowledgement: true }, as());
  await h.post(`page-publish/${page._id}`, {}, as());
  const p = await h.makeProduct();
  const { data } = await h.post('order-create', orderBody([line(p)]), await h.makeBuyer());
  const order = await h.Order.findById(data._id).lean();
  assert.deepEqual(order.acknowledgements.map((a) => [a.slug, a.version, a.language]), [['terms', 1, 'ka']]);
  assert.equal((await h.post(`page-unpublish/${page._id}`, {}, as())).status, 409);
  assert.equal((await h.post(`page-archive/${page._id}`, {}, as())).status, 409);
  assert.equal((await h.put(`page-update/${page._id}`, { checkoutAcknowledgement: false }, editor)).status, 403);
  assert.ok((await h.get('page-list')).data.some((x) => x.slug === 'terms'));
});

test('კითხვები: მხოლოდ აქტიური, რიგით; ძველი სია ჩანაწერების გარეშე მოქმედებს', async () => {
  await h.StoreSettings.updateOne({ key: 'store' }, { $set: { faq: [{ question: 'ძველი', answer: 'პასუხი' }] } }, { upsert: true });
  require('../utils/configCache').clear?.();
  assert.equal((await h.get('store-page/faq')).data.faq[0].question, 'ძველი');
  for (const [question, order, isActive] of [['ბ', 2, true], ['ა', 1, true], ['დამალული', 0, false]]) assert.equal((await h.post('faq-create', { question, answer: 'პ', category: 'მიწოდება', order, isActive }, as())).status, 201);
  assert.deepEqual((await h.get('store-page/faq')).data.faq.map((f) => f.question), ['ა', 'ბ']);
});

test('მთავარი: ნაგულისხმევი, მონახაზი, გამოქვეყნება, განრიგი, აღდგენა, კონფლიქტი', async () => {
  const p = await h.makeProduct({ price: 10 });
  const original = (await h.get('homepage')).data.sections.map((s) => s.key);
  assert.deepEqual(original.slice(0, 3), ['hero', 'categories', 'benefits']);
  const { data: doc } = await h.get('homepage-admin', as());
  const manual = { key: 'my-picks', type: 'products', title: 'ჩემი არჩევანი', titleEn: 'My picks', source: { kind: 'manual', products: [p._id] }, limit: 5, isActive: true };
  const later = { key: 'soon', type: 'info', title: 'მალე', content: '<p>მალე</p>', isActive: true, startsAt: new Date(Date.now() + 86400000) };
  const sections = [manual, later, ...doc.sections.slice(0, 2)];
  const saved = await h.put('homepage-update', { sections, revision: doc.revision }, editor);
  assert.deepEqual([saved.status, saved.data.hasChanges], [200, true]);
  assert.deepEqual((await h.get('homepage')).data.sections.map((s) => s.key), original);
  assert.deepEqual(code(await h.put('homepage-update', { sections, revision: doc.revision }, as())), [409, 'EDIT_CONFLICT']);
  assert.equal((await h.post('homepage-publish', { revision: saved.data.revision }, editor)).status, 403);
  assert.equal((await h.post('homepage-publish', { revision: saved.data.revision }, as())).status, 200);
  assert.deepEqual((await h.get('homepage')).data.sections.map((s) => s.key), ['my-picks', 'hero', 'categories']);
  assert.equal((await h.get('homepage')).data.sections[0].source, undefined);
  assert.deepEqual((await h.get('homepage-products/my-picks')).data.map((x) => x._id), [String(p._id)]);
  assert.equal((await h.get('homepage-products/hero')).status, 404);
  await h.Product.updateOne({ _id: p._id }, { $set: { isActive: false } });
  assert.deepEqual((await h.get('homepage-products/my-picks')).data, []);
  const bad = async (s) => (await h.put('homepage-update', { sections: [s], revision: (await h.get('homepage-admin', as())).data.revision }, as())).status;
  assert.deepEqual([await bad({ ...manual, type: 'script' }), await bad({ ...manual, link: 'javascript:alert(1)' }), await bad({ ...manual, source: { kind: 'sql' } }), await bad({ ...manual, limit: 500 }), await bad({ type: 'image' })], [400, 400, 400, 400, 400]);
  const { revision } = (await h.get('homepage-admin', as())).data;
  const restored = await h.post('homepage-restore', { version: 'default', revision }, as());
  assert.deepEqual(restored.data.sections.map((s) => s.key), original);
});

test('მედია: ფორმატი შიგთავსით, დუბლიკატი, ძიება, გამოყენება ბლოკავს წაშლას, არქივი', async () => {
  const { data: img, status } = await upload(await pic('blue'), 'ზღვა.png', editor, '&folder=ზაფხული');
  assert.deepEqual([status, img.mimeType, img.folder, img.uploadedBy.name.length > 0, img.hash, img.large], [201, 'image/png', 'ზაფხული', true, undefined, undefined]);
  assert.deepEqual(((r) => [r.status, r.data._id, r.data.created])(await upload(await pic('blue'), 'სხვა.png')), [200, img._id, false]);
  for (const bad of ['<svg xmlns="http://www.w3.org/2000/svg"/>', '<html></html>', 'MZ....']) assert.equal((await upload(Buffer.from(bad), 'photo.png')).status, 400);
  assert.equal((await upload(await pic('red', 8), 'tiny.png')).status, 400);
  assert.equal((await upload(await pic('red'), 'x.png', await h.makeStaff({ permissions: ['media.view'] }))).status, 403);
  assert.deepEqual((await h.get(`media-list?search=${encodeURIComponent('ზღვა')}&folder=${encodeURIComponent('ზაფხული')}&type=image/png`, as())).data.items.map((i) => i._id), [img._id]);
  const product = await h.makeProduct({ image: img.url, images: [img.url] });
  const { usage } = (await h.get(`media-details/${img._id}`, as())).data;
  assert.deepEqual(usage.map((u) => [u.type, String(u.id)]), [['product', String(product._id)]]);
  assert.deepEqual(code(await h.del(`media-delete/${img._id}`, as())), [409, 'MEDIA_IN_USE']);
  await h.put(`media-status-update/${img._id}`, { archived: true }, as());
  assert.equal((await h.get('media-list', as())).data.items.some((i) => i._id === img._id), false);
  assert.equal((await h.get(`image/${img._id}`)).status, 200); // არსებული ბმული მუშაობს
  await h.Product.deleteOne({ _id: product._id });
  assert.equal((await h.del(`media-delete/${img._id}`, as())).status, 200);
  assert.equal((await h.get(`image/${img._id}`)).status, 404);
});

test('პარამეტრები: უფლება სექციით, ვალიდაცია, პარალელური ცვლილება, ისტორია; საიდუმლო არ გადის', async () => {
  const commerce = await h.makeStaff({ permissions: ['settings.commerce.update'] });
  assert.equal((await section('commerce', { minOrderAmount: 25 }, commerce)).status, 200);
  assert.equal((await section('general', { name: 'x' }, commerce)).status, 403);
  const { revision } = (await h.get('store-settings-full', as())).data;
  const both = await Promise.all(['A', 'B'].map((name) => h.put('store-settings-section-update/general', { values: { name }, revision }, as())));
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 409]);
  for (const [name, values] of [['commerce', { minOrderAmount: -1 }], ['commerce', { maxItemQuantity: 0 }], ['commerce', { reservationMinutes: 5 }], ['commerce', { guestCart: 'yes' }], ['returns', { periodDays: 0 }], ['returns', { statuses: [] }], ['general', { supportEmail: 'bad' }], ['general', { logo: 'http://x/y.svg?<script>' }], ['maintenance', { enabled: true, message: '' }]])
    assert.equal((await section(name, values)).status, 400, `${name} ${JSON.stringify(values)}`);
  assert.equal((await section('unknown', {})).status, 404);
  await section('general', { jwtSecret: 'x', accessCodeHash: 'y' });
  assert.doesNotMatch(JSON.stringify(await h.StoreSettings.findOne({ key: 'store' }).lean()), /jwtSecret|accessCodeHash/);
  const history = (await h.get('store-settings-history?section=commerce', as())).data;
  assert.deepEqual([history[0].previous.minOrderAmount, history[0].next.minOrderAmount], [0, 25]);
  const p = await h.makeProduct({ price: 10 });
  assert.equal((await h.post('order-create', orderBody([line(p)]), await h.makeBuyer())).data.code, 'MIN_ORDER_AMOUNT');
  await section('commerce', { minOrderAmount: 0 });
  assert.doesNotMatch(JSON.stringify((await h.get('store-settings')).data), /revision|reservationMinutes/);
});

test('მოდულები სერვერზეც ითიშება', async () => {
  const buyer = await h.makeBuyer();
  const p = await h.makeProduct();
  await section('features', { wishlist: false, reviews: false, promotions: false });
  assert.deepEqual(code(await h.get('wishlist-list', buyer)), [403, 'FEATURE_DISABLED']);
  assert.deepEqual(code(await h.get(`review-list/${p._id}`)), [403, 'FEATURE_DISABLED']);
  await h.PromoCode.create({ code: 'OFF', type: 'percent', value: 10 });
  assert.notEqual((await h.post('order-create', orderBody([line(p)], { promoCode: 'OFF' }), buyer)).status, 201);
  assert.equal((await section('features', { wishlist: true, reviews: true, promotions: true })).status, 200);
  assert.equal((await h.get('wishlist-list', buyer)).status, 200);
});

test('ტექნიკური რეჟიმი: მაღაზია 503, პანელი, health, callback და სტატუსი მუშაობს; განრიგი', async () => {
  assert.equal((await section('maintenance', { enabled: true, message: 'ვმუშაობთ', messageEn: 'Maintenance', startsAt: new Date(Date.now() + 3600000) })).status, 200);
  assert.equal((await h.get('product-list')).status, 200); // ჯერ არ დაწყებულა
  await section('maintenance', { startsAt: null });
  const blocked = await h.get('product-list');
  assert.deepEqual([...code(blocked), blocked.data.messageEn], [503, 'MAINTENANCE', 'Maintenance']);
  assert.equal((await h.post('auth-login', { email: 'x@example.com', password: 'x' })).status, 503);
  assert.equal((await h.get('store-settings')).data.maintenance.active, true);
  assert.equal((await h.get('order-list', as())).status, 200);
  assert.equal((await h.get('/api/health')).status, 200);
  assert.notEqual((await h.post('/api/payments/callback/bog', {})).status, 503);
  assert.equal((await section('maintenance', { enabled: false })).status, 200);
  assert.equal((await h.get('product-list')).status, 200);
});
