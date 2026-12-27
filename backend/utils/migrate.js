// გამოყენება: npm run migrate -- --dry-run   — რა შეიცვლება (ბაზაში არაფერი იწერება)
//             npm run migrate                — შესრულება
//
// Arigato-ს მონაცემთა სტრუქტურაზე გადასვლა. უსაფრთხოა ხელახლა გასაშვებად. არაფერს შლის: შეცვლილი
// ველების საწყისი მნიშვნელობები ინახება `migration_backups` კოლექციაში.
//
//  1. specifications → brand, sku, stockQuantity და ქვეკატეგორია (ადრე ტექსტად ინახებოდა)
//  2. რეიტინგი ითვლება რეალური შეფასებებიდან (Review); გამოგონილი seed-რეიტინგები ნულდება
//  3. salesCount — არსებული შეკვეთებიდან
//  4. base64 სურათები → ოპტიმიზებული WebP (/api/image/...)
//  5. ფილტრები, ძიების ტექსტი და წარმოებული ველები
require('dotenv').config();
const mongoose = require('mongoose');
const Category = require('../models/Category');
const Product = require('../models/Product');
const Review = require('../models/Review');
const { getSalesCounts } = require('../services/productStats');
const { reindexProducts } = require('../services/productService');
const { storeDataUrl } = require('../services/imageService');
const { ensureBrand, ensureSubcategory, configureFiltersFromSpecs } = require('./catalogHelpers');

const SPEC = { brand: 'ბრენდი', sub: 'ქვეკატეგორია', sku: 'არტიკული (SKU)', stock: 'მარაგი', rating: 'რეიტინგი' };
const MOVED = new Set(Object.values(SPEC));
const OLD_BRAND = /Tam`i( Shop)?/g;
const hasOldBrand = (s) => /Tam`i/.test(s);
const rebrand = (s) => (typeof s === 'string' ? s.replace(OLD_BRAND, 'Arigato') : s);

const migrate = async ({ dryRun = false, log = console.log } = {}) => {
  const backups = mongoose.connection.collection('migration_backups');
  const report = { products: 0, brands: new Set(), subcategories: new Set(), ratingsReset: 0, stock: 0, images: 0, skuConflicts: [], failedImages: 0 };
  const categories = new Map((await Category.find()).map((c) => [String(c._id), c]));
  const sales = await getSalesCounts();
  const reviewed = new Map((await Review.aggregate([{ $match: { status: 'approved' } }, { $group: { _id: '$product', n: { $sum: 1 }, avg: { $avg: '$rating' } } }])).map((r) => [String(r._id), r]));
  const skus = new Set(await Product.distinct('sku', { sku: { $type: 'string' } }));

  const convertImage = async (src) => {
    if (!src?.startsWith('data:image/')) return src;
    report.images += 1;
    if (dryRun) return src;
    try {
      return await storeDataUrl(src);
    } catch (err) {
      report.failedImages += 1; // დაზიანებული სურათი უცვლელი რჩება
      return src;
    }
  };

  // lean + updateOne: ვცვლით მხოლოდ საჭირო ველებს
  for await (const p of Product.find().lean().cursor()) {
    const specs = p.specifications || [];
    const spec = (key) => specs.find((s) => s.key === key)?.value?.trim();
    const set = {};

    const brandName = rebrand(spec(SPEC.brand));
    if (brandName && !p.brand) {
      report.brands.add(brandName);
      if (!dryRun) set.brand = (await ensureBrand(brandName))._id;
    }
    const parent = categories.get(String(p.category));
    if (spec(SPEC.sub) && parent && !parent.parentId) {
      report.subcategories.add(`${parent.name} → ${spec(SPEC.sub)}`);
      if (!dryRun) set.category = (await ensureSubcategory(spec(SPEC.sub), parent))._id;
    }
    if (spec(SPEC.sku) && !p.sku) {
      if (skus.has(spec(SPEC.sku))) report.skuConflicts.push(`${p.name}: ${spec(SPEC.sku)}`);
      else {
        skus.add(spec(SPEC.sku));
        set.sku = spec(SPEC.sku);
      }
    }
    const stockSpec = spec(SPEC.stock);
    if (stockSpec && (p.stockQuantity === null || p.stockQuantity === undefined)) {
      const n = parseInt(stockSpec, 10);
      // თუ პროდუქტი ხელით მოინიშნა ამოწურულად, ეს უფრო სანდოა, ვიდრე ძველი ტექსტი
      set.stockQuantity = p.inStock && Number.isFinite(n) ? n : 0;
      report.stock += 1;
    }
    // SKU-ს კონფლიქტისას ტექსტი რჩება, რომ ინფორმაცია არ დაიკარგოს
    const keepSku = spec(SPEC.sku) && !set.sku && p.sku !== spec(SPEC.sku);
    const cleaned = specs.filter((s) => !MOVED.has(s.key) || (keepSku && s.key === SPEC.sku)).map((s) => ({ ...s, value: rebrand(s.value) }));
    if (cleaned.length !== specs.length || hasOldBrand(JSON.stringify(specs))) set.specifications = cleaned;
    for (const field of ['name', 'description']) if (rebrand(p[field]) !== p[field]) set[field] = rebrand(p[field]);

    const real = reviewed.get(String(p._id));
    if ((p.reviewCount || 0) !== (real?.n || 0) || (!real && p.rating)) {
      report.ratingsReset += 1;
      set.rating = real ? Math.round(real.avg * 100) / 100 : 0;
      set.reviewCount = real?.n || 0;
    }
    const sold = sales.get(String(p._id)) || 0;
    if ((p.salesCount || 0) !== sold) set.salesCount = sold;

    const image = await convertImage(p.image);
    if (image !== p.image) set.image = image;
    const images = [];
    for (const src of p.images || []) images.push(await convertImage(src));
    if (images.some((src, i) => src !== p.images[i])) set.images = images;

    if (!Object.keys(set).length) continue;
    report.products += 1;
    if (dryRun) continue;
    // საწყისი მნიშვნელობები ინახება მხოლოდ პირველად
    const original = Object.fromEntries(Object.keys(set).map((k) => [k, p[k] ?? null]));
    await backups.updateOne({ collection: 'products', docId: p._id }, { $setOnInsert: { original, at: new Date() } }, { upsert: true });
    await Product.updateOne({ _id: p._id }, { $set: set }, { timestamps: false });
    if (set.stockQuantity !== undefined) await Product.updateOne({ _id: p._id }, { $set: { inStock: set.stockQuantity > 0 } }, { timestamps: false });
  }

  let filters = 0;
  let indexed = 0;
  if (!dryRun) {
    filters = await configureFiltersFromSpecs();
    indexed = await reindexProducts();
  }

  log(`${dryRun ? '[DRY RUN] ' : ''}პროდუქტები შესაცვლელად: ${report.products}`);
  log(`  ბრენდები: ${report.brands.size} (${[...report.brands].slice(0, 12).join(', ')}${report.brands.size > 12 ? ' ...' : ''})`);
  log(`  ქვეკატეგორიები: ${report.subcategories.size}`);
  [...report.subcategories].forEach((s) => log(`    ${s}`));
  log(`  მარაგის რაოდენობა ტექსტიდან: ${report.stock}`);
  log(`  არარეალური რეიტინგის განულება: ${report.ratingsReset}`);
  log(`  base64 სურათები: ${report.images}${report.failedImages ? ` (ვერ გარდაიქმნა: ${report.failedImages})` : ''}`);
  if (report.skuConflicts.length) log(`  ⚠ დუბლირებული SKU (გამოტოვებულია): ${report.skuConflicts.join('; ')}`);
  if (!dryRun) log(`  ფილტრები დაემატა ${filters} კატეგორიას; ინდექსირებულია ${indexed} პროდუქტი`);
  return report;
};

if (require.main === module) {
  mongoose
    .connect(process.env.MONGO_URI)
    .then(async () => {
      const dryRun = process.argv.includes('--dry-run');
      if (!dryRun) await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
      await migrate({ dryRun });
      await mongoose.connection.close();
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}

module.exports = { migrate };
