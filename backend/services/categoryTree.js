const Category = require('../models/Category');
const Counter = require('../models/Counter');
const { cardLimitOf, filterAttributes, mergeAttributes } = require('./attributes');

const position = (value) => (Number.isFinite(value) ? value : Infinity);
/** მუდმივი თანმიმდევრობა: რიგითობა (მიუთითებელი — ბოლოში), სახელი, ID */
const compareBy = (field) => (a, b) => {
  const [x, y] = [position(a[field]), position(b[field])];
  if (x !== y) return x < y ? -1 : 1;
  if (a.name !== b.name) return a.name < b.name ? -1 : 1;
  return String(a._id) < String(b._id) ? -1 : 1;
};
const byOrder = compareBy('order');
const byHomeOrder = compareBy('homeOrder');

/** ხის სტრუქტურისა და რიგითობის ცვლილებები ერთმანეთს ელოდება: ორი პარალელური ცვლილება წრეს ან არეულ რიგითობას ვერ შექმნის */
const lockCategories = (session) => Counter.updateOne({ _id: 'categories' }, { $inc: { seq: 1 } }, { session, upsert: true });

/**
 * კატეგორიების ხე. კატეგორიები ცოტაა, ამიტომ ერთი მსუბუქი მოთხოვნით იტვირთება. buildCategoryTree — იგივე ხე უკვე ჩატვირთული სიიდან
 * (მაგ. ცვლილების შედეგის წინასწარ შესამოწმებლად).
 * hiddenIds — გამორთული კატეგორიები და მათი ყველა შთამომავალი.
 * inCatalog — ჩანს თუ არა „კატალოგის" მენიუში: თვითონ და ყველა მშობელი აქტიურია და showInCatalog აქვს. შვილის პარამეტრი არ იცვლება —
 * მშობლის დაბრუნებისას ისევ მოქმედებს.
 */
const loadCategoryTree = async (session = null) => buildCategoryTree(await Category.find().session(session).lean());
const buildCategoryTree = (categories) => {
  const all = [...categories].sort(byOrder);
  const byId = new Map(all.map((c) => [String(c._id), c]));
  const children = new Map();
  for (const c of all) {
    // მშობელი წაშლილია — კატეგორია ზედა დონეზე გამოჩნდება
    const parent = c.parentId && byId.has(String(c.parentId)) ? String(c.parentId) : '';
    if (!children.has(parent)) children.set(parent, []);
    children.get(parent).push(c);
  }

  const descendants = (id) => {
    const result = [];
    const seen = new Set();
    const stack = [String(id)];
    while (stack.length) {
      const current = stack.pop();
      if (seen.has(current) || !byId.has(current)) continue;
      seen.add(current);
      result.push(byId.get(current)._id);
      (children.get(current) || []).forEach((c) => stack.push(String(c._id)));
    }
    return result;
  };

  // [მთავარი, ..., თვითონ]
  const path = (id) => {
    const result = [];
    for (let c = byId.get(String(id)); c && !result.includes(c); c = byId.get(String(c.parentId))) result.unshift(c);
    return result;
  };

  const hidden = new Map();
  all.filter((c) => !c.isActive).forEach((c) => descendants(c._id).forEach((id) => hidden.set(String(id), id)));

  const offCatalog = new Set(all.filter((c) => c.showInCatalog === false).flatMap((c) => descendants(c._id).map(String)));

  // საკუთარი და მშობლების მახასიათებლები; ერთი ხის ფარგლებში თითო კატეგორიისთვის ერთხელ ითვლება
  const memo = new Map();
  const attributes = (id) => {
    const key = String(id);
    if (!memo.has(key)) memo.set(key, byId.has(key) ? mergeAttributes(path(key)) : []);
    return memo.get(key);
  };

  return {
    all,
    byId,
    childrenOf: (id) => children.get(id ? String(id) : '') || [],
    descendants,
    path,
    attributes,
    filters: (id) => filterAttributes(attributes(id)),
    cardLimit: (id) => cardLimitOf(path(id)),
    hiddenIds: [...hidden.values()],
    isHidden: (id) => hidden.has(String(id)),
    inCatalog: (id) => !hidden.has(String(id)) && !offCatalog.has(String(id)),
    find: (idOrSlug) => byId.get(String(idOrSlug)) || all.find((c) => c.slug === idOrSlug),
  };
};

module.exports = { buildCategoryTree, loadCategoryTree, lockCategories, byOrder, byHomeOrder };
