const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');
const seed = require('../utils/seedAttributes');
const DATA = require('../utils/attributeSeedData');
const { definitionOf, canonicalValue } = require('../services/attributes');

const quiet = { log: () => {} };
const data = {
  CATEGORIES: [{ slugs: ['old-phones', 'phones'], attributes: [{ id: 'ram', key: 'ram', label: 'RAM', labelEn: 'RAM', type: 'single', values: [['8 GB'], ['16 GB']], showOnCard: true }, { id: 'color', key: 'ფერი', label: 'ფერი', labelEn: 'Color', type: 'multi', values: [['შავი', 'Black']] }] }, { slugs: ['missing'], attributes: [] }],
  ALIASES: [{ slugs: ['phones'], aliases: [{ text: 'მობილური', textEn: 'Mobile' }] }],
  VALUES: { 'S-1': { ram: ['8 GB'], color: ['შავი'] }, 'S-9': { ram: ['8 GB'] } },
};
const state = async () => JSON.stringify([await h.Category.find().sort('_id').lean(), (await h.Product.find().sort('_id').lean()), await h.StaffAudit.countDocuments()]);
before(h.start);
after(h.stop);

test('საწყისი მონაცემები სწორია: ყველა მნიშვნელობა დასაშვებია, ზომის ფილტრი არ არის', () => {
  const attributes = DATA.CATEGORIES.flatMap((c) => c.attributes);
  const byId = (id, value) => attributes.filter((a) => a.id === id).some((a) => !canonicalValue(definitionOf({ ...a, values: (a.values || []).map(([v, e]) => ({ value: v, valueEn: e })) }, 0), { value }).issue);
  const pairs = Object.values(DATA.VALUES).flatMap((v) => Object.entries(v).flatMap(([id, list]) => list.map((x) => [id, x])));
  assert.deepEqual(pairs.filter(([id, v]) => !byId(id, v)), []);
  assert.equal(attributes.some((a) => /ზომა|size/i.test(`${a.label} ${a.labelEn}`)), false);
  for (const c of DATA.CATEGORIES) assert.equal(new Set(c.attributes.map((a) => a.key)).size, c.attributes.length);
});

test('მხოლოდ აკლებულს ამატებს, არსებულს არ ცვლის, მეორედ არაფერს აკეთებს', async () => {
  const c = await h.makeCategory({ slug: 'phones', filterConfiguration: [{ key: 'ფერი', label: 'ჩემი ფერი' }] });
  const p = await h.makeProduct({ sku: 'S-1', category: c._id, attributes: [{ key: 'ფერი', value: 'ვარდისფერი' }] });
  const initial = await state();
  const plan = await seed.plan({ data, withValues: true });
  assert.deepEqual([plan.categories[0].add.map((a) => a.key), plan.different.length, plan.missing, plan.values.length, plan.keptValues, plan.missingProducts], [['ram'], 1, ['missing'], 1, 1, ['S-9']]);
  assert.equal(await state(), initial);

  await seed.apply({ data, ...quiet });
  assert.deepEqual((await h.Category.findById(c._id).lean()).filterConfiguration.map((a) => [a.key, a.label]), [['ფერი', 'ჩემი ფერი'], ['ram', 'RAM']]);
  assert.equal((await h.Product.findById(p._id)).attributes.length, 1); // მნიშვნელობა ცალკე პარამეტრის გარეშე არ იწერება
  assert.equal((await h.get('product-list?search=mobile')).data.total, 1);
  assert.ok(await h.StaffAudit.findOne({ action: 'category-attribute-seed', system: true }));
  assert.deepEqual(await seed.verify({ data, ...quiet }), []);
  const applied = await state();
  await seed.apply({ data, ...quiet });
  assert.equal(await state(), applied);

  // იმპორტი ჯერ კიდევ შეიძლება გაუქმდეს: ცალკე თანხმობის გარეშე არაფერი იწერება
  const record = await h.ImportRecord.create({ batch: p._id, product: p._id, operation: 'update', name: p.name, sku: 'S-1', fingerprint: 'x', expiresAt: new Date(Date.now() + 1e7) });
  await assert.rejects(seed.apply({ data, withValues: true, ...quiet }), /უცვლელია/);
  assert.equal(await state(), applied);
  await seed.apply({ data, withValues: true, allowEndingRollback: true, ...quiet });
  assert.deepEqual((await h.Product.findById(p._id)).attributes.map((a) => a.value), ['ვარდისფერი', '8 GB']);
  assert.deepEqual(await seed.verify({ data, withValues: true, ...quiet }), []);
  assert.equal((await h.ImportRecord.findById(record._id)).rolledBack, false);
  assert.throws(() => seed.parseOptions(['--force']), /უცნობი/);
});
