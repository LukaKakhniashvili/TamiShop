const Product = require('../models/Product');
const { issue } = require('../constants/transfer');
const { checkProductAttributes } = require('./attributes');
const { deriveStock, stockEdits, writeMovements } = require('./inventory');
const { loadCategoryTree } = require('./categoryTree');
const { refreshDerived } = require('./productService');
const { claimSkus, fillMissingSkus, normalizeSku, parseSku } = require('./sku');
const { cleanHtml, safeImage } = require('../utils/sanitize');
const { httpError, isId, text } = require('../utils/helpers');

/*
 * პროდუქტის ველების ერთადერთი შესასვლელი: პანელის ფორმაც და იმპორტიც აქედან იწერება, ამიტომ ერთი და იგივე წესებით მოწმდება.
 */
const LIMITS = { name: 300, shortDescription: 500, description: 50_000, warranty: 300, key: 80, value: 500, feature: 200, rows: 100 };

const rows = (value) => (Array.isArray(value) ? value : []).slice(0, LIMITS.rows);
/** [{ key, value, keyEn, valueEn }] — თარგმანი მხოლოდ შევსებულ ქართულთან ერთად ინახება */
const pairs = (value) =>
  rows(value)
    .map((x) => ({ key: text(x?.key, LIMITS.key), value: text(x?.value, LIMITS.value), keyEn: text(x?.keyEn, LIMITS.key), valueEn: text(x?.valueEn, LIMITS.value) }))
    .filter((x) => x.key && x.value);
const filterValues = (value) => pairs(value).map(({ keyEn, ...x }) => x);
const featureList = (value) => rows(value).map((x) => ({ text: text(x?.text, LIMITS.feature), textEn: text(x?.textEn, LIMITS.feature) })).filter((x) => x.text);
const imageList = (value) => (Array.isArray(value) ? value : []).map(safeImage).filter(Boolean);
const idList = (value) => [...new Set((Array.isArray(value) ? value : []).map((x) => String(x?._id || x)).filter(isId))];
const price = (value) => (value === '' || value === null || value === undefined ? null : Number(value));

/** მარაგის რედაქტირება: თუ ადმინს რაოდენობა არ შეუცვლია, რჩება ბაზის მიმდინარე (გაყიდვებით შეცვლილი) მნიშვნელობა */
const editedStock = (incoming, before, current) => {
  const next = price(incoming);
  return before !== undefined && price(before) === next && current !== undefined ? current : next;
};
/** უცვლელი ძველი კოდი მიიღება, თუნდაც ახალ ფორმატს არ აკმაყოფილებდეს; შეცვლილი მოწმდება; არსებულის გასუფთავება აკრძალულია */
const editedSku = (incoming, current = '') => {
  if (current && normalizeSku(incoming) === normalizeSku(current)) return current;
  const sku = parseSku(incoming);
  if (current && !sku) throw httpError(400, 'SKU სავალდებულოა - არსებულ კოდს ვერ გაასუფთავებთ', { code: 'SKU_REQUIRED' });
  return sku;
};

const optionsKey = (options) => options.map((o) => `${o.key}=${o.value}`).sort().join('|');

const applyProductInput = (product, body) => {
  const set = (field, convert = (v) => v) => {
    if (body[field] !== undefined) product[field] = convert(body[field]);
  };
  ['name', 'shortDescription', 'warranty'].forEach((f) => [f, `${f}En`].forEach((field) => set(field, (v) => text(v, LIMITS[f]))));
  set('description', cleanHtml);
  set('descriptionEn', cleanHtml);
  set('features', featureList);
  set('price', Number);
  set('oldPrice', price);
  set('onSale', Boolean);
  set('sku', (v) => editedSku(v, product.sku) || undefined);
  set('brand', (v) => (isId(String(v?._id || v)) ? String(v?._id || v) : null));
  set('category');
  set('specifications', pairs);
  set('attributes', filterValues);
  set('image', safeImage);
  set('images', imageList);
  set('inStock', Boolean);
  set('isActive', Boolean);
  set('isFeatured', Boolean);
  set('condition');
  set('relatedProducts', idList);
  set('compatibleProducts', idList);
  if (body.stockQuantity !== undefined) {
    product.stockQuantity = editedStock(body.stockQuantity, body.stockQuantityBefore, product.isNew ? undefined : product.stockQuantity);
  }
  if (Array.isArray(body.variants)) {
    const existing = new Map((product.variants || []).map((v) => [String(v._id), v]));
    // არსებულ ვარიანტს გამოტოვებული ველი უცვლელი რჩება — პანელი არ აგზავნის იმას, რისი შეცვლის უფლებაც არ აქვს
    product.variants = body.variants.map((v) => {
      const old = existing.get(String(v._id));
      const field = (name, convert) => (v[name] === undefined && old ? old[name] : convert(v[name]));
      return {
        // უცხო _id არ მიიღება: ვარიანტის იდენტიფიკატორს სერვერი ქმნის
        ...(old ? { _id: old._id, reservedQuantity: old.reservedQuantity || 0, lowStockThreshold: old.lowStockThreshold, stockUpdatedAt: old.stockUpdatedAt } : {}),
        sku: field('sku', (x) => editedSku(x, old?.sku)),
        options: field('options', pairs),
        price: field('price', Number),
        oldPrice: field('oldPrice', price),
        // ცარიელი — რაოდენობა არ აღირიცხება; გამოტოვებული ახალ ვარიანტს 0-ით ქმნის
        stockQuantity: field('stockQuantity', (x) => (x === undefined ? 0 : editedStock(x, v.stockQuantityBefore, old?.stockQuantity))),
        inStock: field('inStock', (x) => x !== false),
        images: field('images', imageList),
        isActive: field('isActive', (x) => x !== false),
      };
    });
    const keys = product.variants.map((v) => optionsKey(v.options));
    if (keys.some((k) => !k)) throw httpError(400, 'თითოეულ ვარიანტს უნდა ჰქონდეს მინიმუმ ერთი მახასიათებელი');
    if (new Set(keys).size !== keys.length) throw httpError(400, 'ვარიანტები მეორდება');
  }
  if (product.onSale && !(product.oldPrice > product.price) && !product.variants?.length) {
    throw httpError(400, 'ძველი ფასი უნდა აღემატებოდეს მიმდინარეს');
  }
};

/** კატეგორიის მახასიათებლების შემოწმება პანელის ფორმისთვის; იმპორტი იმავე წესებს preview-ში იყენებს. ყველა შეცდომა ერთად ბრუნდება */
const assertAttributes = (product, before, tree) => {
  const issues = checkProductAttributes(product, before, tree).map(([code, params]) => issue('attributes', code, params));
  if (issues.length) throw httpError(400, issues.map((i) => i.message).join('. '), { code: 'ATTRIBUTES_INVALID', issues });
};

/**
 * შენახვა ტრანზაქციის შიგნით: კოდების დაკავება, მარაგის ისტორია და წარმოებული ველები ერთად. before — snapshot ცვლილებამდე,
 * context — ვინ და საიდან ცვლის მარაგს. აბრუნებს ავტომატურად მინიჭებულ კოდებს და მარაგის ჩანაწერებს.
 */
const storeProduct = async (product, before, { session, tree, context }) => {
  const categories = tree || (await loadCategoryTree());
  if (!categories.find(product.category)) throw httpError(400, 'აირჩიეთ კატეგორია');
  const generated = await fillMissingSkus(product, before);
  const movements = stockEdits(before, product, context);
  deriveStock(product);
  await refreshDerived(product, categories);
  await claimSkus(product, session);
  await product.save({ session });
  await writeMovements(movements, session);
  return { generated, movements };
};

const loadProduct = async (id, session) => {
  const product = isId(String(id)) ? await Product.findById(id).session(session) : null;
  if (!product) throw httpError(404, 'პროდუქტი ვერ მოიძებნა');
  return product;
};

module.exports = { LIMITS, pairs, featureList, optionsKey, applyProductInput, assertAttributes, storeProduct, loadProduct };
