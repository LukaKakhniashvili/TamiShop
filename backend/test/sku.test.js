const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

let admin;
let cat;
before(async () => {
  await h.start();
  admin = await h.makeStaff();
  cat = (await h.makeCategory())._id;
});
after(h.stop);

const as = (s = admin) => ({ token: s.token });
const create = (fields = {}, s) => h.post('product-create', { name: 'კოდი', category: cat, price: 10, ...fields }, as(s));
const update = (id, body, s) => h.put(`product-update/${id}`, body, as(s));
const options = (value) => [{ key: 'ფერი', value }];
const variant = (value, fields) => ({ options: options(value), price: 5, stockQuantity: 1, ...fields });

test('ავტომატური კოდი: პარალელურადაც უნიკალური; ვარიანტის კოდი მშობლიდან', async () => {
  const made = await Promise.all(Array.from({ length: 8 }, () => create()));
  const skus = made.map((r) => r.data.sku);
  assert.equal(new Set(skus).size, 8);
  assert.ok(skus.every((s) => /^ARG-\d{6}$/.test(s)), skus.join());
  const { data } = await create({ sku: 'PAR', variants: [variant('ა'), variant('ბ', { sku: 'PAR-01' }), variant('გ')] });
  assert.deepEqual(data.variants.map((v) => v.sku), ['PAR-02', 'PAR-01', 'PAR-03']);
  // ხელით დაკავებული კოდი გამოტოვებულია
  const { seq } = await h.Counter.findById('sku');
  const next = `ARG-${String(seq + 1).padStart(6, '0')}`;
  assert.equal((await create({ sku: next })).status, 201);
  assert.equal((await create()).data.sku, `ARG-${String(seq + 2).padStart(6, '0')}`);
});

test('ნორმალიზაცია, ფორმატი და უნიკალურობა პროდუქტებსა და ვარიანტებს შორის ერთად', async () => {
  assert.equal((await create({ sku: '  abc-1_x ' })).data.sku, 'ABC-1_X');
  for (const sku of ['ა', 'A B', '-A', 'A/B', 'A'.repeat(65), '<b>']) assert.deepEqual((await create({ sku })).data.code, 'SKU_INVALID', sku);
  const parent = (await create({ sku: 'UNI', variants: [variant('ა', { sku: 'UNI-A' })] })).data;
  for (const body of [{ sku: 'uni' }, { sku: 'UNI-a' }, { variants: [variant('ა', { sku: 'UNI' })] }, { sku: 'SELF', variants: [variant('ა', { sku: 'self' })] }, { variants: [variant('ა', { sku: 'Z1' }), variant('ბ', { sku: 'z1' })] }]) {
    const r = await create(body);
    assert.deepEqual([r.status, r.data.code], [409, 'SKU_DUPLICATE'], JSON.stringify(body));
  }
  const race = await Promise.all([1, 2, 3, 4].map(() => create({ sku: 'RACE' })));
  assert.deepEqual(race.map((r) => r.status).sort(), [201, 409, 409, 409]);
  assert.equal(await h.Product.countDocuments({ sku: 'RACE' }), 1);
  assert.equal(parent.variants[0].sku, 'UNI-A');
});

test('შეცვლა: აუდიტი, ძველი კოდი დაკავებულია, იმავე პროდუქტს უბრუნდება; გასუფთავება აკრძალულია', async () => {
  const { data: p } = await create({ sku: 'CH-1' });
  assert.equal((await update(p._id, { sku: 'CH-2' })).data.sku, 'CH-2');
  assert.equal((await create({ sku: 'CH-1' })).data.code, 'SKU_DUPLICATE');
  const log = await h.waitFor(() => h.StaffAudit.findOne({ action: 'product-sku-change', target: p._id }));
  assert.deepEqual([log.previous.product, log.next.product], ['CH-1', 'CH-2']);
  assert.equal((await update(p._id, { sku: '' })).data.code, 'SKU_REQUIRED');
  assert.equal((await update(p._id, { sku: 'CH-1' })).status, 200);
  assert.equal((await h.del(`product-delete/${p._id}`, as())).status, 200);
  assert.equal((await create({ sku: 'CH-2' })).data.code, 'SKU_DUPLICATE');
});

test('ძველი პროდუქტი: არასწორი, მაგრამ უცვლელი კოდი შენახვას არ უშლის; დაურეგისტრირებელი კოდიც დაცულია', async () => {
  const old = await h.makeProduct({ category: cat, sku: 'old code/1' });
  assert.equal((await update(old._id, { name: 'ახალი სახელი', sku: 'old code/1' })).status, 200);
  const legacy = await h.makeProduct({ category: cat, sku: 'legacy-1' });
  assert.equal((await create({ sku: 'LEGACY-1' })).data.code, 'SKU_DUPLICATE');
  const none = await h.makeProduct({ category: cat });
  assert.equal((await update(none._id, { name: 'კოდის გარეშე' })).data.sku, undefined); // ძველს თავისით არ ენიჭება
  assert.ok(legacy);
});

test('გენერაცია, ძიება, დალაგება და უფლება', async () => {
  const gen = await h.post('product-sku-generate', { count: 3 }, as());
  assert.equal(new Set(gen.data.skus).size, 3);
  assert.deepEqual((await h.post('product-sku-generate', { parent: 'GEN-X', count: 2, exclude: ['GEN-X-01'] }, as())).data.skus, ['GEN-X-02', 'GEN-X-03']);
  const manager = await h.makeStaff({ role: 'manager' });
  assert.equal((await h.post('product-sku-generate', {}, as(manager))).status, 403);
  assert.equal((await create({ sku: 'MAN-1' }, manager)).status, 403);
  const auto = await create({}, manager); // ავტომატური კოდი უფლებას არ მოითხოვს
  assert.deepEqual([auto.status, /^ARG-/.test(auto.data.sku)], [201, true], JSON.stringify(auto.data));
  assert.equal((await update(auto.data._id, { sku: 'MAN-2' }, manager)).status, 403);

  const found = async (query) => (await h.get(`product-admin-list?${query}`, as())).data.products.map((p) => p.sku);
  assert.deepEqual(await found('sku=UNI-A'), ['UNI']);
  assert.deepEqual(await found('search=uni-a'), ['UNI']);
  const sorted = (await found('sort=sku_asc&limit=50')).filter(Boolean);
  assert.deepEqual(sorted, [...sorted].sort((a, b) => (a.toUpperCase() < b.toUpperCase() ? -1 : 1)));
});

test('მაღაზია: SKU ჩანს პროდუქტზე, კალათასა და შეკვეთაში', async () => {
  const p = (await create({ sku: 'SHOP', stockQuantity: undefined, variants: [variant('ა', { sku: 'SHOP-A' })] })).data;
  const line = h.line(p, 1, p.variants[0]._id);
  assert.equal((await h.get(`product-details/${p._id}`)).data.variants[0].sku, 'SHOP-A');
  assert.equal((await h.post('cart-quote', { items: [line] })).data.lines[0].sku, 'SHOP-A');
  const buyer = await h.makeBuyer();
  const { data: order } = await h.post('order-create', h.orderBody([line]), as(buyer));
  await update(p._id, { variants: [{ ...p.variants[0], sku: 'SHOP-B' }] });
  assert.equal((await h.get(`order-details/${order._id}`, as(buyer))).data.items[0].sku, 'SHOP-A'); // ძველი შეკვეთა უცვლელია
});
