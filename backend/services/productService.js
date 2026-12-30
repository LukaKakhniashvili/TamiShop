const Product = require('../models/Product');
const Brand = require('../models/Brand');
const { loadCategoryTree } = require('./categoryTree');
const { deriveStock, isAvailable } = require('./inventory');
const { variantLabel } = require('./variantLabel');
const { translationStatus } = require('../constants/localization');
const { round2 } = require('../utils/helpers');

/**
 * წარმოებული ველების გადათვლა — ერთადერთი ადგილი, სადაც ეს ხდება. ცვლის გადაცემულ დოკუმენტს.
 *  - ვარიანტებიანი პროდუქტის ფასი/მარაგი აიღება ვარიანტებიდან (ყველაზე იაფი აქტიური)
 *  - inStock — ხელმისაწვდომი რაოდენობიდან, თუ ის აღირიცხება (services/inventory.js)
 *  - facets (ფილტრები), searchText (ძიება ორივე ენაზე) და translationStatus
 */
const deriveProductFields = (product, { tree, brandName = '' }) => {
  deriveStock(product);
  const active = (product.variants || []).filter((v) => v.isActive);
  if (active.length) {
    const available = active.filter(isAvailable);
    const cheapest = [...(available.length ? available : active)].sort((a, b) => a.price - b.price)[0];
    product.price = cheapest.price;
    product.oldPrice = cheapest.oldPrice > cheapest.price ? cheapest.oldPrice : null;
    product.onSale = Boolean(product.oldPrice);
  }
  if (!product.sku) product.sku = undefined; // ცარიელი sku უნიკალურ ინდექსს არ უნდა შეეჯახოს

  const facets = new Map();
  const addFacet = (key, value, valueEn) => {
    const k = String(key || '').trim().toLowerCase();
    const v = String(value || '').trim();
    const id = `${k}\u0000${v}`;
    // v ფილტრის უცვლელი იდენტიფიკატორია; vEn მხოლოდ ინგლისურად ჩანს
    if (k && v) facets.set(id, { k, v, vEn: String(valueEn || '').trim() || facets.get(id)?.vEn || '' });
  };
  (product.attributes || []).forEach((a) => addFacet(a.key, a.value, a.valueEn));
  active.forEach((variant) => (variant.options || []).forEach((o) => addFacet(o.key, o.value, o.valueEn)));
  product.facets = [...facets.values()];

  product.searchText = [
    product.name,
    product.nameEn,
    brandName,
    product.sku,
    ...(product.variants || []).map((v) => v.sku),
    ...tree.path(product.category).flatMap((c) => [c.name, c.nameEn]),
    ...product.facets.flatMap((f) => [f.v, f.vEn]),
    ...(product.specifications || []).flatMap((s) => [s.value, s.valueEn]),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
    .slice(0, 4000);
  product.translationStatus = translationStatus('product', product);
  return product;
};

const searchName = (brand) => [brand?.name, brand?.nameEn].filter(Boolean).join(' ');
const refreshDerived = async (product, tree) => {
  const brand = product.brand ? await Brand.findById(product.brand).select('name nameEn').lean() : null;
  return deriveProductFields(product, { tree: tree || (await loadCategoryTree()), brandName: searchName(brand) });
};

/** ბრენდის/კატეგორიის სახელის ცვლილებისას საძიებო ტექსტის განახლება */
const reindexProducts = async (filter = {}) => {
  const [tree, brands] = await Promise.all([loadCategoryTree(), Brand.find().select('name nameEn').lean()]);
  const names = new Map(brands.map((b) => [String(b._id), searchName(b)]));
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
    ops.push({ updateOne: { filter: { _id: p._id }, update: { $set: { facets: p.facets, searchText: p.searchText, translationStatus: p.translationStatus } } } });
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
  { path: 'category', select: 'name nameEn slug' },
  { path: 'brand', select: 'name nameEn slug logo' },
];

// სიებისთვის ზედმეტი (მძიმე) ველები
const LIST_EXCLUDE = { description: 0, descriptionEn: 0, facets: 0, searchText: 0, relatedProducts: 0, compatibleProducts: 0, __v: 0 };

const averageRating = (sum, count) => (count ? round2(sum / count) : 0);

module.exports = { variantLabel, deriveProductFields, refreshDerived, reindexProducts, publicFilter, CARD_POPULATE, LIST_EXCLUDE, averageRating };
