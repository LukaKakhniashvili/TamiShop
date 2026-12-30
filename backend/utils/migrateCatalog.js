// კატალოგის, SKU-ს და მარაგის მიგრაცია: docs/catalog-inventory-localization.md
//
//   npm run migrate:catalog                                    — სრული ანგარიში (არაფერი იწერება)
//   npm run migrate:catalog -- --apply --confirm-db=<ბაზა>     — შესრულება
//   npm run migrate:catalog -- --verify                        — შედეგის შემოწმება (არაფერი იწერება)
//   npm run migrate:catalog -- --settle-reservations --confirm-db=<ბაზა>
//                                                              — მხოლოდ ძველ კოდზე დაბრუნებამდე: აქტიური რეზერვები ჩამოიწერება
//
// იცვლება: ახალი კოლექციები (sku_registry, counters, inventory_movements, import_*), products.sku / variants.sku მხოლოდ იქ, სადაც
// კოდი არ არის, და საძიებო ველები (facets, searchText, translationStatus). არსებული SKU, ფასი, კატეგორია, რაოდენობა, შეკვეთა, მომხმარებელი
// და თანამშრომელი ხელუხლებელია. უცნობი რაოდენობა უცნობად რჩება, თარგმანი არ გენერირდება. ხელახალი გაშვება უსაფრთხოა.
require('dotenv').config();
const mongoose = require('mongoose');
const Counter = require('../models/Counter');
const InventoryMovement = require('../models/InventoryMovement');
const Order = require('../models/Order');
const Product = require('../models/Product');
const SkuEntry = require('../models/SkuEntry');
const { MAX_STOCK } = require('../constants/inventory');
const { ORDER_STATUSES } = require('../constants/orderStatus');
const { translationStatus } = require('../constants/localization');
const { displayName } = require('../services/inventory');
const { deductOrder } = require('../services/orderInventory');
const { reindexProducts } = require('../services/productService');
const { claimSkus, generateSkus, generateVariantSkus, isValidSku, normalizeSku, skusOf } = require('../services/sku');
const { confirmWriteTarget } = require('./dbTarget');
const { inTransaction } = require('./transaction');

const AUTHORIZED_DB = 'tamishop_dev';
const COLLECTIONS = ['SkuEntry', 'Counter', 'InventoryMovement', 'ImportPlan', 'ImportBatch', 'ImportRecord'].map((m) => require(`../models/${m}`));
const openingKey = (product, variant) => `migration:opening:${product._id}:${variant?._id || ''}`;
const known = (item) => item.stockQuantity !== null && item.stockQuantity !== undefined;
const itemsOf = (p) => (p.variants?.length ? p.variants.map((v) => [v, v]) : [[p, null]]);

/** მხოლოდ კითხვა. blockers — მიზეზები, რომელთა გამოც apply უარს ამბობს; warnings — სანახავი, მაგრამ არა შემაფერხებელი */
const plan = async () => {
  const [products, orders, registry, counter, openings] = await Promise.all([
    Product.collection.find({}, { projection: { description: 0, images: 0, image: 0, facets: 0, searchText: 0, 'variants.images': 0 } }).sort({ _id: 1 }).toArray(),
    Order.collection.find({}, { projection: { orderNumber: 1, status: 1, stockReserved: 1, inventory: 1, items: 1, payment: 1, reservationExpiresAt: 1 } }).toArray(),
    SkuEntry.collection.find().toArray(),
    Counter.collection.findOne({ _id: 'sku' }),
    InventoryMovement.collection.find({ source: 'migration' }, { projection: { idempotencyKey: 1 } }).toArray(),
  ]);
  const blockers = [];
  const warnings = [];

  // ---- SKU
  const sku = { valid: 0, normalize: [], invalid: [], missingProducts: [], missingVariants: [], duplicates: [], proposed: [], unregistered: 0 };
  const holders = new Map();
  for (const p of products) {
    for (const [value, variant] of [[p.sku, null], ...(p.variants || []).map((v) => [v.sku, v])]) {
      const code = normalizeSku(value);
      const name = displayName(p, variant);
      if (!code) {
        (variant ? sku.missingVariants : sku.missingProducts).push({ product: p._id, variant: variant?._id || null, name });
        continue;
      }
      if (!isValidSku(code)) sku.invalid.push(`${value} — ${name}`);
      else sku.valid += 1;
      if (String(value) !== code) sku.normalize.push(`${value} → ${code}`);
      holders.set(code, [...(holders.get(code) || []), name]);
    }
  }
  const registered = new Map(registry.map((e) => [e._id, e]));
  for (const [code, names] of holders) if (names.length > 1) sku.duplicates.push(`${code}: ${names.join('; ')}`);
  for (const p of products) for (const { sku: code } of skusOf(p)) {
    const entry = registered.get(code);
    if (!entry) sku.unregistered += 1;
    else if (String(entry.product) !== String(p._id)) sku.duplicates.push(`${code}: რეესტრში სხვა პროდუქტს ეკუთვნის (${p.name})`);
  }
  if (sku.duplicates.length) blockers.push(`გამეორებული SKU: ${sku.duplicates.length}`);
  // წინასწარი ვარიანტი: საბოლოო კოდებს apply იმავე წესით ანიჭებს
  const taken = new Set([...holders.keys(), ...registered.keys()]);
  let seq = counter?.seq || 0;
  const next = () => {
    let code;
    do code = `${/^[A-Z0-9][A-Z0-9_-]{0,9}$/.test(normalizeSku(process.env.SKU_PREFIX)) ? normalizeSku(process.env.SKU_PREFIX) : 'ARG'}-${String((seq += 1)).padStart(6, '0')}`;
    while (taken.has(code));
    taken.add(code);
    return code;
  };
  const parentCode = new Map(products.map((p) => [String(p._id), normalizeSku(p.sku)]));
  for (const m of sku.missingProducts) {
    const code = next();
    parentCode.set(String(m.product), code);
    sku.proposed.push(`${code} — ${m.name}`);
  }
  for (const m of sku.missingVariants) {
    let n = 1;
    while (taken.has(`${parentCode.get(String(m.product))}-${String(n).padStart(2, '0')}`)) n += 1;
    const code = `${parentCode.get(String(m.product))}-${String(n).padStart(2, '0')}`;
    taken.add(code);
    sku.proposed.push(`${code} — ${m.name}`);
  }

  // ---- მარაგი
  const stock = { simpleKnown: 0, simpleUnknown: 0, variantsKnown: 0, variantsUnknown: 0, unknownAvailable: 0, unknownUnavailable: 0, totalKnown: 0, invalid: [], inconsistent: [], missingField: 0, openings: [] };
  const recorded = new Set(openings.map((o) => o.idempotencyKey));
  for (const p of products) {
    for (const [item, variant] of itemsOf(p)) {
      if (!known(item)) {
        stock[variant ? 'variantsUnknown' : 'simpleUnknown'] += 1;
        stock[item.inStock === false ? 'unknownUnavailable' : 'unknownAvailable'] += 1;
        if (variant && item.stockQuantity === undefined) stock.missingField += 1;
        continue;
      }
      stock[variant ? 'variantsKnown' : 'simpleKnown'] += 1;
      const reserved = item.reservedQuantity || 0;
      if (!Number.isInteger(item.stockQuantity) || item.stockQuantity < 0 || item.stockQuantity > MAX_STOCK || reserved < 0 || reserved > item.stockQuantity) stock.invalid.push(`${displayName(p, variant)}: ${item.stockQuantity} (რეზერვი ${reserved})`);
      else {
        stock.totalKnown += item.stockQuantity;
        if (!recorded.has(openingKey(p, variant))) stock.openings.push({ product: p, variant, quantity: item.stockQuantity, reserved });
      }
    }
    if (p.variants?.length) {
      const active = p.variants.filter((v) => v.isActive !== false && known(v));
      const sum = active.reduce((s, v) => s + v.stockQuantity, 0);
      if (active.length && p.stockQuantity !== sum) stock.inconsistent.push(`${p.name}: პროდუქტზე ${p.stockQuantity ?? '—'}, ვარიანტების ჯამი ${sum}`);
    } else if (known(p) && (p.inStock !== false) !== p.stockQuantity - (p.reservedQuantity || 0) > 0) stock.inconsistent.push(`${p.name}: რაოდენობა ${p.stockQuantity}, მაგრამ inStock = ${p.inStock}`);
  }
  if (stock.invalid.length) blockers.push(`არასწორი რაოდენობა: ${stock.invalid.length}`);
  if (stock.inconsistent.length) warnings.push(`წარმოებული მნიშვნელობა არ ემთხვევა: ${stock.inconsistent.length} (სწორდება პროდუქტის პირველივე შენახვისას)`);
  if (stock.missingField) warnings.push(`ვარიანტს stockQuantity საერთოდ არ აქვს: ${stock.missingField}`);

  // ---- შეკვეთები: არცერთი არ იცვლება
  const open = orders.filter((o) => ['pending', 'processing'].includes(o.status));
  const tracked = (o) => (o.items || []).some((i) => i.stockTracked);
  const order = {
    total: orders.length,
    byStatus: Object.fromEntries(ORDER_STATUSES.map((s) => [s, orders.filter((o) => o.status === s).length])),
    openLegacy: open.filter((o) => !o.inventory?.state).length,
    openLegacyTracked: open.filter((o) => !o.inventory?.state && o.stockReserved && tracked(o)).length,
    unpaidCard: open.filter((o) => o.payment?.method === 'card' && o.payment.status !== 'paid').length,
    restorable: orders.filter((o) => ['shipped', 'completed'].includes(o.status) && o.stockReserved && tracked(o)).length,
    reserved: orders.filter((o) => o.stockReserved && o.inventory?.state === 'reserved').length,
    ambiguous: orders.filter((o) => !ORDER_STATUSES.includes(o.status) || (o.status === 'cancelled' && o.stockReserved && tracked(o))).map((o) => o.orderNumber || String(o._id)),
  };
  if (order.ambiguous.length) blockers.push(`შეკვეთის მდგომარეობა გაურკვეველია: ${order.ambiguous.length}`);

  const translations = { full: 0, partial: 0, missing: 0, stale: 0 };
  for (const p of await Product.collection.find({}, { projection: { image: 0, images: 0, searchText: 0 } }).toArray()) {
    const status = translationStatus('product', p);
    translations[status] += 1;
    if (p.translationStatus !== status) translations.stale += 1;
  }
  const existing = new Set((await mongoose.connection.db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name));
  const collections = COLLECTIONS.map((m) => m.collection.name).filter((n) => !existing.has(n));
  return { products: products.length, variants: products.reduce((n, p) => n + (p.variants?.length || 0), 0), sku, stock, order, translations, collections, blockers, warnings };
};

const print = (r, log = console.log) => {
  const list = (title, rows, max = 100) => {
    log(`  ${title}: ${rows.length}`);
    rows.slice(0, max).forEach((x) => log(`      ${x}`));
    if (rows.length > max) log(`      … კიდევ ${rows.length - max}`);
  };
  log(`პროდუქტები: ${r.products}; ვარიანტები: ${r.variants}`);
  log('SKU');
  log(`  სწორი არსებული (უცვლელი რჩება): ${r.sku.valid}; რეესტრში დასამატებელი: ${r.sku.unregistered}`);
  log(`  პროდუქტი SKU-ს გარეშე: ${r.sku.missingProducts.length}; ვარიანტი SKU-ს გარეშე: ${r.sku.missingVariants.length}`);
  list('გამეორებული', r.sku.duplicates);
  list('არასწორი ფორმატი (რჩება, სანამ თანამშრომელი არ შეცვლის)', r.sku.invalid);
  list('ნორმალიზებულისგან განსხვავებული ჩანაწერი (მნიშვნელობა რჩება)', r.sku.normalize);
  list('შემოთავაზებული ახალი კოდები', r.sku.proposed, 200);
  log('მარაგი');
  log(`  მარტივი: რაოდენობით ${r.stock.simpleKnown}, უცნობი ${r.stock.simpleUnknown}; ვარიანტები: რაოდენობით ${r.stock.variantsKnown}, უცნობი ${r.stock.variantsUnknown}`);
  log(`  უცნობი რჩება აღრიცხვის გარეშე: „მარაგშია" ${r.stock.unknownAvailable}, „ამოწურულია" ${r.stock.unknownUnavailable}`);
  log(`  ცნობილი რაოდენობების ჯამი: ${r.stock.totalKnown}; საწყისი ჩანაწერი დაემატება: ${r.stock.openings.length}`);
  list('არასწორი რაოდენობა', r.stock.invalid);
  list('შეუსაბამობა', r.stock.inconsistent);
  log('შეკვეთები (არცერთი არ იცვლება)');
  log(`  სულ ${r.order.total}: ${Object.entries(r.order.byStatus).map(([k, n]) => `${k} ${n}`).join(', ')}`);
  log(`  მიმდინარე, ძველი წესით (მარაგი უკვე ჩამოწერილია): ${r.order.openLegacy}, აქედან რაოდენობით: ${r.order.openLegacyTracked}; გადაუხდელი ბარათი: ${r.order.unpaidCard}`);
  log(`  გაგზავნილი/დასრულებული, რომლის დაბრუნებაც მარაგს შეცვლის: ${r.order.restorable}; ახალი წესით დაჯავშნილი: ${r.order.reserved}`);
  list('გაურკვეველი', r.order.ambiguous);
  log(`თარგმანი: სრული ${r.translations.full}, ნაწილობრივი ${r.translations.partial}, არ არის ${r.translations.missing}; სტატუსი განახლდება: ${r.translations.stale}`);
  log(`ახალი კოლექციები: ${r.collections.join(', ') || 'არ არის'}`);
  r.warnings.forEach((w) => log(`  ⚠ ${w}`));
  log(r.blockers.length ? `შეუძლებელია:\n${r.blockers.map((x) => `  ✗ ${x}`).join('\n')}` : 'კონფლიქტი არ არის');
};

/** თითო პროდუქტი ცალკე ტრანზაქციაა: შეწყვეტის შემდეგ ხელახალი გაშვება დანარჩენს ასრულებს */
const apply = async ({ log = console.log } = {}) => {
  const before = await plan();
  if (before.blockers.length) {
    print(before, log);
    throw new Error('მიგრაცია არ შესრულდა — ბაზა უცვლელია');
  }
  for (const Model of COLLECTIONS) {
    await Model.createCollection();
    await Model.createIndexes();
  }
  const done = { registered: 0, generated: 0, openings: 0, reindexed: 0 };
  const ids = (await Product.collection.find({}, { projection: { _id: 1 } }).sort({ _id: 1 }).toArray()).map((p) => p._id);
  // ჯერ არსებული კოდები, რომ ახალმა ვერცერთი დაიკავოს
  for (const _id of ids) await inTransaction(async (session) => claimSkus(await Product.findById(_id).session(session).lean(), session));
  for (const _id of ids) {
    const result = await inTransaction(async (session) => {
      const p = await Product.collection.findOne({ _id }, { session });
      if (!p) return { generated: 0, openings: 0 };
      const set = {};
      let parent = normalizeSku(p.sku);
      if (!parent) [parent] = [(set.sku = (await generateSkus(1))[0])];
      const missing = (p.variants || []).map((v, i) => [v, i]).filter(([v]) => !normalizeSku(v.sku));
      const codes = missing.length ? await generateVariantSkus(parent, missing.length) : [];
      missing.forEach(([, i], n) => (set[`variants.${i}.sku`] = codes[n]));
      if (Object.keys(set).length) {
        // updatedAt არ იცვლება: ეს რედაქტირება არ არის
        await Product.collection.updateOne({ _id }, { $set: set }, { session });
        await claimSkus(await Product.collection.findOne({ _id }, { session }), session);
      }
      const now = await Product.collection.findOne({ _id }, { session });
      const rows = [];
      for (const [item, variant] of itemsOf(now)) {
        const idempotencyKey = openingKey(now, variant);
        if (!known(item) || (await InventoryMovement.exists({ idempotencyKey }).session(session))) continue;
        // პროდუქტი უკვე ახალი წესით აღირიცხება — საწყისი ჩანაწერი ისტორიას გააორმაგებდა
        if (await InventoryMovement.exists({ product: _id, variant: variant?._id || null }).session(session)) continue;
        rows.push({ product: _id, variant: variant?._id || null, sku: item.sku || '', name: displayName(now, variant), type: 'opening', change: item.stockQuantity, previousQuantity: null, newQuantity: item.stockQuantity, previousReserved: item.reservedQuantity || 0, newReserved: item.reservedQuantity || 0, reason: 'მიგრაცია: არსებული რაოდენობა', source: 'migration', idempotencyKey });
      }
      if (rows.length) await InventoryMovement.create(rows, { session, ordered: true });
      return { generated: Object.keys(set).length, openings: rows.length };
    });
    done.generated += result.generated;
    done.openings += result.openings;
  }
  done.reindexed = await reindexProducts();
  done.registered = await SkuEntry.countDocuments();
  log(`რეესტრში SKU: ${done.registered}; ახალი SKU: ${done.generated}; საწყისი მარაგის ჩანაწერი: ${done.openings}; საძიებო ველები: ${done.reindexed}`);
  return done;
};

const verify = async ({ log = console.log } = {}) => {
  const r = await plan();
  const indexes = await InventoryMovement.collection.indexes().catch(() => []);
  const untracked = [];
  for (const o of r.stock.openings) if (!(await InventoryMovement.exists({ product: o.product._id, variant: o.variant?._id || null }))) untracked.push(displayName(o.product, o.variant));
  const problems = [
    ...r.blockers,
    ...(r.collections.length ? [`კოლექცია არ არსებობს: ${r.collections.join(', ')}`] : []),
    ...(r.sku.missingProducts.length + r.sku.missingVariants.length ? [`SKU-ს გარეშე: ${r.sku.missingProducts.length + r.sku.missingVariants.length}`] : []),
    ...(r.sku.unregistered ? [`რეესტრში არ არის: ${r.sku.unregistered}`] : []),
    ...(untracked.length ? [`საწყისი ჩანაწერის გარეშე: ${untracked.length}`] : []),
    ...(r.translations.stale ? [`თარგმანის სტატუსი მოძველებულია: ${r.translations.stale}`] : []),
    ...(indexes.some((i) => i.unique && i.key.idempotencyKey) ? [] : ['უნიკალური ინდექსი არ არის: inventory_movements.idempotencyKey']),
  ];
  log(problems.length ? problems.map((p) => `  ✗ ${p}`).join('\n') : `  ✓ პროდუქტები: ${r.products}; ვარიანტები: ${r.variants}; SKU ყველას აქვს და უნიკალურია; ცნობილი რაოდენობების ჯამი: ${r.stock.totalKnown}`);
  return problems;
};

/**
 * ძველი კოდი რეზერვს ვერ ხედავს და თვლის, რომ შეკვეთის მარაგი უკვე ჩამოწერილია. მასზე დაბრუნებამდე აქტიური რეზერვები ჩამოწერად
 * იქცევა — შემდგომი შეკვეთები და მოძრაობები არ იკარგება. ეშვება, როცა საიტი გაჩერებულია.
 */
const settleReservations = async ({ log = console.log } = {}) => {
  const orders = await Order.find({ stockReserved: true, 'inventory.state': 'reserved' }).select('_id').lean();
  for (const { _id } of orders) await deductOrder(_id, { source: 'migration', reason: 'ძველ ვერსიაზე დაბრუნება' });
  log(`ჩამოწერილად მოინიშნა შეკვეთა: ${orders.length}`);
  return orders.length;
};

if (require.main === module) {
  const has = (flag) => process.argv.includes(flag);
  mongoose
    .connect(process.env.MONGO_URI, { autoIndex: false, autoCreate: false })
    .then(async () => {
      const { connection } = mongoose;
      console.log(`ბაზა: ${connection.db.databaseName} (${connection.host})`);
      if (has('--verify')) return process.exitCode = (await verify()).length ? 1 : 0;
      if (has('--settle-reservations')) {
        confirmWriteTarget(connection, process.argv, { authorizedDb: AUTHORIZED_DB });
        return settleReservations();
      }
      if (!has('--apply')) {
        console.log('[DRY RUN] არაფერი იწერება');
        const report = await plan();
        print(report);
        return process.exitCode = report.blockers.length ? 1 : 0;
      }
      confirmWriteTarget(connection, process.argv, { authorizedDb: AUTHORIZED_DB });
      await apply();
      return process.exitCode = (await verify()).length ? 1 : 0;
    })
    .catch((err) => {
      console.error(err.message);
      process.exitCode = 1;
    })
    .finally(() => mongoose.disconnect());
}

module.exports = { plan, print, apply, verify, settleReservations };
