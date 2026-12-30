// საწყისი მახასიათებლები, ფილტრები და ბარათის პარამეტრები (utils/attributeSeedData.js): docs/category-attributes-search.md
//
//   npm run seed:attributes                                    — სრული ანგარიში (არაფერი იწერება)
//   npm run seed:attributes -- --apply --confirm-db=<ბაზა>     — კატეგორიების კონფიგურაცია და სინონიმები
//   npm run seed:attributes -- --verify                        — შედეგის შემოწმება (არაფერი იწერება)
//
// დამატებითი პარამეტრები (სამივე ბრძანებას ერთნაირი სჭირდება):
//   --with-values                 პროდუქტების შემოწმებული მნიშვნელობებიც შეივსება
//   --allow-ending-rollback       თანხმობა, რომ ამ პროდუქტების ბოლო იმპორტი პანელიდან ვეღარ გაუქმდება
//
// კატეგორიების კონფიგურაცია პროდუქტის მონაცემებს არ ეხება, ამიტომ იმპორტის გაუქმება შესაძლებელი რჩება. პროდუქტის მნიშვნელობა კი რედაქტირებაა:
// თუ მის იმპორტს გაუქმების ვადა ჯერ არ გასვლია, ბრძანება ცალკე თანხმობის გარეშე არაფერს წერს.
//
// არსებული მახასიათებელი, მნიშვნელობა და სინონიმი არასდროს იცვლება: მხოლოდ ის ემატება, რაც აკლია. სრულდება ერთ ტრანზაქციად.
require('dotenv').config();
const os = require('os');
const mongoose = require('mongoose');
const Category = require('../models/Category');
const ImportRecord = require('../models/ImportRecord');
const Product = require('../models/Product');
const StaffAudit = require('../models/StaffAudit');
const { canonicalValue, definitionOf, sameKey } = require('../services/attributes');
const { assertUniqueKeys } = require('../services/categoryAttributes');
const { buildCategoryTree, loadCategoryTree, lockCategories } = require('../services/categoryTree');
const { reindexProducts } = require('../services/productService');
const { confirmWriteTarget } = require('./dbTarget');
const { inTransaction } = require('./transaction');
const DATA = require('./attributeSeedData');

const AUTHORIZED_DB = 'tamishop_dev';
const FLAGS = ['--dry-run', '--apply', '--verify', '--with-values', '--allow-ending-rollback'];

const parseOptions = (args) => {
  const unknown = args.filter((a) => !FLAGS.includes(a) && !a.startsWith('--confirm-db='));
  if (unknown.length) throw new Error(`უცნობი პარამეტრი: ${unknown.join(', ')}`);
  return { withValues: args.includes('--with-values'), allowEndingRollback: args.includes('--allow-ending-rollback') };
};
const stored = ({ id, values, ...a }, index) => ({
  isActive: true, required: false, filterable: true, searchable: true, showInDetails: false, showOnCard: false, ...a,
  ...(values ? { values: values.map(([value, valueEn = value]) => ({ value, valueEn })) } : {}), order: index, filterOrder: index, cardOrder: index,
});
const byAnySlug = (tree, slugs) => slugs.map((slug) => tree.all.find((c) => c.slug === slug)).find(Boolean);

/** მხოლოდ კითხვა */
const plan = async ({ withValues = false, allowEndingRollback = false, session = null, data = DATA } = {}) => {
  const tree = await loadCategoryTree(session);
  const report = { categories: [], existing: [], different: [], missing: [], aliases: [], values: [], keptValues: 0, missingProducts: [], endsRollback: [], blockers: [] };
  const changed = new Map();
  for (const { slugs, attributes } of data.CATEGORIES) {
    const category = byAnySlug(tree, slugs);
    if (!category) {
      report.missing.push(slugs[0]);
      continue;
    }
    const known = new Map(tree.attributes(category._id).map((a) => [a.key, a]));
    const add = [];
    attributes.map(stored).forEach((a) => {
      const now = known.get(a.key);
      if (!now) add.push(a);
      else {
        report.existing.push(`${category.name}: ${a.label}`);
        const wanted = definitionOf(a, 0);
        const fields = ['type', 'filterable', 'showOnCard', 'unit'].filter((f) => now[f] !== wanted[f]);
        if (fields.length) report.different.push(`${category.name}: ${a.label} (${fields.join(', ')}) - რჩება არსებული`);
      }
    });
    if (add.length) report.categories.push({ category, add });
    changed.set(String(category._id), { ...category, filterConfiguration: [...(category.filterConfiguration || []), ...add] });
  }
  for (const { slugs, aliases } of data.ALIASES) {
    const category = byAnySlug(tree, slugs);
    if (!category) {
      report.missing.push(slugs[0]);
      continue;
    }
    const known = new Set((category.searchAliases || []).flatMap((a) => [a.text, a.textEn]).map(sameKey));
    const add = aliases.filter((a) => !known.has(sameKey(a.text)) || !known.has(sameKey(a.textEn)));
    if (add.length) report.aliases.push({ category, add });
  }
  const after = buildCategoryTree(tree.all.map((c) => changed.get(String(c._id)) || c));
  for (const { category } of report.categories) {
    try {
      assertUniqueKeys(tree, after, category._id);
    } catch (err) {
      report.blockers.push(`${category.name}: ${err.message}`);
    }
  }

  if (withValues) {
    const keys = new Map(data.CATEGORIES.map(({ slugs, attributes }) => [String(byAnySlug(tree, slugs)?._id), new Map(attributes.map((a) => [a.id, a.key]))]));
    for (const [sku, values] of Object.entries(data.VALUES)) {
      const product = await Product.findOne({ sku }).select('name sku category attributes').session(session).lean();
      if (!product) {
        report.missingProducts.push(sku);
        continue;
      }
      const ids = after.path(product.category).map((c) => keys.get(String(c._id))).find(Boolean);
      const definitions = new Map(after.attributes(product.category).map((a) => [a.key, a]));
      const add = [];
      for (const [id, list] of Object.entries(values)) {
        const def = definitions.get(ids?.get(id));
        if (!def?.isActive) {
          report.blockers.push(`${sku}: მახასიათებელი „${id}" ამ კატეგორიაში არ მოქმედებს`);
          continue;
        }
        if ((product.attributes || []).some((a) => a.key === def.key)) {
          report.keptValues += 1;
          continue;
        }
        for (const value of list) {
          const canonical = canonicalValue(def, { value });
          if (canonical.issue) report.blockers.push(`${sku}: „${value}" დაუშვებელია (${def.label})`);
          else add.push({ key: def.key, ...canonical });
        }
      }
      if (add.length) report.values.push({ product, add });
    }
    const ending = await ImportRecord.find({ product: { $in: report.values.map((v) => v.product._id) }, rolledBack: false, expiresAt: { $gt: new Date() } }).select('name sku').session(session).lean();
    report.endsRollback = [...new Set(ending.map((r) => `${r.sku} - ${r.name}`))];
    if (report.endsRollback.length && !allowEndingRollback) report.blockers.push(`${report.endsRollback.length} პროდუქტის იმპორტს გაუქმების ვადა ჯერ არ გასვლია: --allow-ending-rollback`);
  }
  return report;
};

const print = (r, log = console.log) => {
  const list = (title, rows) => {
    log(`${title}: ${rows.length}`);
    rows.forEach((x) => log(`    ${x}`));
  };
  log('=== კატეგორიები ===');
  r.categories.forEach(({ category, add }) => list(`${category.name} [${category.slug}] - ახალი მახასიათებელი`, add.map((a) => `${a.label} / ${a.labelEn} (${a.key}, ${a.type})${a.showOnCard ? ', ბარათზე' : ''}`)));
  list('უკვე არსებობს (უცვლელი)', r.existing);
  if (r.different.length) list('განსხვავდება შემოთავაზებისგან', r.different);
  list('სინონიმები', r.aliases.map(({ category, add }) => `${category.name}: ${add.map((a) => `${a.text} / ${a.textEn}`).join(', ')}`));
  if (r.missing.length) list('კატეგორია ვერ მოიძებნა - გამოტოვებულია', r.missing);
  log('=== პროდუქტები ===');
  list('მნიშვნელობები', r.values.map(({ product, add }) => `${product.sku} - ${product.name}: ${add.map((a) => `${a.key} = ${a.value}`).join('; ')}`));
  if (r.keptValues) log(`უკვე შევსებულია (უცვლელი): ${r.keptValues}`);
  if (r.missingProducts.length) list('პროდუქტი ვერ მოიძებნა - გამოტოვებულია', r.missingProducts);
  if (r.endsRollback.length) list('იმპორტი ვეღარ გაუქმდება', r.endsRollback);
  log(r.blockers.length ? `შეუძლებელია:\n${r.blockers.map((x) => `  ✗ ${x}`).join('\n')}` : 'შემაფერხებელი არ არის');
};

const apply = async ({ log = console.log, ...options } = {}) => {
  const done = await inTransaction(async (session) => {
    await lockCategories(session);
    const r = await plan({ ...options, session });
    if (r.blockers.length) {
      print(r, log);
      throw new Error('არაფერი დამატებულა - ბაზა უცვლელია');
    }
    const updates = new Map();
    const update = (category) => updates.get(String(category._id)) || updates.set(String(category._id), {}).get(String(category._id));
    r.categories.forEach(({ category, add }) => (update(category).filterConfiguration = { $each: add }));
    r.aliases.forEach(({ category, add }) => (update(category).searchAliases = { $each: add }));
    for (const [_id, push] of updates) await Category.updateOne({ _id }, { $push: push }, { session, runValidators: true });
    for (const { product, add } of r.values) await Product.updateOne({ _id: product._id }, { $push: { attributes: { $each: add } } }, { session });
    if (updates.size || r.values.length) {
      await StaffAudit.create([{
        system: true, staffName: 'სერვერის ბრძანება', action: 'category-attribute-seed', details: `კატეგორია ${updates.size}, პროდუქტი ${r.values.length} (${os.userInfo().username})`,
        next: [...r.categories.map(({ category, add }) => `${category.name}: ${add.map((a) => a.key).join(', ')}`), ...r.aliases.map(({ category, add }) => `${category.name}: ${add.map((a) => a.text).join(', ')}`), ...r.values.map(({ product, add }) => `${product.sku}: ${add.map((a) => `${a.key} | ${a.value}`).join('; ')}`)],
      }], { session });
    }
    return { categories: [...updates.keys()], values: r.values.length };
  });
  if (done.categories.length || done.values) await reindexProducts();
  log(done.categories.length || done.values ? `შეიცვალა კატეგორია: ${done.categories.length}; პროდუქტი: ${done.values}` : 'ყველაფერი უკვე ადგილზეა - ბაზა უცვლელია');
  return done;
};
const verify = async ({ log = console.log, ...options } = {}) => {
  const r = await plan(options);
  const problems = [
    ...r.blockers,
    ...(r.categories.length ? [`მახასიათებლები აკლია კატეგორიას: ${r.categories.map((c) => c.category.name).join(', ')}`] : []),
    ...(r.aliases.length ? [`სინონიმები აკლია კატეგორიას: ${r.aliases.map((c) => c.category.name).join(', ')}`] : []),
    ...(r.values.length ? [`მნიშვნელობები აკლია პროდუქტს: ${r.values.length}`] : []),
  ];
  log(problems.length ? problems.map((p) => `  ✗ ${p}`).join('\n') : `  ✓ მახასიათებლები ადგილზეა: ${r.existing.length}`);
  return problems;
};

if (require.main === module) {
  const args = process.argv.slice(2);
  Promise.resolve()
    .then(() => parseOptions(args))
    .then(async (options) => {
      await mongoose.connect(process.env.MONGO_URI, { autoIndex: false, autoCreate: false });
      const { connection } = mongoose;
      console.log(`ბაზა: ${connection.db.databaseName} (${connection.host})`);
      if (args.includes('--verify')) return process.exitCode = (await verify(options)).length ? 1 : 0;
      if (!args.includes('--apply') || args.includes('--dry-run')) {
        console.log('[DRY RUN] არაფერი იწერება');
        const report = await plan(options);
        print(report);
        return process.exitCode = report.blockers.length ? 1 : 0;
      }
      confirmWriteTarget(connection, args, { authorizedDb: AUTHORIZED_DB });
      await apply(options);
      return process.exitCode = (await verify(options)).length ? 1 : 0;
    })
    .catch((err) => {
      console.error(err.message);
      process.exitCode = 1;
    })
    .finally(() => mongoose.disconnect());
}

module.exports = { parseOptions, plan, print, apply, verify };
