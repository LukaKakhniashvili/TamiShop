// ძველი (main/develop) ვერსიის მონაცემების შეთავსება Arigato-სთან იმავე ბაზაში.
//
//   npm run migrate:legacy                                         — რა შეიცვლება (არაფერი იწერება)
//   npm run migrate:legacy -- --apply --confirm-db=<ბაზა>          — შესრულება
//   npm run migrate:legacy -- --rollback --confirm-db=<ბაზა>       — უკან დაბრუნება
//
//  variants  პროდუქტის ვარიანტები: options + stockQuantity (ძველი values/stock რჩება)
//  brands    ბრენდი მახასიათებლის ტექსტიდან → Brand
//  history   შეკვეთის ისტორია: to/by → status/admin
//  stock     ძველად დაჯავშნილი მარაგი, რომ გაუქმებისას დაბრუნდეს
//  reviews   comment → text, published/hidden → approved/rejected
//  wishlists users.wishlist → wishlists
//  search    ფილტრების და ძიების წარმოებული ველები
//
// არაფერი იშლება: ახალი ველები ძველს ემატება (იცვლება მხოლოდ review.status და წარმოებული ფასი/მარაგი).
// საწყისი მნიშვნელობები ინახება legacy_compat_backups-ში. ხელახალი გაშვება უსაფრთხოა.
require('dotenv').config();
const mongoose = require('mongoose');
const Brand = require('../models/Brand');
const { deriveProductFields, variantLabel } = require('../services/productService');
const { loadCategoryTree } = require('../services/categoryTree');
const { uniqueSlug } = require('./helpers');
const { confirmWriteTarget } = require('./dbTarget');

const SHARED_DB = 'tamishop_dev';
const BACKUPS = 'legacy_compat_backups';
const col = (name) => mongoose.connection.collection(name);
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const backupId = (collection, id) => `${collection}:${id}`;
const rebrand = (s) => s.replace(/Tam`i( Shop)?/g, 'Arigato').trim();

const convertVariants = (product) => {
  const labels = new Map((product.options || []).flatMap((o) => (o.values || []).map((v) => [String(v._id), { key: o.name, value: v.label }])));
  return product.variants.map((v) => {
    const options = v.options?.length ? v.options : (v.values || []).map((id) => labels.get(String(id))).filter(Boolean);
    return { ...v, options, stockQuantity: v.stockQuantity ?? v.stock ?? 0, images: v.images || [] };
  });
};

/** ცვლილებების გეგმა. ბაზაში არაფერს წერს. changes: { collection, id, label, set, original, steps } */
const plan = async () => {
  const [products, categoryTree, brandDocs, orders, reviews, users, staff, wishlists, backups] = await Promise.all([
    col('products').find().toArray(),
    loadCategoryTree(),
    Brand.find().lean(),
    col('orders').find().toArray(),
    col('reviews').find({ status: { $in: ['published', 'hidden'] } }).toArray(),
    col('users').find({}, { projection: { firstName: 1, lastName: 1, role: 1, wishlist: 1 } }).toArray(),
    col('staff_users').find({}, { projection: { firstName: 1, lastName: 1 } }).toArray(),
    col('wishlists').find().toArray(),
    col(BACKUPS).find({ collection: 'wishlists' }, { projection: { _id: 1 } }).toArray(),
  ]);
  const changes = [];
  const problems = [];
  const push = (collection, doc, label, set, steps) => {
    const changed = Object.fromEntries(Object.entries(set).filter(([k, v]) => !same(doc[k], v)));
    if (Object.keys(changed).length) changes.push({ collection, id: doc._id, label, set: changed, steps, updatedAt: doc.updatedAt, original: Object.fromEntries(Object.keys(changed).map((k) => [k, k in doc ? doc[k] : undefined])) });
  };

  // ---- პროდუქტები
  const brands = new Map(brandDocs.map((b) => [b.name, b]));
  const newBrands = new Map();
  for (const p of products) {
    const steps = [];
    const next = { ...p };
    if (p.variants?.some((v) => !v.options?.length || v.stockQuantity === undefined)) {
      next.variants = convertVariants(p);
      const keys = next.variants.map((v) => v.options.map((o) => `${o.key}=${o.value}`).sort().join('|'));
      if (keys.some((k) => !k) || new Set(keys).size !== keys.length || next.variants.some((v) => v.options.length < (v.values || []).length)) {
        problems.push(`პროდუქტი ${p._id} „${p.name}": ვარიანტის მნიშვნელობა ვერ დადგინდა — გამოტოვებულია`);
        continue;
      }
      steps.push('variants');
    }
    const brandName = !p.brand && rebrand(String(p.specifications?.find((s) => s.key === 'ბრენდი')?.value || ''));
    if (brandName) {
      if (!brands.has(brandName) && !newBrands.has(brandName)) newBrands.set(brandName, new mongoose.Types.ObjectId());
      next.brand = brands.get(brandName)?._id || newBrands.get(brandName);
      steps.push('brands');
    }
    const brand = brandDocs.find((b) => String(b._id) === String(next.brand))?.name || brandName || '';
    deriveProductFields(next, { tree: categoryTree, brandName: brand });
    // ფასი და მარაგი იცვლება მხოლოდ გარდაქმნილ ვარიანტებიან პროდუქტზე
    const fields = ['brand', 'facets', 'searchText', 'search', ...(steps.includes('variants') ? ['variants', 'price', 'oldPrice', 'onSale', 'stockQuantity', 'inStock'] : [])];
    const set = Object.fromEntries(fields.filter((f) => next[f] !== undefined).map((f) => [f, next[f]]));
    if (!same(p.facets, set.facets) || p.searchText !== set.searchText) steps.push('search');
    push('products', p, p.name, set, steps);
  }

  // ---- შეკვეთები
  const people = new Map([...users, ...staff].map((u) => [String(u._id), `${u.firstName || ''} ${u.lastName || ''}`.trim()]));
  const variantsById = new Map(products.flatMap((p) => (p.variants?.length ? convertVariants(p) : []).map((v) => [String(v._id), v])));
  for (const o of orders) {
    const steps = [];
    const set = {};
    if (o.statusHistory?.some((h) => h.to && !h.status)) {
      steps.push('history');
      set.statusHistory = o.statusHistory.map((h) => (h.to && !h.status ? { ...h, status: h.to, ...(h.by ? { actor: 'admin', admin: h.by, adminName: people.get(String(h.by)) || '' } : {}) } : h));
    }
    if (o.items?.some((i) => i.variant?.id && !i.variantId)) {
      steps.push('stock');
      const reserved = o.inventory?.reserved === true && o.status !== 'cancelled';
      set.items = o.items.map((i) => {
        if (!i.variant?.id || i.variantId) return i;
        if (reserved && !variantsById.has(String(i.variant.id))) problems.push(`შეკვეთა ${o.orderNumber}: ვარიანტი აღარ არსებობს — მარაგი ვერ დაბრუნდება`);
        return { ...i, variantId: i.variant.id, sku: i.sku || i.variant.sku || '', variantLabel: i.variantLabel || variantLabel({ options: i.variant.options }), stockTracked: reserved };
      });
      if (reserved && o.stockReserved === undefined) set.stockReserved = true;
    }
    push('orders', o, o.orderNumber || `#${String(o._id).slice(-6)}`, set, steps);
  }

  // ---- შეფასებები. მომხმარებლის სახელი მხოლოდ სახელია — გვარი საჯაროდ არ ჩანს
  for (const r of reviews) {
    const user = users.find((u) => String(u._id) === String(r.user));
    push('reviews', r, `★${r.rating}`, {
      status: r.status === 'published' ? 'approved' : 'rejected',
      text: r.text || r.comment || '',
      displayName: r.displayName || user?.firstName || 'მომხმარებელი',
      isVerifiedPurchase: r.isVerifiedPurchase ?? r.verifiedPurchase === true,
    }, ['reviews']);
  }

  // ---- სურვილები: თითო მომხმარებელზე ერთხელ, რომ მოგვიანებით წაშლილი პროდუქტი არ დაბრუნდეს
  const done = new Set(backups.map((b) => b._id));
  const known = new Set(products.map((p) => String(p._id)));
  for (const u of users.filter((x) => x.wishlist?.length && ['customer', undefined].includes(x.role) && !done.has(backupId('wishlists', x._id)))) {
    const current = (wishlists.find((w) => String(w.user) === String(u._id))?.products || []).map(String);
    const added = [...new Set(u.wishlist.map((w) => String(w.product)))].filter((id) => known.has(id) && !current.includes(id));
    if (added.length) changes.push({ collection: 'wishlists', id: u._id, label: `${added.length} პროდუქტი`, added: added.map((id) => new mongoose.Types.ObjectId(id)), steps: ['wishlists'] });
  }
  return { changes, newBrands, problems };
};

const TITLES = { variants: 'ვარიანტები', brands: 'ბრენდის მიბმა', history: 'შეკვეთის ისტორია', stock: 'მარაგის დაბრუნება', reviews: 'შეფასებები', wishlists: 'სურვილები', search: 'ფილტრები და ძიება' };

const migrateLegacy = async ({ dryRun = true, log = console.log } = {}) => {
  const { changes, newBrands, problems } = await plan();
  const counts = Object.fromEntries(Object.keys(TITLES).map((s) => [s, changes.filter((c) => c.steps.includes(s)).length]));
  log(`${dryRun ? '[DRY RUN] ' : ''}${mongoose.connection.db.databaseName}`);
  Object.entries(TITLES).forEach(([step, title]) => {
    const items = changes.filter((c) => c.steps.includes(step));
    log(`  ${title}: ${items.length}`);
    if (step === 'variants') items.forEach((c) => log(`      ${c.id} ${c.label}: ${c.set.variants.length} ვარიანტი, მარაგი ${c.set.stockQuantity ?? c.original.stockQuantity}${'price' in c.set ? `, ფასი ${c.original.price} → ${c.set.price}` : ', ფასი უცვლელია'}`));
    else if (step === 'brands') log(`      ახალი ბრენდი: ${newBrands.size}${newBrands.size ? ` (${[...newBrands.keys()].join(', ')})` : ''}`);
    else if (step !== 'search') items.forEach((c) => log(`      ${c.id} ${c.label}`));
  });
  problems.forEach((p) => log(`  ⚠ ${p}`));

  const report = { counts, newBrands: newBrands.size, problems, written: 0, skipped: [] };
  if (dryRun) return report;

  for (const [name, _id] of newBrands) {
    await Brand.create({ _id, name, slug: await uniqueSlug(Brand, name) });
    await col(BACKUPS).insertOne({ _id: backupId('brands', _id), collection: 'brands', docId: _id, created: true, at: new Date() });
  }
  for (const c of changes) {
    const _id = backupId(c.collection, c.id);
    if (c.collection === 'wishlists') {
      await col('wishlists').updateOne({ user: c.id }, { $addToSet: { products: { $each: c.added } }, $setOnInsert: { createdAt: new Date() }, $set: { updatedAt: new Date() } }, { upsert: true });
      await col(BACKUPS).updateOne({ _id }, { $setOnInsert: { collection: c.collection, docId: c.id, added: c.added, at: new Date() } }, { upsert: true });
      report.written += 1;
      continue;
    }
    // საწყისი მნიშვნელობა ინახება ცვლილებამდე; ველი, რომელიც არ არსებობდა, absent-შია
    const absent = Object.keys(c.original).filter((k) => c.original[k] === undefined);
    const original = Object.fromEntries(Object.entries(c.original).filter(([, v]) => v !== undefined));
    await col(BACKUPS).updateOne({ _id }, { $setOnInsert: { collection: c.collection, docId: c.id, original, absent, at: new Date() } }, { upsert: true });
    // ჩანაწერი ამასობაში შეიცვალა (მაგ. ახალი შეკვეთა მარაგს ცვლის) — არ გადაიწერება, შემდეგი გაშვება დაამუშავებს
    const { matchedCount } = await col(c.collection).updateOne({ _id: c.id, ...(c.updatedAt ? { updatedAt: c.updatedAt } : {}), ...Object.fromEntries(Object.entries(original).filter(([k]) => ['status', 'stockQuantity', 'variants'].includes(k))) }, { $set: c.set });
    if (matchedCount) report.written += 1;
    else {
      report.skipped.push(_id);
      await col(BACKUPS).deleteOne({ _id });
    }
  }
  log(`ჩაწერილია: ${report.written} ჩანაწერი, ${newBrands.size} ახალი ბრენდი${report.skipped.length ? `; გამოტოვებული (შეიცვალა პარალელურად): ${report.skipped.join(', ')}` : ''}`);
  return report;
};

const rollback = async ({ log = console.log } = {}) => {
  let restored = 0;
  const kept = [];
  const backups = await col(BACKUPS).find().toArray();
  for (const b of backups.filter((x) => x.collection !== 'brands')) {
    if (b.collection === 'wishlists') {
      await col('wishlists').updateOne({ user: b.docId }, { $pull: { products: { $in: b.added } } });
      await col('wishlists').deleteOne({ user: b.docId, products: { $size: 0 } });
    } else {
      await col(b.collection).updateOne({ _id: b.docId }, { ...(Object.keys(b.original).length ? { $set: b.original } : {}), ...(b.absent.length ? { $unset: Object.fromEntries(b.absent.map((k) => [k, 1])) } : {}) });
    }
    await col(BACKUPS).deleteOne({ _id: b._id });
    restored += 1;
  }
  for (const b of backups.filter((x) => x.collection === 'brands')) {
    if (await col('products').countDocuments({ brand: b.docId })) kept.push(String(b.docId));
    else {
      await col('brands').deleteOne({ _id: b.docId });
      await col(BACKUPS).deleteOne({ _id: b._id });
    }
  }
  log(`უკან დაბრუნდა: ${restored}${kept.length ? `; ბრენდი დარჩა, რადგან გამოიყენება: ${kept.length}` : ''}`);
  return { restored, kept };
};

if (require.main === module) {
  const run = async () => {
    const args = process.argv.slice(2);
    const unknown = args.filter((a) => !['--apply', '--rollback'].includes(a) && !a.startsWith('--confirm-db='));
    if (unknown.length || (args.includes('--apply') && args.includes('--rollback'))) throw new Error(`არასწორი პარამეტრები: ${args.join(' ')}`);
    mongoose.set('autoIndex', false);
    mongoose.set('autoCreate', false);
    await mongoose.connect(process.env.MONGO_URI);
    if (!args.length || args.every((a) => a.startsWith('--confirm-db='))) {
      await migrateLegacy({ dryRun: true });
      return console.log(`\nარაფერი ჩაწერილა. შესასრულებლად: npm run migrate:legacy -- --apply --confirm-db=${mongoose.connection.db.databaseName}`);
    }
    confirmWriteTarget(mongoose.connection, args, { authorizedDb: SHARED_DB });
    return args.includes('--rollback') ? rollback() : migrateLegacy({ dryRun: false });
  };
  run()
    .catch((err) => {
      console.error(String(err.message).replace(/\/\/[^@/\s]*@/g, '//***@'));
      process.exitCode = 1;
    })
    .finally(() => mongoose.disconnect());
}

module.exports = { migrateLegacy, rollback };
