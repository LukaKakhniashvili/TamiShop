/*
 * იმპორტის შესრულება და გაუქმება. თითო პროდუქტი თავისი ვარიანტებით, SKU-ებითა და მარაგის ჩანაწერებით ერთი ტრანზაქციაა:
 * ან სრულად შეიცვლება, ან საერთოდ არა. ყოველი პროდუქტი შესრულებისას თავიდან იტვირთება და დადასტურებულ preview-ს უდარდება.
 */
const crypto = require('crypto');
const ImportBatch = require('../../models/ImportBatch');
const ImportRecord = require('../../models/ImportRecord');
const Order = require('../../models/Order');
const Product = require('../../models/Product');
const { HISTORY_DAYS, ROLLBACK_DAYS } = require('../../constants/transfer');
const { activeReservations } = require('../inventory');
const { snapshot } = require('../productAccess');
const { loadProduct, storeProduct } = require('../productInput');
const { loadCategoryTree } = require('../categoryTree');
const { httpError } = require('../../utils/helpers');
const { inTransaction } = require('../../utils/transaction');
const { evaluate } = require('./planner');

const DAY = 24 * 3600 * 1000;
const STALE_MS = 3 * 60 * 1000;
const HEARTBEAT_MS = 2000;
const MAX_ERRORS = 5000;

// იმპორტთან კავშირი არ აქვს: შეფასებები და გაყიდვების მთვლელი პროდუქტის რედაქტირება არ არის
const VOLATILE = ['salesCount', 'rating', 'reviewCount', 'facets', 'searchText', 'search', 'translationStatus', '__v', 'createdAt', 'slug'];
const stable = (value) => {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object' && !(value instanceof Date) && !value.toHexString) return Object.fromEntries(Object.keys(value).sort().map((k) => [k, stable(value[k])]));
  return value;
};
const fingerprint = (product) => {
  const data = Object.fromEntries(Object.entries(snapshot(product)).filter(([k]) => !VOLATILE.includes(k)));
  return crypto.createHash('sha256').update(JSON.stringify(stable(JSON.parse(JSON.stringify(data))))).digest('hex');
};
const conflict = () => httpError(409, 'ჩანაწერი შემოწმების შემდეგ შეიცვალა', { code: 'PLAN_STALE' });

const startBatch = (plan, staff, staffName, total) =>
  ImportBatch.create({
    plan: plan._id, status: 'processing', mode: plan.mode, fileName: plan.fileName, format: plan.format, fileHash: plan.fileHash, summary: plan.summary,
    staff: staff._id, staffName, progress: { done: 0, total }, startedAt: new Date(), heartbeatAt: new Date(), expiresAt: new Date(Date.now() + HISTORY_DAYS * DAY),
  });

const applyGroup = (group, { batch, context, can, actor }) =>
  inTransaction(async (session) => {
    const doc = group.key.startsWith('new:') ? null : await loadProduct(group.key, session);
    const result = await evaluate(group, doc, context, can);
    if (!result.valid || result.signature !== group.signature) throw conflict();
    const { product, before, isNew } = result;
    const { movements } = await storeProduct(product, before, { session, tree: context.tree, context: { ...actor, source: 'import', reason: `იმპორტი: ${batch.fileName}`.slice(0, 200), importBatch: batch._id, adjustmentType: 'import' } });
    const known = new Set(before.variants.map((v) => String(v._id)));
    const newVariants = product.variants.filter((v) => !known.has(String(v._id))).map((v) => v._id);
    await ImportRecord.create([{
      batch: batch._id, product: product._id, operation: isNew ? 'create' : 'update', rows: result.reports.map((r) => r.row), name: product.name, sku: product.sku || '',
      before: isNew ? null : before, newVariants, fingerprint: fingerprint(product), expiresAt: new Date(Date.now() + ROLLBACK_DAYS * DAY),
    }], { session });
    return { ...result, movements };
  });

/** ფონური შესრულება; პროგრესი და შედეგი ბაზაში იწერება. onSku, onAttributes — კოდისა და მახასიათებლების შეცვლის აუდიტი */
const runBatch = async (batch, groups, { context, can, actor, onSku = () => {}, onAttributes = () => {}, onFinish = () => {} }) => {
  const result = { created: 0, updated: 0, variantsCreated: 0, variantsUpdated: 0, unchanged: 0, failed: 0, stockAdjustments: 0 };
  const errors = [];
  let saved = Date.now();
  let done = 0;
  try {
    for (const group of groups) {
      const rows = [group.productRow, ...group.variantRows].filter(Boolean);
      if (!group.changed) result.unchanged += rows.length;
      else {
        try {
          const applied = await applyGroup(group, { batch, context, can, actor });
          for (const r of applied.reports) {
            if (r.operation === 'unchanged') result.unchanged += 1;
            else if (r.kind === 'product') result[r.isNew || r.operation === 'create' ? 'created' : 'updated'] += 1;
            else result[r.operation === 'create' ? 'variantsCreated' : 'variantsUpdated'] += 1;
            const sku = r.operation === 'update' && r.changes.find((c) => c.field === 'sku');
            if (sku?.previous) onSku(applied.product, sku);
            const attributes = r.kind === 'product' && r.changes.find((c) => c.field === 'attributes');
            if (attributes) onAttributes(applied.product, attributes);
          }
          result.stockAdjustments += applied.movements.length;
        } catch (err) {
          const known = err.statusCode && err.statusCode < 500;
          if (!known) console.error(`[import] ${batch._id}:`, err.message);
          const message = known ? err.message : 'ჩანაწერი ვერ შეინახა';
          result.failed += rows.length;
          rows.forEach((r) => errors.push({ row: r.row, sku: r.sku, field: '', code: err.details?.code || 'FAILED', message, messageEn: err.details?.code === 'PLAN_STALE' ? 'The record changed after validation' : 'The record could not be saved' }));
        }
      }
      done += 1;
      if (Date.now() - saved > HEARTBEAT_MS) {
        saved = Date.now();
        await ImportBatch.updateOne({ _id: batch._id }, { $set: { result, 'progress.done': done, heartbeatAt: new Date() } });
      }
    }
    const succeeded = result.created + result.updated + result.variantsCreated + result.variantsUpdated;
    const status = !result.failed ? 'completed' : succeeded ? 'partial' : 'failed';
    await ImportBatch.updateOne({ _id: batch._id }, { $set: { status, result, issues: errors.slice(0, MAX_ERRORS), 'progress.done': done, finishedAt: new Date() } });
    onFinish(status, result);
  } catch (err) {
    console.error(`[import] ${batch._id} interrupted:`, err.message);
    await ImportBatch.updateOne({ _id: batch._id }, { $set: { status: 'interrupted', result, issues: errors.slice(0, MAX_ERRORS), 'progress.done': done, finishedAt: new Date() } }).catch(() => {});
    onFinish('interrupted', result);
  }
};

/** სერვერი შუა იმპორტში გაითიშა: უკვე შენახული პროდუქტები სრულია, დანარჩენი ხელუხლებელი. თავიდან არ ეშვება — ფაილი ხელახლა მოწმდება */
const markInterrupted = async () => {
  const stale = await ImportBatch.find({ status: 'processing', heartbeatAt: { $lt: new Date(Date.now() - STALE_MS) } }).select('_id').lean();
  for (const { _id } of stale) {
    const records = await ImportRecord.find({ batch: _id }).select('operation newVariants').lean();
    const created = records.filter((r) => r.operation === 'create').length;
    await ImportBatch.updateOne({ _id, status: 'processing' }, { $set: { status: 'interrupted', finishedAt: new Date(), 'progress.done': records.length, 'result.created': created, 'result.updated': records.length - created } });
  }
};

/** რატომ ვერ გაუქმდება: null — შეიძლება */
const rollbackConflict = async (record, product, session = null) => {
  if (!product) return 'პროდუქტი წაშლილია';
  if (fingerprint(product) !== record.fingerprint) return 'პროდუქტი ან მისი მარაგი იმპორტის შემდეგ შეიცვალა';
  const sold = record.operation === 'create' ? { 'items.product': record.product } : record.newVariants.length ? { 'items.variantId': { $in: record.newVariants } } : null;
  if (sold && (await Order.exists(sold).session(session))) return 'იმპორტით დამატებული ჩანაწერი უკვე შეკვეთილია';
  if (record.operation === 'create' && activeReservations(product)) return 'პროდუქტი დაჯავშნილია';
  return null;
};
const RESTORED = Object.keys(Product.schema.paths).map((p) => p.split('.')[0]).filter((p, i, all) => all.indexOf(p) === i && !['_id', 'updatedAt', 'reservedQuantity', 'stockUpdatedAt', ...VOLATILE].includes(p));

const undoRecord = (record, { tree, actor, batch }) =>
  inTransaction(async (session) => {
    const claimed = await ImportRecord.findOneAndUpdate({ _id: record._id, rolledBack: false }, { $set: { rolledBack: true } }, { session });
    if (!claimed) return;
    const product = await Product.findById(record.product).session(session);
    const reason = await rollbackConflict(claimed, product, session);
    if (reason) throw httpError(409, `${record.name}: ${reason}`, { code: 'ROLLBACK_CONFLICT' });
    const current = snapshot(product);
    if (record.operation === 'create') {
      // ახალი პროდუქტი არ იშლება: ითიშება და მარაგი ნულდება; SKU მას რჩება, ამიტომ გასწორებული ფაილი upsert რეჟიმში იმავე პროდუქტს განაახლებს
      product.isActive = false;
      const items = product.variants.length ? product.variants : [product];
      items.forEach((i) => (i.stockQuantity = i.stockQuantity === null ? null : 0));
    } else RESTORED.forEach((field) => product.set(field, claimed.before[field] ?? undefined));
    await storeProduct(product, current, { session, tree, context: { ...actor, source: 'rollback', reason: `იმპორტის გაუქმება: ${batch.fileName}`.slice(0, 200), importBatch: batch._id } });
  });

/** ყველაფერი ან არაფერი მოწმდება წინასწარ; შეწყვეტილი გაუქმება თავიდან გაშვებისას გრძელდება */
const rollbackBatch = async (batch, actor) => {
  const records = await ImportRecord.find({ batch: batch._id }).sort('-_id').select('-before').lean();
  if (!records.length || records.some((r) => r.expiresAt < new Date())) throw httpError(409, `გაუქმება შესაძლებელია იმპორტიდან ${ROLLBACK_DAYS} დღის განმავლობაში`, { code: 'ROLLBACK_EXPIRED' });
  const pending = records.filter((r) => !r.rolledBack);
  const conflicts = [];
  for (const record of pending) {
    const reason = await rollbackConflict(record, await Product.findById(record.product));
    if (reason) conflicts.push({ product: record.product, name: record.name, sku: record.sku, rows: record.rows, reason });
  }
  if (conflicts.length) throw httpError(409, `იმპორტი ვერ გაუქმდება: ${conflicts.length} პროდუქტი მას შემდეგ შეიცვალა. არაფერი შეცვლილა.`, { code: 'ROLLBACK_CONFLICT', conflicts: conflicts.slice(0, 200) });
  const tree = await loadCategoryTree();
  for (const record of pending) await undoRecord(record, { tree, actor, batch });
  return records.length;
};

module.exports = { startBatch, runBatch, markInterrupted, rollbackBatch, fingerprint };
