// საძიებო ინდექსისა და ფილტრების გადათვლა: docs/category-attributes-search.md
//
//   npm run reindex:search                                    — რამდენი პროდუქტი გადაითვლება (არაფერი იწერება)
//   npm run reindex:search -- --apply --confirm-db=<ბაზა>     — შესრულება
//   npm run reindex:search -- --verify                        — შედეგის შემოწმება (არაფერი იწერება)
//
// იცვლება მხოლოდ products.facets, searchText, search და translationStatus, და მხოლოდ იქ, სადაც განსხვავდება. პროდუქტის მონაცემები, updatedAt,
// ფასი, მარაგი და იმპორტის გაუქმების შესაძლებლობა უცვლელია. ხელახალი გაშვება და შეწყვეტილის გაგრძელება უსაფრთხოა.
require('dotenv').config();
const mongoose = require('mongoose');
const Product = require('../models/Product');
const { indexUpdates, reindexProducts } = require('../services/productService');
const { confirmWriteTarget } = require('./dbTarget');

const AUTHORIZED_DB = 'tamishop_dev';

/** მხოლოდ კითხვა */
const plan = async () => {
  const report = { total: 0, stale: [], missing: 0, longest: 0, withFacets: 0 };
  for await (const { product, fields, stale } of indexUpdates()) {
    report.total += 1;
    if (stale) report.stale.push(`${product.sku || product._id} - ${product.name}`);
    if (fields.facets.length) report.withFacets += 1;
    report.longest = Math.max(report.longest, fields.searchText.length);
  }
  report.missing = await Product.countDocuments({ search: { $exists: false } });
  return report;
};
const print = (r, log = console.log) => {
  log(`პროდუქტები: ${r.total}; ფილტრის მნიშვნელობით: ${r.withFacets}; ყველაზე გრძელი საძიებო ტექსტი: ${r.longest} სიმბოლო`);
  log(`ახალი ინდექსის გარეშე: ${r.missing}; გადაითვლება: ${r.stale.length}`);
  r.stale.slice(0, 200).forEach((x) => log(`    ${x}`));
  if (r.stale.length > 200) log(`    … კიდევ ${r.stale.length - 200}`);
};
const apply = async ({ log = console.log } = {}) => {
  const before = await plan();
  if (before.stale.length) await reindexProducts();
  log(before.stale.length ? `გადაითვალა: ${before.stale.length}` : 'ინდექსი უკვე განახლებულია - ბაზა უცვლელია');
  return before.stale.length;
};
const verify = async ({ log = console.log } = {}) => {
  const r = await plan();
  const problems = [...(r.stale.length ? [`მოძველებული ინდექსი: ${r.stale.length}`] : []), ...(r.missing ? [`ინდექსის გარეშე: ${r.missing}`] : [])];
  log(problems.length ? problems.map((p) => `  ✗ ${p}`).join('\n') : `  ✓ ინდექსი სწორია: ${r.total} პროდუქტი`);
  return problems;
};

if (require.main === module) {
  const has = (flag) => process.argv.includes(flag);
  mongoose
    .connect(process.env.MONGO_URI, { autoIndex: false, autoCreate: false })
    .then(async () => {
      const { connection } = mongoose;
      console.log(`ბაზა: ${connection.db.databaseName} (${connection.host})`);
      if (has('--verify')) return process.exitCode = (await verify()).length ? 1 : 0;
      if (!has('--apply')) {
        console.log('[DRY RUN] არაფერი იწერება');
        return print(await plan());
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

module.exports = { plan, print, apply, verify };
