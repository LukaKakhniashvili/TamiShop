const Product = require('../models/Product');
const Brand = require('../models/Brand');
const { loadCategoryTree } = require('./categoryTree');
const { deriveStock, isAvailable } = require('./inventory');
const { variantLabel } = require('./variantLabel');
const { cardSpecsOf, detailsOf, facetsOf, searchTextsOf } = require('./attributes');
const { searchFields } = require('./search');
const { translationStatus } = require('../constants/localization');
const { round2 } = require('../utils/helpers');

/**
 * წარმოებული ველების გადათვლა — ერთადერთი ადგილი, სადაც ეს ხდება. ცვლის გადაცემულ დოკუმენტს.
 *  - ვარიანტებიანი პროდუქტის ფასი/მარაგი აიღება ვარიანტებიდან (ყველაზე იაფი აქტიური)
 *  - inStock — ხელმისაწვდომი რაოდენობიდან, თუ ის აღირიცხება (services/inventory.js)
 *  - facets (ფილტრები), search და searchText (ძიება ორივე ენაზე) და translationStatus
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

  const attributes = tree.attributes(product.category?._id || product.category);
  product.facets = facetsOf(product, attributes);
  Object.assign(product, searchFields(product, { brandName, categories: tree.path(product.category?._id || product.category), attributes: searchTextsOf(product, attributes) }));
  product.translationStatus = translationStatus('product', product);
  return product;
};

const searchName = (brand) => [brand?.name, brand?.nameEn].filter(Boolean).join(' ');
const refreshDerived = async (product, tree) => {
  const brand = product.brand ? await Brand.findById(product.brand).select('name nameEn').lean() : null;
  return deriveProductFields(product, { tree: tree || (await loadCategoryTree()), brandName: searchName(brand) });
};

const INDEX_FIELDS = ['facets', 'searchText', 'search', 'translationStatus'];
/** ინდექსის შედარება ველების თანმიმდევრობისა და ცარიელი მნიშვნელობების გარეშე */
const indexKey = (p) =>
  JSON.stringify([
    (p.facets || []).map((f) => [f.k, f.v, f.vEn || '', f.n ?? null, f.x ?? null]),
    p.searchText || '', p.search ? ['names', 'title', 'group', 'detail', 'body'].map((k) => p.search[k] ?? '') : null, p.translationStatus || '',
  ]);
/** პროდუქტები, რომელთა ინდექსი თავიდან ითვლება: { product, fields, stale }. მხოლოდ კითხულობს */
async function* indexUpdates(filter = {}) {
  const [tree, brands] = await Promise.all([loadCategoryTree(), Brand.find().select('name nameEn').lean()]);
  const names = new Map(brands.map((b) => [String(b._id), searchName(b)]));
  for await (const p of Product.find(filter).select('+facets +searchText +search').lean().cursor()) {
    const stored = indexKey(p);
    deriveProductFields(p, { tree, brandName: names.get(String(p.brand)) });
    yield { product: p, fields: Object.fromEntries(INDEX_FIELDS.map((f) => [f, p[f]])), stale: indexKey(p) !== stored };
  }
}
/** ბრენდის, კატეგორიის ან მახასიათებლის ცვლილებისას ინდექსის განახლება; აბრუნებს შემოწმებულთა რაოდენობას */
const reindexProducts = async (filter = {}) => {
  let ops = [];
  let count = 0;
  const flush = async () => {
    if (ops.length) await Product.bulkWrite(ops, { timestamps: false });
    ops = [];
  };
  for await (const { product, fields, stale } of indexUpdates(filter)) {
    count += 1;
    // მხოლოდ საძიებო ველები — ფასსა და მარაგს არ ვეხებით, რომ პარალელური გაყიდვა არ გადაიწეროს
    if (stale) ops.push({ updateOne: { filter: { _id: product._id }, update: { $set: fields } } });
    if (ops.length >= 200) await flush();
  }
  await flush();
  return count;
};

/** პროდუქტი მაღაზიისთვის: ბარათისა და გვერდის მახასიათებლები კატეგორიის კონფიგურაციით. შიდა ჩანაწერები (გამორთულიც) არ იგზავნება */
const withAttributes = ({ attributes, ...product }, tree) => {
  const id = product.category?._id || product.category;
  const definitions = tree.attributes(id);
  const source = { ...product, attributes };
  return { ...product, cardSpecs: cardSpecsOf(source, definitions, tree.cardLimit(id)), attributeDetails: detailsOf(source, definitions) };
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
const LIST_EXCLUDE = { description: 0, descriptionEn: 0, facets: 0, searchText: 0, search: 0, relevance: 0, relatedProducts: 0, compatibleProducts: 0, __v: 0 };

const averageRating = (sum, count) => (count ? round2(sum / count) : 0);

module.exports = { variantLabel, deriveProductFields, refreshDerived, indexUpdates, reindexProducts, withAttributes, publicFilter, CARD_POPULATE, LIST_EXCLUDE, averageRating };
