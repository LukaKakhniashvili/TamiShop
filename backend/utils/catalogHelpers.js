// საერთო ლოგიკა utils/migrate.js-ისა და utils/seedCatalog.js-ისთვის
const Brand = require('../models/Brand');
const Category = require('../models/Category');
const Product = require('../models/Product');
const { uniqueSlug } = require('./helpers');

const ensureBrand = async (rawName) => {
  const name = String(rawName || '').trim();
  if (!name) return null;
  return (await Brand.findOne({ name })) || Brand.create({ name, slug: await uniqueSlug(Brand, name) });
};

/** ქვეკატეგორია მშობლის ქვეშ; სახელი გლობალურად უნიკალურია, ამიტომ კოლიზიისას ემატება მშობლის სახელი */
const ensureSubcategory = async (rawName, parent) => {
  const name = String(rawName || '').trim();
  if (!name || name === parent.name) return parent;
  const existing = await Category.findOne({ parentId: parent._id, name: { $in: [name, `${name} (${parent.name})`] } });
  if (existing) return existing;
  const taken = await Category.exists({ name });
  const order = await Category.countDocuments({ parentId: parent._id });
  return Category.create({ name: taken ? `${name} (${parent.name})` : name, slug: await uniqueSlug(Category, name), parentId: parent._id, order });
};

const specKey = (key) => String(key).trim().toLowerCase().replace(/[\s.$]+/g, '-');

/**
 * ფილტრები არსებული მახასიათებლებიდან: კატეგორიაში, სადაც ფილტრები ჯერ არ არის, ირჩევა ისეთი
 * მახასიათებელი, რომელიც პროდუქტების ნახევარს მაინც აქვს და მოკლე, ნორმალიზებული მნიშვნელობები აქვს.
 * ადმინს შეუძლია შეცვალოს: პანელი → კატეგორიები.
 * @returns {number} დაკონფიგურირებული კატეგორიების რაოდენობა
 */
const configureFiltersFromSpecs = async () => {
  let configured = 0;
  for (const category of await Category.find({ 'filterConfiguration.0': { $exists: false } })) {
    const products = await Product.find({ category: category._id }).select('specifications attributes');
    if (products.length < 2) continue;
    const stats = new Map();
    products.forEach((p) =>
      p.specifications.forEach((s) => {
        if (!s.key || !s.value) return;
        const row = stats.get(s.key) || { count: 0, values: new Set() };
        row.count += 1;
        row.values.add(s.value);
        stats.set(s.key, row);
      })
    );
    const chosen = [...stats.entries()]
      .filter(([, r]) => r.count >= Math.max(2, products.length / 2) && r.values.size >= 2 && r.values.size <= 20 && [...r.values].every((v) => v.length <= 24 && !v.includes(',')))
      .slice(0, 6)
      .map(([label]) => ({ key: specKey(label), label }));
    if (!chosen.length) continue;
    category.filterConfiguration = chosen;
    await category.save();
    configured += 1;

    const labels = new Map(chosen.map((c) => [c.label, c.key]));
    for (const p of products) {
      const known = new Set(p.attributes.map((a) => a.key));
      const added = p.specifications.filter((s) => labels.has(s.key) && !known.has(labels.get(s.key))).map((s) => ({ key: labels.get(s.key), value: s.value }));
      if (added.length) await Product.updateOne({ _id: p._id }, { $push: { attributes: { $each: added } } }, { timestamps: false });
    }
  }
  return configured;
};

module.exports = { ensureBrand, ensureSubcategory, configureFiltersFromSpecs };
