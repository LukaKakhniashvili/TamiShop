/*
 * კატეგორიის მახასიათებლების შეცვლა: შემოწმება, უფლებები, გავლენა არსებულ პროდუქტებზე და აუდიტი.
 * განმარტების წაკითხვა და მემკვიდრეობა — services/attributes.js.
 */
const Product = require('../models/Product');
const { httpError, text } = require('../utils/helpers');
const { LISTED, MAX_CARD_LIMIT, NUMERIC, OVERRIDABLE, TYPES, attributeKey, canonicalValue, mergeAttributes, sameKey, valuesOf } = require('./attributes');
const { buildCategoryTree } = require('./categoryTree');

const LIMITS = { attributes: 60, values: 200, aliases: 30, order: 100_000 };
const KEY = /^[\p{L}\p{N}][\p{L}\p{M}\p{N}_-]*$/u;
const FLAGS = ['isActive', 'required', 'filterable', 'searchable', 'showInDetails', 'showOnCard'];
const ORDERS = ['order', 'filterOrder', 'cardOrder'];
const NEW_FLAGS = { isActive: true, required: false, filterable: true, searchable: true, showInDetails: false, showOnCard: false };

const invalid = (message, details) => httpError(400, message, { code: 'ATTRIBUTE_INVALID', ...details });
const orderOf = (value, fallback, label) => {
  if (value === undefined || value === null || value === '') return fallback;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0 || n > LIMITS.order) throw invalid(`${label}: რიგითობა უნდა იყოს მთელი რიცხვი 0-დან ${LIMITS.order}-მდე`);
  return n;
};
const limitOf = (value, label) => {
  if (value === undefined || value === null || value === '') return undefined;
  const n = Number(String(value).replace(',', '.'));
  if (!Number.isFinite(n)) throw invalid(`${label}: საზღვარი უნდა იყოს რიცხვი`);
  return n;
};

const localAttribute = (row, previous, index) => {
  const key = attributeKey(text(row.key, 60));
  const label = text(row.label, 80);
  if (!label) throw invalid(`${key || `მახასიათებელი ${index + 1}`}: მიუთითეთ დასახელება ქართულად`, { key });
  if (!key) throw invalid(`${label}: მიუთითეთ იდენტიფიკატორი`, { key });
  if (!previous && !KEY.test(key)) throw invalid(`${label}: იდენტიფიკატორში დასაშვებია ასოები, ციფრები, - და _`, { key });
  const type = row.type ?? previous?.type ?? 'text';
  if (!TYPES.includes(type)) throw invalid(`${label}: მახასიათებლის ტიპი არასწორია`, { key });
  const result = { key, label, labelEn: text(row.labelEn, 80), type, unit: text(row.unit, 20), unitEn: text(row.unitEn, 20) };

  if (LISTED.includes(type)) {
    const values = (Array.isArray(row.values) ? row.values : previous?.values || []).map((v) => ({ value: text(v?.value, 200), valueEn: text(v?.valueEn, 200) })).filter((v) => v.value || v.valueEn);
    if (!values.length) throw invalid(`${label}: დაამატეთ მინიმუმ ერთი მნიშვნელობა`, { key });
    if (values.length > LIMITS.values) throw invalid(`${label}: მაქსიმუმ ${LIMITS.values} მნიშვნელობა`, { key });
    if (values.some((v) => !v.value)) throw invalid(`${label}: მნიშვნელობას ქართული ტექსტი აკლია`, { key });
    const seen = new Set();
    for (const v of values) {
      if (seen.has(sameKey(v.value))) throw invalid(`${label}: მნიშვნელობა „${v.value}" მეორდება`, { key });
      seen.add(sameKey(v.value));
    }
    result.values = values;
  }
  if (NUMERIC.includes(type)) {
    result.min = limitOf(row.min, label);
    result.max = limitOf(row.max, label);
    if (result.min !== undefined && result.max !== undefined && result.min > result.max) throw invalid(`${label}: მინიმუმი მაქსიმუმს აღემატება`, { key });
  }
  for (const f of FLAGS) result[f] = Boolean(row[f] ?? previous?.[f] ?? NEW_FLAGS[f]);
  for (const f of ORDERS) result[f] = orderOf(row[f], previous?.[f] ?? (f === 'order' ? index : result.order), label);
  for (const f of ['cardSuffix', 'cardSuffixEn']) result[f] = text(row[f] ?? previous?.[f], 20);
  return result;
};

/** მემკვიდრეობით მიღებულს მხოლოდ განსხვავება ენახება; თუ აღარაფერი განსხვავდება, ჩანაწერი ქრება და ისევ მშობლის პარამეტრები მოქმედებს */
const overrideOf = (row, parent) => {
  const own = {};
  for (const f of OVERRIDABLE) {
    if (row[f] === undefined || row[f] === null) continue;
    const value = FLAGS.includes(f) ? Boolean(row[f]) : ORDERS.includes(f) ? orderOf(row[f], parent[f], parent.label) : text(row[f], 20);
    if (value !== parent[f] && !(f === 'isActive' && !parent.isActive)) own[f] = value;
  }
  return Object.keys(own).length ? { key: parent.key, override: true, ...own } : null;
};

/** მოთხოვნიდან შესანახი სია. ancestors — მშობლების გზა, category — დოკუმენტი ცვლილებამდელი სიით */
const attributesInput = (rows, category, ancestors) => {
  if (!Array.isArray(rows)) throw invalid('მახასიათებლების სია არასწორია');
  if (rows.length > LIMITS.attributes) throw invalid(`კატეგორიას შეიძლება ჰქონდეს მაქსიმუმ ${LIMITS.attributes} მახასიათებელი`);
  const inherited = new Map((ancestors.length ? mergeAttributes(ancestors) : []).map((a) => [a.key, a]));
  const previous = new Map((category.toObject().filterConfiguration || []).map((a) => [a.key, a]));
  const seen = new Set();
  const result = [];
  rows.forEach((row, index) => {
    const key = attributeKey(text(row?.key, 60));
    if (!key && !text(row?.label)) return;
    if (seen.has(key)) throw invalid(`იდენტიფიკატორი „${key}" მეორდება`, { code: 'ATTRIBUTE_DUPLICATE', key });
    seen.add(key);
    const parent = inherited.get(key);
    const stored = previous.get(key);
    if (parent) {
      if (!row.override && !stored) throw httpError(409, `იდენტიფიკატორი „${key}" უკვე მემკვიდრეობით მოდის კატეგორიიდან „${parent.sourceName}"`, { code: 'ATTRIBUTE_DUPLICATE', key });
      const own = overrideOf(row, parent);
      if (own) result.push(own);
    } else if (row.override) {
      if (stored) result.push(stored); // მშობელი დროებით შეიცვალა: გადაფარვა რჩება, მაგრამ არ მოქმედებს
    } else result.push(localAttribute(row, stored?.override ? undefined : stored, index));
  });
  return result;
};

const cardLimitInput = (value) => {
  if (value === null || value === '') return null;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > MAX_CARD_LIMIT) throw invalid(`ბარათზე შეიძლება გამოჩნდეს 1-დან ${MAX_CARD_LIMIT}-მდე მახასიათებელი`);
  return n;
};
const aliasesInput = (value) => {
  const seen = new Set();
  return (Array.isArray(value) ? value : [])
    .map((a) => ({ text: text(a?.text, 80) || text(a?.textEn, 80), textEn: text(a?.textEn, 80) }))
    .filter((a) => a.text && !seen.has(sameKey(a.text)) && seen.add(sameKey(a.text)))
    .slice(0, LIMITS.aliases);
};

// ---------------------------------------------------------------- უფლებები და აუდიტი

/** ველების ჯგუფები: უფლება და აუდიტის მოქმედება */
const GROUPS = [
  { permission: 'categories.attributes.manage', action: 'category-attribute-update', fields: ['label', 'labelEn', 'type', 'unit', 'unitEn', 'values', 'min', 'max', 'required', 'showInDetails', 'order'] },
  { permission: 'categories.attributes.activate', action: null, fields: ['isActive'] },
  { permission: 'categories.filters.manage', action: 'category-attribute-filters', fields: ['filterable', 'searchable', 'filterOrder'] },
  { permission: 'categories.cards.manage', action: 'category-attribute-cards', fields: ['showOnCard', 'cardOrder', 'cardSuffix', 'cardSuffixEn'] },
];
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
/** ახალ მახასიათებელს ეს მდგომარეობა უდარდება: ჩართული პარამეტრი თავის უფლებას მოითხოვს, რიგითობა — არა */
const BLANK = { isActive: false, filterable: false, searchable: false, showOnCard: false, cardSuffix: '', cardSuffixEn: '' };

/**
 * რა შეიცვალა ერთ კატეგორიაში: before და after — ამ კატეგორიის მოქმედი მახასიათებლები ერთი და იმავე მშობლებით.
 * აბრუნებს { permissions, records }; record — { action, details, previous, next }, თითო მოქმედება ერთი ჩანაწერია.
 */
const describeChanges = (before, after, cardLimit) => {
  const permissions = new Set();
  const records = new Map();
  const add = (action, attribute, previous, next) => {
    const record = records.get(action) || { action, labels: [], previous: {}, next: {} };
    record.labels.push(attribute.label);
    if (previous !== undefined) record.previous[attribute.key] = previous;
    if (next !== undefined) record.next[attribute.key] = next;
    records.set(action, record);
  };
  const pick = (a, fields) => Object.fromEntries(fields.map((f) => [f, f === 'values' ? a.values.map((v) => [v.value, v.valueEn].filter(Boolean).join(' | ')) : a[f]]));
  const full = (a) => Object.fromEntries(Object.entries(pick(a, GROUPS.flatMap((g) => g.fields))).filter(([, v]) => v !== '' && v !== null && !(Array.isArray(v) && !v.length)));
  const old = new Map(before.map((a) => [a.key, a]));
  const now = new Map(after.map((a) => [a.key, a]));

  for (const a of after) {
    const was = old.get(a.key);
    if (!was) {
      permissions.add(GROUPS[0].permission);
      GROUPS.slice(1).forEach((g) => g.fields.some((f) => f in BLANK && a[f] !== BLANK[f]) && permissions.add(g.permission));
      add('category-attribute-create', a, undefined, full(a));
      continue;
    }
    for (const { permission, action, fields } of GROUPS) {
      const changed = fields.filter((f) => !same(was[f], a[f]));
      if (!changed.length) continue;
      permissions.add(permission);
      const name = a.inherited ? 'category-attribute-inheritance' : action || (a.isActive ? 'category-attribute-activate' : 'category-attribute-deactivate');
      const record = records.get(name);
      add(name, a, { ...record?.previous[a.key], ...pick(was, changed) }, { ...record?.next[a.key], ...pick(a, changed) });
    }
  }
  for (const a of before.filter((x) => !now.has(x.key))) {
    permissions.add(GROUPS[0].permission);
    add('category-attribute-delete', a, full(a));
  }
  if (cardLimit.before !== cardLimit.after) {
    permissions.add('categories.cards.manage');
    const record = records.get('category-attribute-cards') || { action: 'category-attribute-cards', labels: [], previous: {}, next: {} };
    record.previous.cardSpecLimit = cardLimit.before;
    record.next.cardSpecLimit = cardLimit.after;
    records.set(record.action, record);
  }
  return { permissions: [...permissions], records: [...records.values()].map(({ labels, ...r }) => ({ ...r, details: [...new Set(labels)].join(', ') })) };
};

// ---------------------------------------------------------------- გავლენა

/** ხე, თითქოს კატეგორია უკვე შენახულია */
const treeWith = (tree, category) => {
  const next = category.toObject ? category.toObject() : category;
  return buildCategoryTree([...tree.all.filter((c) => String(c._id) !== String(next._id)), next]);
};

/** ერთი იდენტიფიკატორი გზაზე ორჯერ ვერ განისაზღვრება. ადრე არსებული დამთხვევა არ აჩერებს — ის გადაფარვად ითვლება */
const assertUniqueKeys = (before, after, id) => {
  const clashes = (tree) => {
    const found = new Map();
    for (const c of tree.descendants(id)) {
      const path = tree.path(c);
      const inherited = new Set(path.length > 1 ? mergeAttributes(path.slice(0, -1)).map((a) => a.key) : []);
      (path.at(-1)?.filterConfiguration || []).forEach((a) => !a.override && inherited.has(a.key) && found.set(`${c}:${a.key}`, { key: a.key, category: path.at(-1).name }));
    }
    return found;
  };
  const known = clashes(before);
  const fresh = [...clashes(after)].filter(([k]) => !known.has(k)).map(([, v]) => v);
  if (fresh.length) throw httpError(409, `იდენტიფიკატორი უკვე გამოყენებულია: ${fresh.slice(0, 5).map((f) => `„${f.key}" (${f.category})`).join(', ')}. აირჩიეთ სხვა ან წაშალეთ ადგილობრივი მახასიათებელი.`, { code: 'ATTRIBUTE_CONFLICT', conflicts: fresh.slice(0, 50) });
};

/**
 * რომელი პროდუქტის მნიშვნელობა აღარ გამოჩნდება ცვლილების შემდეგ (კატეგორიასა და ქვეკატეგორიებში): removed, disabled, values;
 * required — სავალდებულო გახდა, მაგრამ პროდუქტს არ აქვს. მნიშვნელობები ბაზაში ნებისმიერ შემთხვევაში რჩება.
 */
const impactOf = async (before, after, id, session = null) => {
  const products = await Product.find({ category: { $in: before.descendants(id) } }).select('name category attributes variants.options variants.isActive').session(session).lean();
  const rows = new Map();
  const add = (def, reason, product, value) => {
    const k = `${reason}:${def.key}`;
    const row = rows.get(k) || { key: def.key, label: def.label, labelEn: def.labelEn, reason, products: new Map(), values: new Set() };
    row.products.set(String(product._id), product.name);
    if (value) row.values.add(value);
    rows.set(k, row);
  };
  const defsOf = (tree) => {
    const memo = new Map();
    return (category) => memo.get(category) || memo.set(category, new Map(tree.attributes(category).map((a) => [a.key, a]))).get(category);
  };
  const [oldDefs, newDefs] = [defsOf(before), defsOf(after)];
  for (const p of products) {
    const [old, now] = [oldDefs(String(p.category)), newDefs(String(p.category))];
    for (const a of p.attributes || []) {
      const def = old.get(a.key);
      if (!def?.isActive || canonicalValue(def, a).issue) continue;
      const next = now.get(a.key);
      if (!next) add(def, 'removed', p);
      else if (!next.isActive) add(def, 'disabled', p);
      else if (canonicalValue(next, a).issue) add(def, 'values', p, a.value);
    }
    for (const def of now.values()) if (def.isActive && def.required && !(old.get(def.key)?.isActive && old.get(def.key).required) && !valuesOf(p, def).length) add(def, 'required', p);
  }
  return [...rows.values()].map(({ products: names, values, ...r }) => ({ ...r, products: names.size, examples: [...names.values()].slice(0, 5), values: [...values].slice(0, 20) }));
};

/** რამდენ პროდუქტს აქვს თითოეული მნიშვნელობა კატეგორიასა და ქვეკატეგორიებში; აქტიური ვარიანტის თვისება, როგორც საიტზე, პირველია: { key: { products, values: [{ value, valueEn, count }] } } */
const usageOf = async (tree, id) => {
  const products = await Product.find({ category: { $in: tree.descendants(id) } }).select('category attributes variants.options variants.isActive').lean();
  const usage = {};
  for (const p of products) {
    const seen = new Set();
    const options = new Map();
    for (const v of (p.variants || []).filter((x) => x.isActive !== false)) for (const o of v.options || []) options.set(`${attributeKey(o.key)}\u0000${o.value}`, { key: attributeKey(o.key), value: o.value, valueEn: o.valueEn });
    const fromVariants = new Set([...options.values()].map((o) => o.key));
    for (const a of [...options.values(), ...(p.attributes || []).filter((x) => !fromVariants.has(x.key))]) {
      const entry = (usage[a.key] ||= { products: 0, values: new Map() });
      if (!seen.has(a.key)) entry.products += 1;
      seen.add(a.key);
      const value = entry.values.get(a.value) || { value: a.value, valueEn: a.valueEn || '', count: 0 };
      value.count += 1;
      entry.values.set(a.value, value);
    }
  }
  return Object.fromEntries(Object.entries(usage).map(([key, u]) => [key, { products: u.products, values: [...u.values.values()].sort((a, b) => b.count - a.count).slice(0, LIMITS.values) }]));
};

module.exports = { attributesInput, cardLimitInput, aliasesInput, describeChanges, treeWith, assertUniqueKeys, impactOf, usageOf };
