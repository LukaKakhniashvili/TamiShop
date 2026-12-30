/*
 * იმპორტის გეგმა: სტრიქონები → პროდუქტები, ცვლილებები და შეცდომები. აქ არაფერი ინახება: preview და შესრულება ერთსა და იმავე
 * ფუნქციას იყენებს (evaluate), ამიტომ შესრულდება ზუსტად ის, რაც გამოჩნდა, ან — თუ ბაზა შეიცვალა — არაფერი.
 */
const crypto = require('crypto');
const mongoose = require('mongoose');
const Product = require('../../models/Product');
const Brand = require('../../models/Brand');
const { REGISTRY } = require('../../constants/permissions');
const { issue } = require('../../constants/transfer');
const { loadCategoryTree } = require('../categoryTree');
const { checkProductAttributes } = require('../attributes');
const { deriveStock, isTracked, resolveAdjustment, stockEdits } = require('../inventory');
const { requiredPermissions, snapshot } = require('../productAccess');
const { applyProductInput } = require('../productInput');
const { variantLabel } = require('../productService');
const { getStoreSettings } = require('../storeSettings');
const { findOwners, isValidSku, normalizeSku } = require('../sku');
const { stripHtml } = require('../../utils/sanitize');
const { isId, slugify } = require('../../utils/helpers');
const { BY_KEY, COLUMNS, PAIRS, cellText, readCell } = require('./columns');
const { SPEC_COLUMNS, formulaIssues } = require('./fileReader');

const loadContext = async () => {
  const [tree, brandList, settings] = await Promise.all([loadCategoryTree(), Brand.find().select('name nameEn slug').lean(), getStoreSettings()]);
  const byId = new Map(brandList.map((b) => [String(b._id), b]));
  return { tree, lowStock: settings.lowStockThreshold, brands: { byId, find: (v) => byId.get(v) || brandList.find((b) => b.slug === String(v).toLowerCase()) } };
};

const IGNORED = new Set(['product_id', 'variant_id', 'parent_sku', 'currency', 'stock_adjustment', 'stock_quantity', 'category_name_ka', 'category_name_en', 'brand_name', 'reserved', 'available', 'inventory_status', 'translation_status', 'created_at', 'updated_at']);
const DIFF = { product: COLUMNS.filter((c) => c.kinds.includes('product') && !IGNORED.has(c.key)), variant: COLUMNS.filter((c) => c.kinds.includes('variant') && !IGNORED.has(c.key)) };
const DERIVED = new Set(['on_hand', 'price', 'old_price', 'availability', 'tracking']); // ვარიანტებიანი პროდუქტის რიცხვები ვარიანტებიდანაა
const short = (value) => {
  const plain = /<[a-z/]/i.test(value) ? stripHtml(value) : value;
  return plain.length > 200 ? `${plain.slice(0, 200)}…` : plain;
};
const cells = (kind, item, product, context) => DIFF[kind].map((c) => [c.key, item && !(kind === 'product' && item.variants?.length && DERIVED.has(c.key)) ? cellText(c.get(item, { ...context, product })) : '']);
const diffOf = (kind, before, after, context) => {
  const old = cells(kind, before.item, before.product, context);
  return cells(kind, after.item, after.product, context).flatMap(([field, next], i) => (next === old[i][1] ? [] : [{ field, previous: old[i][1], next }]));
};

// ---------------------------------------------------------------- სტრიქონების მიბმა ჩანაწერებზე

/** აბრუნებს { groups, orphans }: group — ერთი პროდუქტის ყველა სტრიქონი; orphans — სტრიქონები, რომლებიც ვერსად მიება */
const groupRecords = async ({ products, variants, specs }, mode) => {
  const all = [...products, ...variants];
  const skus = [...new Set(all.flatMap((r) => [normalizeSku(r.cells.sku), normalizeSku(r.cells.parent_sku)]).filter(Boolean))];
  const owners = await findOwners(skus);
  const ids = [...new Set([...all.map((r) => r.cells.product_id), ...[...owners.values()].map((o) => o.product)].filter(isId))];
  const variantIds = [...new Set(variants.map((r) => r.cells.variant_id).filter(isId))];
  const docs = await Product.find({ $or: [{ _id: { $in: ids } }, { 'variants._id': { $in: variantIds } }] });
  const byId = new Map(docs.map((d) => [String(d._id), d]));
  const byVariant = new Map(docs.flatMap((d) => d.variants.map((v) => [String(v._id), d])));

  const groups = [];
  const orphans = [];
  const byDoc = new Map();
  const byFileSku = new Map(); // ახალი პროდუქტი ამავე ფაილში
  const seenSku = new Map();
  const groupOf = (doc) => {
    const key = String(doc._id);
    if (!byDoc.has(key)) {
      const group = { key, doc, productRow: null, variantRows: [], specs: null };
      byDoc.set(key, group);
      groups.push(group);
    }
    return byDoc.get(key);
  };
  const checkSku = (record, sku, legacy) => {
    if (!sku) return [];
    const errors = [];
    if (!legacy && !isValidSku(sku)) errors.push(issue('sku', 'SKU_INVALID'));
    if (seenSku.has(sku)) errors.push(issue('sku', 'SKU_REPEATED', { row: seenSku.get(sku) }));
    else seenSku.set(sku, record.row);
    return errors;
  };
  /** სხვისი კოდი: owner — ვის ეკუთვნის, own — ეს ჩანაწერი */
  const ownerIssue = (sku, productId, variantId) => {
    const owner = owners.get(sku);
    if (!owner || (owner.product === productId && (owner.status === 'retired' || owner.variant === variantId))) return [];
    return [issue('sku', owner.status === 'retired' ? 'SKU_RETIRED' : 'SKU_TAKEN')];
  };

  for (const record of products) {
    const id = record.cells.product_id;
    const sku = normalizeSku(record.cells.sku);
    const owner = owners.get(sku);
    const errors = formulaIssues(record);
    let doc = null;
    if (id) {
      if (mode === 'create') errors.push(issue('product_id', 'CREATE_WITH_ID'));
      else if (!isId(id)) errors.push(issue('product_id', 'ID'));
      else if (!(doc = byId.get(id.toLowerCase()))) errors.push(issue('product_id', 'PRODUCT_NOT_FOUND'));
      else if (sku) errors.push(...ownerIssue(sku, String(doc._id), null));
    } else if (owner?.status === 'active' && !owner.variant) {
      if (mode === 'create') errors.push(issue('sku', 'SKU_EXISTS'));
      else doc = byId.get(owner.product);
    } else if (owner) errors.push(issue('sku', owner.status === 'retired' ? 'SKU_RETIRED' : 'SKU_TAKEN'));
    else if (mode === 'update') errors.push(sku ? issue('sku', 'SKU_UNKNOWN') : issue('product_id', 'IDENTITY', { id: 'product_id' }));
    errors.push(...checkSku(record, sku, normalizeSku(doc?.sku) === sku));
    const row = { ...record, sku, errors };
    let group;
    if (doc) {
      group = groupOf(doc);
      if (group.productRow) {
        errors.push(issue('product_id', 'ROW_REPEATED', { row: group.productRow.row }));
        orphans.push({ kind: 'product', ...row });
        continue;
      }
    } else {
      group = { key: `new:${record.row}`, doc: null, productRow: null, variantRows: [], specs: null, unresolved: errors.length > 0 };
      groups.push(group);
    }
    group.productRow = row;
    if (sku && !byFileSku.has(sku)) byFileSku.set(sku, group);
  }

  const parentOf = ({ product_id: id, parent_sku: rawSku }) => {
    const sku = normalizeSku(rawSku);
    if (id) return byDoc.get(id.toLowerCase()) || (byId.has(id.toLowerCase()) ? groupOf(byId.get(id.toLowerCase())) : null);
    if (byFileSku.has(sku)) return byFileSku.get(sku);
    const owner = owners.get(sku);
    return owner?.status === 'active' && !owner.variant && byId.has(owner.product) ? groupOf(byId.get(owner.product)) : null;
  };
  for (const record of variants) {
    const { product_id: productId, parent_sku: parentSku, variant_id: variantId } = record.cells;
    const sku = normalizeSku(record.cells.sku);
    const owner = owners.get(sku);
    const errors = formulaIssues(record);
    const reject = (...extra) => orphans.push({ kind: 'variant', ...record, sku, errors: [...errors, ...extra] });
    if (variantId && !isId(variantId)) {
      reject(issue('variant_id', 'ID'));
      continue;
    }
    const known = variantId ? byVariant.get(variantId.toLowerCase()) : null;
    if (variantId && !known) {
      reject(issue('variant_id', 'VARIANT_NOT_FOUND'));
      continue;
    }
    const byOwner = !variantId && owner?.status === 'active' && owner.variant ? byId.get(owner.product) : null;
    let group;
    if (productId || parentSku) {
      group = parentOf(record.cells);
      if (!group) {
        reject(issue(productId ? 'product_id' : 'parent_sku', 'PARENT_NOT_FOUND'));
        continue;
      }
    } else if (known || byOwner) group = groupOf(known || byOwner);
    else {
      reject(issue('parent_sku', 'PARENT'));
      continue;
    }
    if (known && group.doc !== known) {
      reject(issue('variant_id', 'PARENT_MISMATCH'));
      continue;
    }
    let target = variantId?.toLowerCase() || null;
    if (target) {
      if (mode === 'create') errors.push(issue('variant_id', 'CREATE_WITH_ID'));
      else if (sku) errors.push(...ownerIssue(sku, String(group.doc._id), target));
    } else if (byOwner && byOwner === group.doc) {
      if (mode === 'create') errors.push(issue('sku', 'SKU_EXISTS'));
      target = owner.variant;
    } else {
      if (owner && !(owner.status === 'retired' && group.doc && owner.product === String(group.doc._id))) errors.push(issue('sku', owner.status === 'retired' ? 'SKU_RETIRED' : 'SKU_TAKEN'));
      if (mode === 'update') errors.push(sku ? issue('sku', 'SKU_UNKNOWN') : issue('variant_id', 'IDENTITY', { id: 'variant_id' }));
      else if (mode === 'create' && group.doc) errors.push(issue('parent_sku', 'CREATE_VARIANT'));
      else if (group.doc && !group.doc.variants.length) errors.push(issue('parent_sku', 'FIRST_VARIANT'));
    }
    errors.push(...checkSku(record, sku, target && normalizeSku(group.doc?.variants.id(target)?.sku) === sku));
    const twin = target && group.variantRows.find((r) => r.variantId === target);
    if (twin) errors.push(issue('variant_id', 'ROW_REPEATED', { row: twin.row }));
    if (group.unresolved) errors.push(issue('parent_sku', 'PARENT_INVALID'));
    group.variantRows.push({ ...record, sku, variantId: target, errors });
  }

  for (const record of specs) {
    const sku = normalizeSku(record.cells.product_sku);
    const group = record.cells.product_id ? byDoc.get(record.cells.product_id.toLowerCase()) : byFileSku.get(sku);
    if (!group?.productRow) orphans.push({ kind: 'specification', ...record, sku, errors: [...formulaIssues(record), issue('product_sku', 'SPEC_PARENT')] });
    else (group.specs ||= []).push(record);
  }
  return { groups, orphans };
};

/** Specifications ფურცლის ხაზები → ერთი უჯრა; ერთი [CLEAR] სიას ასუფთავებს */
const specCell = (specs) => {
  const clear = specs.find((s) => s.cells.name_ka?.toUpperCase() === '[CLEAR]');
  if (clear) return '[CLEAR]';
  return PAIRS.get(specs.map(({ cells: c }) => ({ key: c.name_ka, keyEn: c.name_en, value: c.value_ka, valueEn: c.value_en })));
};

// ---------------------------------------------------------------- ერთი პროდუქტი

/** მარაგის უჯრები → { stockQuantity?, inStock? } და საჭირო უფლებები */
const stockInput = (record, item, isNew, context, permissions) => {
  const read = (key) => {
    const column = BY_KEY.get(key);
    const r = readCell(column, record.cells[key], isNew ? undefined : column.get(item, context), context);
    if (r.error) throw r.error;
    return r.value;
  };
  const [tracking, adjustment, quantity, availability] = ['tracking', 'stock_adjustment', 'stock_quantity', 'availability'].map(read);
  const change = adjustment && adjustment !== 'unchanged' ? adjustment : null;
  const was = !isNew && isTracked(item);
  const tracked = tracking ? tracking === 'tracked' : isNew ? quantity !== undefined : was;
  if (!tracked) {
    if (quantity !== undefined || change) throw issue('stock_quantity', 'STOCK_UNTRACKED');
    if (was) permissions.add('inventory.tracking.manage');
    else if (!isNew && availability !== undefined) permissions.add('products.stock.update');
    else if (isNew && availability === false) permissions.add('products.stock.update');
    if (!was && !isNew && availability === undefined) return {};
    return { stockQuantity: null, inStock: availability ?? (was ? item.stockQuantity > 0 : true) };
  }
  if (availability !== undefined) throw issue('availability', 'AVAILABILITY');
  if (!was) {
    if ((!isNew && change !== 'set') || (change && change !== 'set')) throw issue('stock_adjustment', 'STOCK_OPENING');
    if (quantity === undefined) throw issue('stock_quantity', isNew ? 'STOCK_QUANTITY' : 'STOCK_OPENING');
    permissions.add('inventory.adjust');
    if (!isNew) permissions.add('inventory.tracking.manage');
    return { stockQuantity: quantity };
  }
  if (!change) {
    if (quantity !== undefined) throw issue('stock_adjustment', 'STOCK_MODE');
    return {};
  }
  if (quantity === undefined) throw issue('stock_quantity', 'STOCK_QUANTITY');
  const result = resolveAdjustment(item, change, quantity);
  if (result.change) permissions.add('inventory.adjust');
  return { stockQuantity: result.quantity };
};

const asIssue = (err, field = '') => {
  if (err.code && err.message && err.messageEn) return err;
  if (err instanceof mongoose.Error.ValidationError) return { field, code: 'INVALID', message: Object.values(err.errors)[0].message, messageEn: Object.values(err.errors)[0].message };
  if (err.statusCode && err.statusCode < 500) return { field, code: err.details?.code || 'INVALID', message: err.message, messageEn: err.message };
  throw err;
};

/** doc — ახლად ჩატვირთული დოკუმენტი ან null (ახალი). აბრუნებს შეცვლილ, მაგრამ შეუნახავ პროდუქტს და სტრიქონების ანგარიშს */
const evaluate = async (group, doc, context, can) => {
  const isNew = !doc;
  const product = doc || new Product({ slug: `import-${new mongoose.Types.ObjectId()}`, inStock: true });
  const before = snapshot(product);
  const variable = Boolean(before.variants.length || group.variantRows.length);
  const permissions = new Set();
  const body = {};
  const rows = [];

  const readRow = (kind, record, item, target, recordIsNew) => {
    const errors = [...record.errors];
    const local = { ...context, product: before };
    for (const column of COLUMNS) {
      if (!column.kinds.includes(kind) || column.identity || column.readOnly) continue;
      const cell = column.key === 'specifications' && group.specs ? specCell(group.specs) : record.cells[column.key];
      if (kind === 'product' && variable && column.variantOwned) {
        if (cellText(cell) && cellText(cell).toLowerCase() !== 'unchanged') errors.push(issue(column.key, 'VARIANT_FIELD'));
        continue;
      }
      if (column.stock) continue;
      const r = readCell(column, cell, recordIsNew ? undefined : column.get(item, local), local);
      if (r.error) errors.push(r.error);
      else if (r.clear) column.set(target, column.key === 'low_stock_threshold' ? null : '');
      else if (r.value !== undefined) column.set(target, r.value);
      else if (recordIsNew && column.required && !record.errors.length) errors.push(issue(column.key, 'REQUIRED'));
    }
    if (record.sku && record.sku !== normalizeSku(item?.sku)) target.sku = record.sku;
    if (!(kind === 'product' && variable)) {
      try {
        Object.assign(target, stockInput(record, item, recordIsNew, local, permissions));
      } catch (err) {
        errors.push(asIssue(err, 'stock_quantity'));
      }
      const price = target.price ?? item?.price;
      const oldPrice = target.oldPrice === undefined ? item?.oldPrice : target.oldPrice || null;
      const touched = target.price !== undefined || target.oldPrice !== undefined;
      if (touched && price !== undefined && oldPrice && !(oldPrice > price) && (kind === 'variant' || target.oldPrice !== undefined || item?.onSale)) errors.push(issue('old_price', 'OLD_PRICE'));
      if (kind === 'product' && target.oldPrice !== undefined) target.onSale = Boolean(target.oldPrice);
    }
    const warnings = !recordIsNew && target.sku && item.sku ? [issue('sku', 'SKU_CHANGE')] : [];
    const report = { row: record.row, kind, isNew: recordIsNew, errors, warnings };
    rows.push(report);
    return report;
  };

  const productReport = group.productRow ? readRow('product', group.productRow, before, body, isNew) : null;
  const variantReports = [];
  if (group.variantRows.length) {
    const list = before.variants.map((v) => ({ _id: String(v._id) }));
    for (const record of group.variantRows) {
      const old = record.variantId ? before.variants.find((v) => String(v._id) === record.variantId) : null;
      const target = old ? list.find((v) => v._id === record.variantId) : { isActive: true };
      if (record.variantId && !old) record.errors.push(issue('variant_id', 'VARIANT_NOT_FOUND')); // წაიშალა preview-ის შემდეგ
      if (!old) list.push(target);
      variantReports.push([readRow('variant', record, old, target, !old), target]);
    }
    body.variants = list;
  }

  const failed = () => rows.some((r) => r.errors.length);
  const general = (error) => rows[0].errors.push(error);
  if (!failed()) {
    try {
      applyProductInput(product, body);
      if (body.lowStockThreshold !== undefined) product.lowStockThreshold = body.lowStockThreshold;
      (body.variants || []).forEach((v, i) => v.lowStockThreshold !== undefined && (product.variants[i].lowStockThreshold = v.lowStockThreshold));
      if (isNew) product.slug = `${slugify(product.name, 'product')}-${Date.now().toString(36)}${group.productRow.row.toString(36)}`;
      if (isNew && variable) product.price = Math.min(...product.variants.map((v) => v.price));
      if (context.tree.find(product.category)) checkProductAttributes(product, isNew ? null : before, context.tree).forEach(([code, params]) => general(issue('attributes', code, params)));
      const after = snapshot(product);
      const needed = requiredPermissions(before, after).filter((p) => p !== 'products.stock.update' && !(isNew && ['products.update', 'products.price.update'].includes(p)));
      needed.forEach((p) => permissions.add(p));
      if (isNew) {
        permissions.add('products.create');
        // ახალი პროდუქტი ჩართვის უფლების გარეშე გამორთული იქმნება
        if (body.isActive === undefined && !can('products.activate')) product.isActive = false;
        else if (product.isActive) permissions.add('products.activate');
      } else if ((before.isActive !== false) !== (after.isActive !== false)) permissions.add(after.isActive ? 'products.activate' : 'products.deactivate');
      stockEdits(before, product, {});
      deriveStock(product);
      await product.validate();
    } catch (err) {
      general(asIssue(err));
    }
    for (const p of permissions) if (!can(p)) general(issue('', 'PERMISSION', { permission: `${REGISTRY.get(p).ka} (${p})` }));
  }

  const after = snapshot(product);
  const finish = (report, record, item, previous) => {
    const changes = failed() ? [] : diffOf(report.kind, { item: report.isNew ? null : previous, product: before }, { item, product: after }, context);
    return {
      row: report.row, kind: report.kind, sku: item?.sku || record.sku || '',
      name: report.kind === 'variant' ? [after.name, variantLabel(item)].filter(Boolean).join(' - ') : after.name || record.cells.name_ka || '',
      operation: report.isNew ? 'create' : changes.length ? 'update' : 'unchanged',
      changes, errors: report.errors, warnings: report.warnings,
    };
  };
  const reports = [];
  if (productReport) reports.push(finish(productReport, group.productRow, after, before));
  variantReports.forEach(([report, target], i) => {
    const record = group.variantRows[i];
    const index = body.variants.indexOf(target);
    const item = failed() ? before.variants.find((v) => String(v._id) === record.variantId) : after.variants[index];
    reports.push(finish(report, record, item, before.variants.find((v) => String(v._id) === record.variantId)));
  });
  const valid = !failed();
  const signature = crypto.createHash('sha256').update(JSON.stringify(reports.map((r) => [r.row, r.kind, r.operation, r.changes, r.errors.map((e) => [e.field, e.code])]))).digest('hex');
  return { valid, isNew, product, before, body, reports, signature, changed: valid && reports.some((r) => r.operation !== 'unchanged') };
};

// ---------------------------------------------------------------- მთელი ფაილი

const publicReport = ({ changes, ...r }) => ({ ...r, changes: changes.map((c) => ({ ...c, previous: short(c.previous), next: short(c.next) })) });
const analyze = async (records, mode, can) => {
  const context = await loadContext();
  const { groups, orphans } = await groupRecords(records, mode);
  const reports = orphans.map(({ row, kind, sku, cells: c, errors }) => ({ row, kind, sku, name: c.name_ka || '', operation: 'invalid', changes: [], errors, warnings: [] }));
  const signatures = [];
  for (const group of groups) {
    const result = await evaluate(group, group.doc, context, can);
    group.signature = result.signature;
    group.changed = result.changed;
    delete group.doc; // შესრულებისას თავიდან იტვირთება
    signatures.push(result.signature);
    reports.push(...result.reports.map(publicReport));
  }
  const count = (test) => reports.filter(test).length;
  const invalid = count((r) => r.errors.length);
  const ok = (kind, operation) => count((r) => !r.errors.length && r.kind === kind && r.operation === operation);
  const summary = {
    total: records.products.length + records.variants.length + records.specs.length,
    productsCreated: ok('product', 'create'), productsUpdated: ok('product', 'update'), variantsCreated: ok('variant', 'create'), variantsUpdated: ok('variant', 'update'),
    unchanged: count((r) => !r.errors.length && r.operation === 'unchanged'), invalid,
    stockAdjustments: count((r) => r.changes.some((c) => c.field === 'on_hand')), priceChanges: count((r) => r.operation === 'update' && r.changes.some((c) => ['price', 'old_price'].includes(c.field))),
  };
  const kinds = { product: 0, variant: 1, specification: 2 };
  reports.sort((a, b) => (records.specs.length || records.variants.length ? kinds[a.kind] - kinds[b.kind] : 0) || a.row - b.row);
  const signature = crypto.createHash('sha256').update(JSON.stringify([signatures, orphans.map((o) => [o.kind, o.row, o.errors.map((e) => e.code)])])).digest('hex');
  return { context, groups, reports, summary, signature };
};

module.exports = { SPEC_COLUMNS, analyze, evaluate, loadContext };
