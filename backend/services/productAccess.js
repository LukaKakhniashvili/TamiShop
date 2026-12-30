const { assertPermission, authorizeActivation } = require('../middleware/auth');

/*
 * პროდუქტის ველების დაცვა. მოწმდება არა ის, რა გამოიგზავნა, არამედ რა შეიცვალა: ძველი და ახალი მდგომარეობის შედარება
 * ნებისმიერ გზას ფარავს (ვარიანტის ფასი, მარაგის გადამრთველი), უცვლელად გაგზავნილი ველი კი უარს არ იწვევს.
 */
const number = (v) => (v === undefined || v === null ? null : Number(v));
const list = (v) => (v || []).map(String);
const pairs = (v) => (v || []).map((x) => [x.key, x.value, x.keyEn || '', x.valueEn || '']);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const GENERAL = (p) => [
  ...['name', 'nameEn', 'shortDescription', 'shortDescriptionEn', 'description', 'descriptionEn', 'warranty', 'warrantyEn'].map((f) => p[f] || ''),
  (p.features || []).map((f) => [f.text, f.textEn || '']), String(p.brand || ''), String(p.category || ''), pairs(p.specifications), Boolean(p.isFeatured), p.condition, list(p.relatedProducts), list(p.compatibleProducts),
];
const FIELDS = {
  'products.price.update': { product: (p) => [number(p.price), number(p.oldPrice), Boolean(p.onSale)], variant: (v) => [number(v.price), number(v.oldPrice)] },
  'products.stock.update': { product: (p) => [p.inStock !== false, number(p.stockQuantity)], variant: (v) => [number(v.stockQuantity), v.inStock !== false] },
  'inventory.threshold.manage': { product: (p) => number(p.lowStockThreshold), variant: (v) => number(v.lowStockThreshold) },
  'products.images.manage': { product: (p) => [p.image || '', list(p.images)], variant: (v) => list(v.images) },
  'products.attributes.manage': { product: (p) => pairs(p.attributes), variant: () => null },
  'products.sku.manage': { product: (p) => p.sku || '', variant: (v) => v.sku || '' },
};
const variantShape = (p) => (p.variants || []).map((v) => [String(v._id), pairs(v.options), v.isActive !== false]);

const snapshot = (product) => product.toObject({ depopulate: true, virtuals: false });

/** რომელი უფლებებია საჭირო before → after ცვლილებისთვის (სტატუსის გარდა) */
const requiredPermissions = (before, after) => {
  const known = new Map((before.variants || []).map((v) => [String(v._id), v]));
  const blank = { price: null, oldPrice: null, stockQuantity: 0, images: [], sku: '' };
  const required = Object.entries(FIELDS)
    .filter(([, { product, variant }]) => !same(product(before), product(after)) || (after.variants || []).some((v) => !same(variant(known.get(String(v._id)) || blank), variant(v))))
    .map(([permission]) => permission);
  if (!same(variantShape(before), variantShape(after))) required.push('products.variants.manage');
  if (!same(GENERAL(before), GENERAL(after))) required.push('products.update');
  return required;
};

/** ახალ პროდუქტს ფასი აუცილებლად სჭირდება, ამიტომ ძირითად ველებსა და საწყის ფასს products.create ფარავს */
const authorizeProductChange = (req, product, before) => {
  const after = snapshot(product);
  const required = requiredPermissions(before, after).filter((p) => !product.isNew || !['products.update', 'products.price.update'].includes(p));
  if (required.length) assertPermission(req, ...required);
  product.isActive = authorizeActivation(req, 'products', product.isNew ? undefined : before.isActive !== false, after.isActive !== false, req.body.isActive);
};

module.exports = { snapshot, requiredPermissions, authorizeProductChange };
