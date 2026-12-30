const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

const V = 'categories.attributes.view';
const M = 'categories.attributes.manage';
let admin;
const as = (s = admin) => ({ token: s.token });
const attr = (key, fields = {}) => ({ key, label: key, ...fields });
const list = (...values) => values.map(([value, valueEn]) => ({ value, valueEn }));
const setAttributes = (c, filterConfiguration, extra = {}, who = admin) => h.put(`category-update/${c._id}`, { filterConfiguration, ...extra }, as(who));
const details = async (query, who = admin) => (await h.get(`category-attribute-details?${query}`, as(who))).data;
const effective = async (c) => Object.fromEntries((await details(`category=${c._id}`)).attributes.map((a) => [a.key, a]));
const ok = (r, status = 200) => {
  assert.equal(r.status, status, JSON.stringify(r.data));
  return r.data;
};
const auditOf = (action, target) => h.waitFor(() => h.StaffAudit.findOne({ action, target: String(target) }).sort({ _id: -1 }).lean());
const values = (p) => p.attributes.map((a) => [a.key, a.value]);
const card = async (p) => (await h.get(`product-details/${p._id}`)).data.cardSpecs.map((s) => s.value);
const facet = async (query, key) => (await h.get(`product-facets?${query}`)).data.attributes.find((a) => a.key === key);
const names = async (query) => (await h.get(`product-list?${query}`)).data.products.map((p) => p.name).sort();

before(async () => {
  await h.start();
  admin = await h.makeStaff();
});
after(h.stop);

test('ყველა ტიპი: შექმნა, რედაქტირება და შემოწმება', async () => {
  const c = await h.makeCategory();
  const all = [
    attr('მასალა'),
    attr('წონა', { type: 'number', unit: 'კგ', unitEn: 'kg', min: 0, max: 50 }),
    attr('წყალგამძლე', { type: 'boolean', labelEn: 'Waterproof' }),
    attr('ram', { type: 'single', label: 'ოპერატიული', labelEn: 'RAM', values: list(['8 GB'], ['16 GB']) }),
    attr('ფერი', { type: 'multi', values: list(['შავი', 'Black'], ['თეთრი', 'White']) }),
    attr('ზომა', { type: 'range', min: 20, max: 60 }),
  ];
  ok(await setAttributes(c, all));
  const saved = await effective(c);
  assert.deepEqual(Object.values(saved).map((a) => a.type), ['text', 'number', 'boolean', 'single', 'multi', 'range']);
  assert.deepEqual(saved['ფერი'].values, list(['შავი', 'Black'], ['თეთრი', 'White']));
  assert.equal(saved['წონა'].max, 50);

  const bad = async (row, code = 'ATTRIBUTE_INVALID', status = 400) => {
    const r = await setAttributes(c, [...all, row].flat());
    assert.deepEqual([r.status, r.data.code], [status, code], JSON.stringify(r.data));
  };
  await bad({ key: 'x' }); // სახელის გარეშე
  await bad({ label: 'x' }); // იდენტიფიკატორის გარეშე
  await bad(attr('a/b'));
  await bad(attr('x', { type: 'color' }));
  await bad(attr('x', { type: 'single', values: [] }));
  await bad(attr('x', { type: 'single', values: list(['8 GB'], ['8gb']) }));
  await bad(attr('x', { type: 'number', min: 5, max: 1 }));
  await bad(attr('x', { order: -1 }));
  await bad(attr('RAM'), 'ATTRIBUTE_DUPLICATE');
  assert.equal(Object.keys(await effective(c)).length, 6);
});

test('ძველი კონფიგურაცია (key, label, unit) უცვლელად მუშაობს', async () => {
  const c = await h.makeCategory({ filterConfiguration: [{ key: 'ram', label: 'RAM', unit: 'GB' }] });
  const p = await h.makeProduct({ category: c._id, attributes: [{ key: 'ram', value: '8' }] });
  const f = await facet(`category=${c.slug}`, 'ram');
  assert.deepEqual([f.type, f.values], ['text', [{ value: '8', label: '8 GB', labelEn: '', count: 1 }]]);
  assert.deepEqual(await card(p), []);
});

test('მემკვიდრეობა: გადაფარვა, გამორთვა, აღდგენა, იდენტიფიკატორის უნიკალურობა', async () => {
  const root = await h.makeCategory({ name: 'ტექნიკა' });
  const child = await h.makeCategory({ parentId: root._id });
  const leaf = await h.makeCategory({ parentId: child._id });
  ok(await setAttributes(root, [attr('ram', { label: 'ოპერატიული', order: 0, showOnCard: true }), attr('ფერი', { order: 1 })]));
  let inherited = (await effective(leaf)).ram;
  assert.deepEqual([inherited.inherited, inherited.sourceName, inherited.showOnCard, inherited.overrides], [true, 'ტექნიკა', true, {}]);

  // გადაფარვა მხოლოდ ჩვენების პარამეტრებს ეხება: სახელი და ტიპი მშობლისაა
  ok(await setAttributes(child, [{ key: 'ram', override: true, label: 'სხვა', type: 'number', showOnCard: false, order: 5 }, attr('ეკრანი', { type: 'number', order: 3 })]));
  assert.deepEqual((await details(`category=${child._id}`)).attributes.map((a) => a.key), ['ფერი', 'ეკრანი', 'ram']);
  inherited = (await effective(child)).ram;
  assert.deepEqual([inherited.label, inherited.type, inherited.showOnCard, inherited.overrides], ['ოპერატიული', 'text', false, { showOnCard: false, order: 5 }]);
  assert.equal((await effective(leaf)).ram.showOnCard, false); // გადაფარვა ქვემოთაც მოქმედებს
  assert.equal((await effective(root)).ram.showOnCard, true);

  // მშობელში გამორთული ქვეკატეგორიაში ვერ ჩაირთვება
  ok(await setAttributes(child, [{ key: 'ფერი', override: true, isActive: false }, attr('ეკრანი', { type: 'number' })]));
  ok(await setAttributes(leaf, [{ key: 'ფერი', override: true, isActive: true }]));
  assert.equal((await effective(leaf))['ფერი'].isActive, false);

  // მშობლის ტოლი მნიშვნელობა — ჩანაწერი ქრება
  ok(await setAttributes(child, [{ key: 'ფერი', override: true, isActive: true }, attr('ეკრანი', { type: 'number' })]));
  assert.deepEqual((await h.Category.findById(child._id).lean()).filterConfiguration.map((a) => a.key), ['ეკრანი']);

  assert.equal((await setAttributes(leaf, [attr('ram')])).data.code, 'ATTRIBUTE_DUPLICATE');
  const conflict = await setAttributes(root, [attr('ram'), attr('ფერი'), attr('ეკრანი')]);
  assert.deepEqual([conflict.status, conflict.data.code], [409, 'ATTRIBUTE_CONFLICT']);

  // ბარათის ლიმიტი უახლოესი კატეგორიიდან
  ok(await h.put(`category-update/${root._id}`, { cardSpecLimit: 2 }, as()));
  assert.equal((await details(`category=${leaf._id}`)).inheritedCardLimit, 2);
  assert.equal((await h.put(`category-update/${root._id}`, { cardSpecLimit: 9 }, as())).status, 400);
  // ახალი კატეგორიის ფორმა: მხოლოდ მშობელი
  assert.deepEqual((await details(`parent=${child._id}`)).inherited.map((a) => a.key).sort(), ['ram', 'ეკრანი', 'ფერი'].sort());
});

test('გავლენა: წაშლა, გამორთვა და მნიშვნელობის ამოღება დადასტურებას ითხოვს; პროდუქტის მონაცემი რჩება', async () => {
  const root = await h.makeCategory();
  const child = await h.makeCategory({ parentId: root._id });
  const color = attr('ფერი', { type: 'multi', values: list(['შავი'], ['თეთრი']) });
  ok(await setAttributes(root, [color, attr('ram')]));
  const p = await h.makeProduct({ name: 'შავი ტელეფონი', category: child._id, attributes: [{ key: 'ფერი', value: 'შავი' }, { key: 'ram', value: '8' }] });

  const reasons = async (rows) => {
    const r = await setAttributes(root, rows);
    assert.deepEqual([r.status, r.data.code], [409, 'ATTRIBUTE_IMPACT']);
    return r.data.impact.map((i) => [i.key, i.reason, i.products, i.examples[0]]);
  };
  assert.deepEqual(await reasons([color]), [['ram', 'removed', 1, 'შავი ტელეფონი']]);
  assert.deepEqual(await reasons([color, attr('ram', { isActive: false })]), [['ram', 'disabled', 1, 'შავი ტელეფონი']]);
  assert.deepEqual(await reasons([{ ...color, values: list(['თეთრი']) }, attr('ram')]), [['ფერი', 'values', 1, 'შავი ტელეფონი']]);
  assert.deepEqual(await reasons([color, attr('ram'), attr('cpu', { required: true })]), [['cpu', 'required', 1, 'შავი ტელეფონი']]);
  assert.ok((await effective(child)).ram.isActive); // უარყოფილი ცვლილება არ შენახულა

  ok(await setAttributes(root, [color], { confirmAttributeImpact: true }));
  assert.deepEqual(values(await h.Product.findById(p._id)), [['ფერი', 'შავი'], ['ram', '8']]);
  assert.equal(await facet(`category=${root.slug}`, 'ram'), undefined);
  ok(await setAttributes(root, [color, attr('ram')])); // დაბრუნებისას მნიშვნელობა ისევ ჩანს
  assert.equal((await facet(`category=${root.slug}`, 'ram')).values[0].count, 1);
  // კატეგორიის გადატანა ისეთ ადგილას, სადაც მახასიათებელი აღარ არის
  assert.equal((await h.put(`category-update/${child._id}`, { parentId: null }, as())).data.code, 'ATTRIBUTE_IMPACT');
});

test('პროდუქტი: სავალდებულო, დასაშვები მნიშვნელობა, დიაპაზონი, ორი ენა, ერთი მნიშვნელობა', async () => {
  const c = await h.makeCategory();
  ok(await setAttributes(c, [
    attr('ram', { type: 'single', required: true, values: list(['8 GB'], ['16 GB']) }),
    attr('ფერი', { type: 'multi', values: list(['შავი', 'Black'], ['თეთრი', 'White']) }),
    attr('წონა', { type: 'number', unit: 'კგ', max: 50 }), attr('ზომა', { type: 'range' }), attr('nfc', { type: 'boolean' }), attr('მასალა'),
  ]));
  const create = (attributes) => h.post('product-create', { name: 'ტესტი', category: c._id, price: 10, stockQuantity: 5, attributes }, as());
  const codes = async (...attributes) => {
    const r = await create([{ key: 'ram', value: '8 GB' }, ...attributes]);
    assert.deepEqual([r.status, r.data.code], [400, 'ATTRIBUTES_INVALID'], JSON.stringify(r.data));
    return r.data.issues.map((i) => i.code);
  };
  assert.deepEqual((await create([])).data.issues.map((i) => i.code), ['ATTRIBUTE_REQUIRED']);
  assert.deepEqual(await codes({ key: 'ფერი', value: 'მწვანე' }, { key: 'წონა', value: 'მძიმე' }, { key: 'ზომა', value: '9-3' }, { key: 'nfc', value: 'შეიძლება' }, { key: 'უცნობი', value: '1' }), ['ATTRIBUTE_VALUE', 'ATTRIBUTE_NUMBER', 'ATTRIBUTE_RANGE', 'ATTRIBUTE_BOOLEAN', 'ATTRIBUTE_UNKNOWN']);
  assert.deepEqual(await codes({ key: 'წონა', value: '99' }, { key: 'ram', value: '16 GB' }), ['ATTRIBUTE_SINGLE', 'ATTRIBUTE_LIMITS'].reverse());

  const p = ok(await create([{ key: 'ram', value: '16gb' }, { key: 'ფერი', value: 'black' }, { key: 'ფერი', value: 'თეთრი' }, { key: 'წონა', value: '1,5 კგ' }, { key: 'ზომა', value: '36 - 42' }, { key: 'nfc', value: 'კი' }, { key: 'მასალა', value: 'ხე', valueEn: 'Wood' }]), 201);
  const stored = await h.Product.findById(p._id).lean();
  assert.deepEqual(stored.attributes.map((a) => [a.key, a.value, a.valueEn || '']), [['ram', '16 GB', ''], ['ფერი', 'შავი', 'Black'], ['ფერი', 'თეთრი', 'White'], ['წონა', '1.5', ''], ['ზომა', '36-42', ''], ['nfc', 'true', ''], ['მასალა', 'ხე', 'Wood']]);
  assert.deepEqual([stored.variants.length, stored.stockQuantity, stored.price], [0, 5, 10]); // ვარიანტი თვითონ არ იქმნება
});

test('კატეგორიის შეცვლა პროდუქტის მნიშვნელობებს არ შლის; შეუსაბამო დამალულია', async () => {
  const [a, b] = [await h.makeCategory(), await h.makeCategory()];
  ok(await setAttributes(a, [attr('ram', { showOnCard: true }), attr('ფერი', { showOnCard: true })]));
  ok(await setAttributes(b, [attr('ფერი', { showOnCard: true })]));
  const p = await h.makeProduct({ category: a._id, attributes: [{ key: 'ram', value: '8 GB' }, { key: 'ფერი', value: 'შავი' }] });
  assert.deepEqual(await card(p), ['8 GB', 'შავი']);
  ok(await h.put(`product-update/${p._id}`, { category: b._id }, as()));
  assert.deepEqual(values(await h.Product.findById(p._id)), [['ram', '8 GB'], ['ფერი', 'შავი']]);
  assert.deepEqual(await card(p), ['შავი']);
  ok(await h.put(`product-update/${p._id}`, { category: a._id }, as()));
  assert.deepEqual(await card(p), ['8 GB', 'შავი']);
  // მახასიათებლების გარეშე პროდუქტი ჩვეულებრივ მუშაობს
  const plain = await h.makeProduct({ category: a._id });
  assert.deepEqual(await card(plain), []);
  ok(await h.put(`product-update/${plain._id}`, { name: 'ახალი სახელი' }, as()));
});

test('ფილტრები: ან / და, დიაპაზონი, რაოდენობა, გვერდები, დალაგება, მშობელი კატეგორია', async () => {
  const root = await h.makeCategory();
  const [phones, shirts] = [await h.makeCategory({ parentId: root._id }), await h.makeCategory({ parentId: root._id })];
  ok(await setAttributes(root, [attr('ფერი', { type: 'multi', values: list(['შავი', 'Black'], ['თეთრი', 'White'], ['ლურჯი', 'Blue']), filterOrder: 1 })]));
  ok(await setAttributes(phones, [attr('ram', { type: 'number', unit: 'GB', filterOrder: 0 }), attr('ეკრანი', { type: 'range', unit: '"', filterOrder: 2 }), attr('შიდა', { filterable: false })]));
  const add = (name, category, price, ...rows) => h.makeProduct({ name, category: category._id, price, attributes: rows.map(([key, value]) => ({ key, value })) });
  await add('ა', phones, 100, ['ფერი', 'შავი'], ['ram', '8'], ['ეკრანი', '6.1'], ['შიდა', 'x']);
  await add('ბ', phones, 200, ['ფერი', 'თეთრი'], ['ram', '16'], ['ეკრანი', '6.7']);
  await add('გ', phones, 300, ['ფერი', 'შავი'], ['ფერი', 'თეთრი'], ['ram', '8'], ['ეკრანი', '5-5.5']);
  await add('დ', shirts, 50, ['ფერი', 'ლურჯი']);
  const q = (o, c = root) => new URLSearchParams([['category', c.slug], ...Object.entries(o).flatMap(([k, v]) => [v].flat().map((x) => [k, x]))]).toString();

  const filters = (await h.get(`product-facets?${q({}, phones)}`)).data.attributes;
  assert.deepEqual(filters.map((f) => f.key), ['ram', 'ფერი', 'ეკრანი']);
  assert.deepEqual(filters[0].values.map((v) => [v.value, v.label, v.count]), [['8', '8 GB', 2], ['16', '16 GB', 1]]);
  assert.deepEqual(filters[1].values.map((v) => [v.label, v.labelEn, v.count]), [['შავი', 'Black', 2], ['თეთრი', 'White', 2]]); // უპროდუქტო ლურჯი არ ჩანს
  assert.deepEqual([filters[2].min, filters[2].max], [5, 6.7]);
  // მშობელი: მხოლოდ მოქმედი ფილტრები, შთამომავლების პროდუქტებით
  assert.equal((await facet(q({}), 'ფერი')).values.length, 3);
  assert.deepEqual((await h.get(`product-facets?${q({}, shirts)}`)).data.attributes.map((f) => f.key), ['ფერი']);

  assert.deepEqual(await names(q({ 'attr.ფერი': ['შავი', 'ლურჯი'] })), ['ა', 'გ', 'დ']);
  assert.deepEqual(await names(q({ 'attr.ფერი': ['შავი', 'თეთრი'], 'attr.ram': '8' })), ['ა', 'გ']);
  assert.deepEqual(await names(q({ 'attr.ეკრანი.min': '6', 'attr.ეკრანი.max': '6.5' })), ['ა']);
  assert.deepEqual(await names(q({ 'attr.ეკრანი.min': '5.2' })), ['ა', 'ბ', 'გ']);
  assert.deepEqual(await names(q({ 'attr.შიდა': 'x' })), []); // არაფილტრირებადი მახასიათებლით ფილტრაცია შეუძლებელია
  // საკუთარი ფილტრი თავის რაოდენობას არ ზღუდავს, სხვებისას — კი
  assert.deepEqual((await facet(q({ 'attr.ram': '16' }, phones), 'ram')).values.map((v) => v.count), [2, 1]);
  assert.deepEqual((await facet(q({ 'attr.ram': '16' }, phones), 'ფერი')).values.map((v) => v.label), ['თეთრი']);

  const page = (n) => h.get(`product-list?${q({ 'attr.ფერი': ['შავი', 'თეთრი'], sort: 'price_desc', limit: 2, page: n })}`).then((r) => r.data);
  assert.deepEqual([(await page(1)).products.map((p) => p.name), (await page(2)).products.map((p) => p.name), (await page(1)).total], [['გ', 'ბ'], ['ა'], 3]);
});

test('ვარიანტები: ფილტრი და ბარათი მხოლოდ რეალურ ვარიანტს ეყრდნობა', async () => {
  const c = await h.makeCategory();
  ok(await setAttributes(c, [attr('ფერი', { showOnCard: true })]));
  const option = (value) => [{ key: 'ფერი', value }];
  const p = await h.makeProduct({ category: c._id, attributes: [{ key: 'ფერი', value: 'ოქროსფერი' }], variants: [{ options: option('შავი'), price: 1, stockQuantity: 1 }, { options: option('თეთრი'), price: 1, stockQuantity: 1, isActive: false }] });
  assert.deepEqual((await facet(`category=${c.slug}`, 'ფერი')).values.map((v) => v.value), ['შავი']);
  const usage = (await details(`category=${c._id}`)).usage['ფერი'];
  assert.deepEqual([usage.products, usage.values.map((v) => v.value)], [1, ['შავი']]);
  assert.deepEqual(await card(p), ['შავი']);
});

test('ბარათი და პროდუქტის გვერდი: რიგი, ლიმიტი, ერთეული, ორი ენა, ცარიელი და უაზრო მნიშვნელობა', async () => {
  const c = await h.makeCategory();
  ok(await setAttributes(c, [
    attr('ram', { type: 'number', unit: 'GB', showOnCard: true, cardOrder: 2, cardSuffix: 'RAM', showInDetails: true, labelEn: 'Memory' }),
    attr('cpu', { showOnCard: true, cardOrder: 1 }),
    attr('მოცულობა', { type: 'number', unit: 'მლ', unitEn: 'ml', showOnCard: true, cardOrder: 3 }),
    attr('nfc', { type: 'boolean', label: 'NFC', showOnCard: true, cardOrder: 4 }),
    attr('მასალა', { showOnCard: true, cardOrder: 5 }),
  ]));
  const make = (o, extra = {}) => h.makeProduct({ category: c._id, attributes: Object.entries(o).map(([key, value]) => ({ key, value })), ...extra });
  const p = await make({ ram: '16', cpu: 'Core i7', მოცულობა: '100', nfc: 'true', მასალა: 'ხე' });
  const shown = (await h.get(`product-details/${p._id}`)).data;
  assert.deepEqual(shown.cardSpecs.map((s) => [s.value, s.valueEn]), [['Core i7', ''], ['16 GB RAM', ''], ['100 მლ', '100 ml']]);
  assert.deepEqual(shown.attributeDetails, [{ key: 'ram', label: 'ram', labelEn: 'Memory', value: '16 GB', valueEn: '16 GB' }]);
  assert.equal(shown.attributes, undefined);
  assert.deepEqual(await card(await make({ cpu: 'N/A', ram: '8', nfc: 'false', მასალა: '-' })), ['8 GB RAM']);
  assert.deepEqual(await card(await make({ nfc: 'true' })), ['NFC']);
  ok(await h.put(`category-update/${c._id}`, { cardSpecLimit: 5 }, as()));
  assert.equal((await card(p)).length, 5);
  // თავისუფალ მახასიათებელში უკვე ნაჩვენები მეორედ არ ჩანს
  assert.deepEqual((await h.get(`product-details/${(await make({ ram: '8' }, { specifications: [{ key: 'Memory', value: '8 GB' }] }))._id}`)).data.attributeDetails, []);
  // სია, რჩეულები და რეკომენდაცია ერთსა და იმავე სტრიქონს აბრუნებს
  assert.ok((await h.get(`product-list?category=${c.slug}`)).data.products.every((x) => Array.isArray(x.cardSpecs) && x.attributes === undefined && x.search === undefined && x.searchText === undefined));
});

test('უფლებები: ნახვა, მართვა, ჩართვა, ფილტრი და ბარათი ცალ-ცალკე; მენეჯერს არცერთი აქვს', async () => {
  const c = await h.makeCategory();
  const rows = [attr('ram')];
  ok(await setAttributes(c, rows));
  const manager = await h.makeStaff({ role: 'manager' });
  assert.equal((await h.get(`category-attribute-details?category=${c._id}`, as(manager))).status, 403);
  assert.equal((await setAttributes(c, [attr('ram', { label: 'სხვა' })], {}, manager)).status, 403);
  assert.ok((await h.get('category-admin-list', as(manager))).data.every((x) => x.filterConfiguration === undefined));
  ok(await h.put(`category-update/${c._id}`, { name: 'მენეჯერის სახელი' }, as(manager)));

  const cases = [
    [[V], attr('ram', { label: 'ა' }), 403], [[M], attr('ram', { label: 'ბ' }), 200],
    [[M], attr('ram', { label: 'ბ', isActive: false }), 403], [['categories.attributes.activate'], attr('ram', { label: 'ბ', isActive: false }), 200],
    [['categories.attributes.activate'], attr('ram', { label: 'ბ', isActive: false, filterable: false }), 403], [['categories.filters.manage'], attr('ram', { label: 'ბ', isActive: false, filterable: false }), 200],
    [['categories.filters.manage'], attr('ram', { label: 'ბ', isActive: false, filterable: false, showOnCard: true }), 403], [['categories.cards.manage'], attr('ram', { label: 'ბ', isActive: false, filterable: false, showOnCard: true }), 200],
  ];
  for (const [permissions, row, status] of cases) assert.equal((await setAttributes(c, [row], {}, await h.makeStaff({ permissions }))).status, status, `${permissions} → ${JSON.stringify(row)}`);

  const p = await h.makeProduct({ category: c._id });
  ok(await setAttributes(c, [attr('ram', { isActive: true })]));
  const fill = { attributes: [{ key: 'ram', value: '8' }] };
  assert.equal((await h.put(`product-update/${p._id}`, fill, as(manager))).status, 403);
  const editor = await h.makeStaff({ permissions: ['products.attributes.manage'] });
  ok(await h.put(`product-update/${p._id}`, fill, as(editor)));
  assert.equal((await h.put(`product-update/${p._id}`, { price: 1 }, as(editor))).status, 403);
  assert.equal((await h.get(`category-attribute-details?category=${c._id}`)).status, 401);
});

test('აუდიტი: თითო მოქმედება ძველი და ახალი მნიშვნელობით', async () => {
  const c = await h.makeCategory();
  const child = await h.makeCategory({ parentId: c._id });
  ok(await setAttributes(c, [attr('ram')]));
  assert.equal((await auditOf('category-attribute-create', c._id)).next.ram.type, 'text');
  ok(await setAttributes(c, [attr('ram', { label: 'RAM', isActive: false, filterable: false, showOnCard: true })], { cardSpecLimit: 2 }));
  const expected = {
    'category-attribute-update': [{ ram: { label: 'ram' } }, { ram: { label: 'RAM' } }],
    'category-attribute-deactivate': [{ ram: { isActive: true } }, { ram: { isActive: false } }],
    'category-attribute-filters': [{ ram: { filterable: true } }, { ram: { filterable: false } }],
    'category-attribute-cards': [{ ram: { showOnCard: false }, cardSpecLimit: null }, { ram: { showOnCard: true }, cardSpecLimit: 2 }],
  };
  for (const [action, [previous, next]] of Object.entries(expected)) {
    const record = await auditOf(action, c._id);
    assert.deepEqual([record.previous, record.next], [previous, next], action);
  }
  ok(await setAttributes(c, [attr('ram', { isActive: true })]));
  await auditOf('category-attribute-activate', c._id);
  ok(await setAttributes(child, [{ key: 'ram', override: true, showOnCard: false }]));
  assert.deepEqual((await auditOf('category-attribute-inheritance', child._id)).next, { ram: { showOnCard: false } });
  const p = await h.makeProduct({ category: c._id });
  ok(await h.put(`product-update/${p._id}`, { attributes: [{ key: 'ram', value: '8' }] }, as()));
  assert.deepEqual((({ previous, next }) => [previous, next])(await auditOf('product-attribute-update', p._id)), [[], ['ram | 8']]);
  ok(await setAttributes(child, []));
  ok(await setAttributes(c, [], { confirmAttributeImpact: true }));
  assert.equal((await auditOf('category-attribute-delete', c._id)).previous.ram.type, 'text');
});
