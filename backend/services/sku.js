const Product = require('../models/Product');
const SkuEntry = require('../models/SkuEntry');
const Counter = require('../models/Counter');
const { httpError } = require('../utils/helpers');

/*
 * SKU — პროდუქტისა და ვარიანტის უცვლელი კოდი. ინახება დიდი ასოებით; უნიკალურობას მთელ კატალოგში (პროდუქტები და ვარიანტები
 * ერთად) sku_registry იცავს, რომელშიც ჩაწერა პროდუქტის შენახვასთან ერთ ტრანზაქციაშია.
 */
const SKU_MAX = 64;
const SKU_RE = /^[A-Z0-9][A-Z0-9_-]*$/;
const COUNTER = 'sku';

const normalizeSku = (value) => String(value ?? '').trim().toUpperCase();
const isValidSku = (sku) => sku.length <= SKU_MAX && SKU_RE.test(sku);
const skuError = (message, code, sku) => httpError(code === 'SKU_DUPLICATE' ? 409 : 400, message, { code, sku });
const invalidSku = (sku) => skuError(`SKU „${sku}" არასწორია: დასაშვებია A-Z, 0-9, - და _, მაქსიმუმ ${SKU_MAX} სიმბოლო`, 'SKU_INVALID', sku);
const duplicateSku = (sku) => skuError(`SKU „${sku}" უკვე გამოყენებულია`, 'SKU_DUPLICATE', sku);

/** პანელიდან ან ფაილიდან მიღებული კოდი: ნორმალიზებული ან შეცდომა; ცარიელი რჩება ცარიელი */
const parseSku = (value) => {
  const sku = normalizeSku(value);
  if (sku && !isValidSku(sku)) throw invalidSku(sku);
  return sku;
};

/** [{ sku, variant }] — პროდუქტის ყველა კოდი; variant: null — თვითონ პროდუქტი */
const skusOf = (product) => [{ sku: normalizeSku(product.sku), variant: null }, ...(product.variants || []).map((v) => ({ sku: normalizeSku(v.sku), variant: v._id }))].filter((x) => x.sku);

/** რომელი კოდებია დაკავებული: რეესტრში ან ჯერ დაურეგისტრირებელ ძველ პროდუქტში. აბრუნებს Map(sku → { product, variant, status }) */
const findOwners = async (skus, session = null) => {
  const owners = new Map();
  if (!skus.length) return owners;
  for (const e of await SkuEntry.find({ _id: { $in: skus } }).session(session).lean()) owners.set(e._id, { product: String(e.product), variant: e.variant && String(e.variant), status: e.status });
  const wanted = new Set(skus);
  const products = await Product.find({ $or: [{ sku: { $in: skus } }, { 'variants.sku': { $in: skus } }] })
    .collation({ locale: 'en', strength: 2 }).select('sku variants._id variants.sku').session(session).lean();
  for (const p of products) for (const { sku, variant } of skusOf(p)) if (wanted.has(sku) && !owners.has(sku)) owners.set(sku, { product: String(p._id), variant: variant && String(variant), status: 'active' });
  return owners;
};

const prefix = () => {
  const value = normalizeSku(process.env.SKU_PREFIX);
  return isValidSku(value) && value.length <= 10 ? value : 'ARG';
};
/** ახალი კოდები: ARG-000001 … მრიცხველი ატომურია და უკან არ ბრუნდება, ამიტომ პარალელურად ერთი და იგივე არ გაიცემა */
const generateSkus = async (count = 1) => {
  const result = [];
  while (result.length < count) {
    const missing = count - result.length;
    const { seq } = await Counter.findOneAndUpdate({ _id: COUNTER }, { $inc: { seq: missing } }, { upsert: true, returnDocument: 'after' });
    const batch = Array.from({ length: missing }, (_, i) => `${prefix()}-${String(seq - missing + 1 + i).padStart(6, '0')}`);
    const taken = await findOwners(batch); // ხელით შეყვანილი ან ძველი კოდი შეიძლება დაემთხვეს
    result.push(...batch.filter((s) => !taken.has(s)));
  }
  return result;
};
/** ვარიანტის კოდები პროდუქტის კოდიდან: ARG-000001-01, -02 … exclude — ფორმაში უკვე გამოყენებული */
const generateVariantSkus = async (parentSku, count, exclude = []) => {
  const parent = normalizeSku(parentSku);
  if (!isValidSku(parent) || parent.length > SKU_MAX - 5) return generateSkus(count);
  const used = new Set(exclude.map(normalizeSku));
  const result = [];
  for (let from = 1; result.length < count; from += 50) {
    const batch = Array.from({ length: 50 }, (_, i) => `${parent}-${String(from + i).padStart(2, '0')}`).filter((s) => !used.has(s));
    const taken = await findOwners(batch);
    result.push(...batch.filter((s) => !taken.has(s)));
  }
  return result.slice(0, count);
};

/** კოდი, რომელიც აკლია: ახალ პროდუქტსა და ახალ ვარიანტს ავტომატურად ენიჭება. აბრუნებს მინიჭებულს */
const fillMissingSkus = async (product, before) => {
  const generated = [];
  if (product.isNew && !product.sku) {
    [product.sku] = await generateSkus(1);
    generated.push(product.sku);
  }
  const known = new Set((before?.variants || []).map((v) => String(v._id)));
  const missing = (product.variants || []).filter((v) => !v.sku && !known.has(String(v._id)));
  if (missing.length) {
    const skus = await generateVariantSkus(product.sku, missing.length, skusOf(product).map((x) => x.sku));
    missing.forEach((v, i) => (v.sku = skus[i]));
    generated.push(...skus);
  }
  return generated;
};

/** რეესტრის განახლება პროდუქტის შენახვასთან ერთ ტრანზაქციაში. სხვისი ან გამეორებული კოდი მთელ ოპერაციას აუქმებს */
const claimSkus = async (product, session) => {
  const wanted = new Map();
  for (const { sku, variant } of skusOf(product)) {
    if (wanted.has(sku)) throw duplicateSku(sku);
    wanted.set(sku, variant);
  }
  const owners = await findOwners([...wanted.keys()], session);
  for (const sku of wanted.keys()) if (owners.has(sku) && owners.get(sku).product !== String(product._id)) throw duplicateSku(sku);
  const registered = new Map((await SkuEntry.find({ product: product._id }).session(session).lean()).map((e) => [e._id, e]));
  const ops = [];
  for (const [sku, variant] of wanted) {
    const current = registered.get(sku);
    if (!current) ops.push({ insertOne: { document: { _id: sku, product: product._id, variant, status: 'active' } } });
    else if (current.status !== 'active' || String(current.variant || '') !== String(variant || '')) ops.push({ updateOne: { filter: { _id: sku }, update: { $set: { variant, status: 'active' } } } });
  }
  for (const [sku, entry] of registered) if (!wanted.has(sku) && entry.status === 'active') ops.push({ updateOne: { filter: { _id: sku }, update: { $set: { status: 'retired' } } } });
  if (ops.length) await SkuEntry.bulkWrite(ops, { session });
};
/** წაშლილი პროდუქტის კოდები დაკავებული რჩება: შეკვეთებსა და მარაგის ისტორიაში ისინი კვლავ მას ნიშნავს */
const retireSkus = async (product, session) => {
  await claimSkus({ _id: product._id, sku: '', variants: [] }, session);
  const missing = skusOf(product).map((x) => ({ insertOne: { document: { _id: x.sku, product: product._id, variant: x.variant, status: 'retired' } } }));
  const known = new Set((await SkuEntry.find({ product: product._id }).session(session).select('_id').lean()).map((e) => e._id));
  const ops = missing.filter((o) => !known.has(o.insertOne.document._id));
  if (ops.length) await SkuEntry.bulkWrite(ops, { session });
};

module.exports = { SKU_MAX, normalizeSku, isValidSku, parseSku, skusOf, findOwners, generateSkus, generateVariantSkus, fillMissingSkus, claimSkus, retireSkus, duplicateSku };
