// ანალიტიკის, CRM-ისა და მარკეტინგის რელიზი: docs/technical/Arigato_Business_Release_KA.md
//
//   npm run migrate:business                                   — ანგარიში (არაფერი იწერება); იგივეა --dry-run
//   npm run migrate:business -- --apply --confirm-db=<ბაზა>    — შესრულება
//   npm run migrate:business -- --verify                       — შემოწმება (არაფერი იწერება)
//   npm run migrate:business -- --rollback --confirm-db=<ბაზა> — საწყისი სეგმენტების მოხსნა (მხოლოდ უცვლელის) და ვადიანი ინდექსის დაბრუნება
//
// რას აკეთებს: ახალი კოლექციები და ინდექსები, საწყისი სეგმენტები, შეტყობინებების ვადიანი ინდექსის მოხსნა (ის წინა ვერსიის
// შეტყობინებებსაც წაშლიდა). არსებული შეკვეთა, კლიენტი, პროდუქტი, პრომოკოდი, შეტყობინება, როლი და პარამეტრი არ იცვლება;
// თანხმობა არავის ენიჭება. ხელახალი გაშვება უსაფრთხოა.
require('dotenv').config();
const os = require('os');
const mongoose = require('mongoose');
const CustomerSegment = require('../models/CustomerSegment');
const Notification = require('../models/Notification');
const StaffAudit = require('../models/StaffAudit');
const { DEFAULT_SEGMENTS } = require('../services/crm/segments');
const { LEGACY } = require('../services/notifications/retention');
const { confirmWriteTarget } = require('./dbTarget');
const { checkIndexes } = require('./indexPreflight');

const AUTHORIZED_DB = 'tamishop_dev';
const TTL_NAME = 'createdAt_1';
const TTL_SECONDS = 365 * 24 * 60 * 60;
const load = (names) => names.map((m) => require(`../models/${m}`));
const NEW_MODELS = load(['CustomerTag', 'CustomerSegment', 'CustomerNote', 'ConsentRecord', 'CartRecovery', 'ProductAlert', 'MarketingCampaign', 'CampaignRecipient', 'MarketingTemplate', 'PromoClaim', 'JobState']);
const CHANGED_MODELS = load(['Notification', 'NotificationDelivery', 'Order', 'PaymentTransaction', 'Refund', 'PromoCode', 'User']);

const findTtl = async () => (await Notification.collection.indexes().catch(() => [])).find((i) => i.name === TTL_NAME && i.expireAfterSeconds !== undefined) || null;

const plan = async () => {
  const [indexes, ttl, legacy, existing, total] = await Promise.all([checkIndexes([...NEW_MODELS, ...CHANGED_MODELS]), findTtl(), Notification.collection.countDocuments(LEGACY), CustomerSegment.find().select('key name').lean(), Promise.all(CHANGED_MODELS.map(async (M) => [M.collection.name, await M.collection.estimatedDocumentCount()]))]);
  const segments = DEFAULT_SEGMENTS.filter((s) => !existing.some((e) => e.key === s.key));
  const taken = segments.filter((s) => existing.some((e) => e.name === s.name)).map((s) => `სეგმენტი „${s.name}" უკვე არსებობს სხვა წესით - გადაარქვით სახელი`);
  return { indexes, ttl, legacy, segments, existing: total, blockers: [...indexes.problems, ...taken], writes: indexes.missing.length + segments.length + (ttl ? 1 : 0) };
};
const print = (r, log = console.log) => {
  log('არსებული ჩანაწერები (უცვლელი რჩება):');
  r.existing.forEach(([name, n]) => log(`  ${name}: ${n}`));
  log(`შეიქმნება ინდექსი: ${r.indexes.missing.length}`);
  r.indexes.missing.forEach((i) => log(`  + ${i}`));
  log(`საწყისი სეგმენტები: ${r.segments.map((s) => s.name).join(', ') || 'უკვე ადგილზეა'}`);
  log(r.ttl ? `ვადიანი ინდექსი ${TTL_NAME} (${Math.round(r.ttl.expireAfterSeconds / 86400)} დღე) მოიხსნება: ის წინა ვერსიის ${r.legacy} შეტყობინებასაც წაშლიდა` : 'ვადიანი ინდექსი აღარ არის');
  r.indexes.notes.forEach((n) => log(`  · ${n}`));
  r.blockers.forEach((b) => log(`  ✗ ${b}`));
};

const apply = async ({ log = console.log } = {}) => {
  const report = await plan();
  if (report.blockers.length) {
    print(report, log);
    throw new Error('მიგრაცია არ შესრულდა - ბაზა უცვლელია');
  }
  if (!report.writes) {
    log('ყველაფერი უკვე ადგილზეა - ბაზა უცვლელია');
    return report;
  }
  for (const Model of [...NEW_MODELS, ...CHANGED_MODELS]) {
    if (NEW_MODELS.includes(Model)) await Model.createCollection();
    await Model.createIndexes();
  }
  for (const s of report.segments) await CustomerSegment.updateOne({ key: s.key }, { $setOnInsert: { ...s, kind: 'dynamic', members: [], isActive: true, revision: 0, count: null, countedAt: null } }, { upsert: true });
  if (report.ttl) await Notification.collection.dropIndex(TTL_NAME);
  await StaffAudit.create({ system: true, staffName: 'სერვერის ბრძანება', action: 'business-migrate', details: `ანალიტიკა, CRM და მარკეტინგი (${os.userInfo().username})`, next: [`ინდექსები: ${report.indexes.missing.length}`, `სეგმენტები: ${report.segments.length}`, ...(report.ttl ? ['ვადიანი ინდექსი მოიხსნა'] : [])] });
  log(`შესრულდა: ${report.writes}`);
  return report;
};

const verify = async ({ log = console.log } = {}) => {
  const r = await plan();
  const problems = [...r.blockers, ...r.indexes.missing.map((i) => `ინდექსი არ არსებობს: ${i}`), ...r.segments.map((s) => `სეგმენტი არ არსებობს: ${s.name}`), ...(r.ttl ? [`ვადიანი ინდექსი ისევ მოქმედებს: ${TTL_NAME}`] : [])];
  log(problems.length ? problems.map((p) => `  ✗ ${p}`).join('\n') : `  ✓ ყველაფერი ადგილზეა; წინა ვერსიის შეტყობინებები: ${r.legacy}`);
  return problems;
};

/** კოლექციები და ინდექსები რჩება: წინა ვერსიის კოდს ხელს არ უშლის, წაშლა კი ახალ მონაცემს დაკარგავდა */
const rollback = async ({ log = console.log } = {}) => {
  const PromoCode = mongoose.model('PromoCode');
  const MarketingCampaign = mongoose.model('MarketingCampaign');
  let removed = 0;
  for (const s of await CustomerSegment.find({ key: { $in: DEFAULT_SEGMENTS.map((d) => d.key) }, revision: 0 }).lean()) {
    if ((await PromoCode.exists({ segments: s._id })) || (await MarketingCampaign.exists({ segment: s._id }))) continue;
    removed += (await CustomerSegment.deleteOne({ _id: s._id, revision: 0 })).deletedCount;
  }
  if (!(await findTtl())) await Notification.collection.createIndex({ createdAt: 1 }, { name: TTL_NAME, expireAfterSeconds: TTL_SECONDS });
  await StaffAudit.create({ system: true, staffName: 'სერვერის ბრძანება', action: 'business-migrate-rollback', details: `სეგმენტები: ${removed}` });
  log(`მოიხსნა სეგმენტი: ${removed}; ინდექსი ${TTL_NAME} დაბრუნდა`);
  return { removed };
};

if (require.main === module) {
  const args = process.argv.slice(2);
  const unknown = args.filter((a) => !['--apply', '--verify', '--dry-run', '--rollback'].includes(a) && !a.startsWith('--confirm-db='));
  (unknown.length ? Promise.reject(new Error(`უცნობი პარამეტრი: ${unknown.join(', ')}`)) : mongoose.connect(process.env.MONGO_URI, { autoIndex: false, autoCreate: false }))
    .then(async () => {
      const { connection } = mongoose;
      console.log(`ბაზა: ${connection.db.databaseName} (${connection.host})`);
      if (args.includes('--verify')) return process.exitCode = (await verify()).length ? 1 : 0;
      if (args.includes('--dry-run') || !(args.includes('--apply') || args.includes('--rollback'))) {
        console.log('[DRY RUN] არაფერი იწერება');
        const report = await plan();
        print(report);
        return process.exitCode = report.blockers.length ? 1 : 0;
      }
      confirmWriteTarget(connection, args, { authorizedDb: AUTHORIZED_DB });
      if (args.includes('--rollback')) return rollback();
      await apply();
      return process.exitCode = (await verify()).length ? 1 : 0;
    })
    .catch((err) => {
      console.error(err.message);
      process.exitCode = 1;
    })
    .finally(() => mongoose.disconnect());
}

module.exports = { plan, print, apply, verify, rollback };
