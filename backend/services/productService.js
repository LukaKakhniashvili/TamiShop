const Product = require('../models/Product');
const Brand = require('../models/Brand');
const { loadCategoryTree } = require('./categoryTree');
const { round2 } = require('../utils/helpers');

/** ვარიანტის მოკლე სახელი: "შავი / 256 GB" */
const variantLabel = (variant) => (variant?.options || []).map((o) => o.value).join(' / ');

/**
 * წარმოებული ველების გადათვლა — ერთადერთი ადგილი, სადაც ეს ხდება. ცვლის გადაცემულ დოკუმენტს.
 *  - ვარიანტებიანი პროდუქტის ფასი/მარაგი აიღება ვარიანტებიდან (ყველაზე იაფი აქტიური)
 *  - inStock — stockQuantity-დან, თუ რაოდენობა აღირიცხება
 *  - facets (ფილტრები) და searchText (ძიება)
 */
const deriveProductFields = (product, { tree, brandName = '' }) => {
  const active = (product.variants || []).filter((v) => v.isActive);
  if (active.length) {
    const available = active.filter((v) => v.stockQuantity > 0);
    const cheapest = [...(available.length ? available : active)].sort((a, b) => a.price - b.price)[0];
    product.price = cheapest.price;
    product.oldPrice = cheapest.oldPrice > cheapest.price ? cheapest.oldPrice : null;
    product.onSale = Boolean(product.oldPrice);
    product.stockQuantity = active.reduce((sum, v) => sum + v.stockQuantity, 0);
  }
  if (product.stockQuantity !== null && product.stockQuantity !== undefined) product.inStock = product.stockQuantity > 0;
  if (!product.sku) product.sku = undefined; // ცარიელი sku უნიკალურ ინდექსს არ უნდა შეეჯახოს

  const facets = new Map();
  const addFacet = (key, value) => {
    const k = String(key || '').trim().toLowerCase();
    const v = String(value || '').trim();
    if (k && v) facets.set(`${k}\u0000${v}`, { k, v });
  };
  (product.attributes || []).forEach((a) => addFacet(a.key, a.value));
  active.forEach((variant) => (variant.options || []).forEach((o) => addFacet(o.key, o.value)));
  product.facets = [...facets.values()];

  product.searchText = [
    product.name,
    brandName,
    product.sku,
    ...active.map((v) => v.sku),
    ...tree.path(product.category).map((c) => c.name),
    ...product.facets.map((f) => f.v),
    ...(product.specifications || []).map((s) => s.value),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
    .slice(0, 4000);
  return product;
};

const refreshDerived = async (product, tree) => {
  const brand = product.brand ? await Brand.findById(product.brand).select('name').lean() : null;
  return deriveProductFields(product, { tree: tree || (await loadCategoryTree()), brandName: brand?.name });
};

/** ბრენდის/კატეგორიის სახელის ცვლილებისას საძიებო ტექსტის განახლება */
const reindexProducts = async (filter = {}) => {
  const [tree, brands] = await Promise.all([loadCategoryTree(), Brand.find().select('name').lean()]);
  const names = new Map(brands.map((b) => [String(b._id), b.name]));
  let ops = [];
  let count = 0;
  const flush = async () => {
    if (ops.length) await Product.bulkWrite(ops, { timestamps: false });
    count += ops.length;
    ops = [];
  };
  for await (const p of Product.find(filter).select('+facets +searchText').lean().cursor()) {
    // მხოლოდ საძიებო ველები — ფასსა და მარაგს არ ვეხებით, რომ პარალელური გაყიდვა არ გადაიწეროს
    deriveProductFields(p, { tree, brandName: names.get(String(p.brand)) });
    ops.push({ updateOne: { filter: { _id: p._id }, update: { $set: { facets: p.facets, searchText: p.searchText } } } });
    if (ops.length >= 500) await flush();
  }
  await flush();
  return count;
};

/** საჯარო პროდუქტის ფილტრი: აქტიური და არა დამალულ კატეგორიაში */
const publicFilter = (tree) => ({
  isActive: true,
  ...(tree.hiddenIds.length ? { category: { $nin: tree.hiddenIds } } : {}),
});

const CARD_POPULATE = [
  { path: 'category', select: 'name slug' },
  { path: 'brand', select: 'name slug logo' },
];

// სიებისთვის ზედმეტი (მძიმე) ველები
const LIST_EXCLUDE = { description: 0, facets: 0, searchText: 0, relatedProducts: 0, compatibleProducts: 0, __v: 0 };

const averageRating = (sum, count) => (count ? round2(sum / count) : 0);

module.exports = { variantLabel, deriveProductFields, refreshDerived, reindexProducts, publicFilter, CARD_POPULATE, LIST_EXCLUDE, averageRating };
