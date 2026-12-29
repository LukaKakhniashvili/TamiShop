// თანამშრომლების გადატანა საერთო `users` კოლექციიდან ცალკე `staff_users`-ში.
//
//   npm run migrate:staff                                      — რა შეიცვლება (არაფერი იწერება)
//   npm run migrate:staff -- --apply --confirm-db=<ბაზა>       — ანგარიშების კოპირება
//   npm run migrate:staff -- --verify                          — შედეგის შემოწმება (არაფერი იწერება)
//   npm run migrate:staff -- --archive --confirm-db=<ბაზა>     — არასავალდებულო: ძველი ჩანაწერების გადატანა არქივში
//   npm run migrate:staff -- --rollback --confirm-db=<ბაზა>    — ყველაფრის უკან დაბრუნება
//
// apply `users`-ს არ ცვლის: ძველი ჩანაწერი რჩება, უბრალოდ კლიენტად ვერ შედის. _id, პაროლის ჰეში, როლი და სტატუსი
// უცვლელად გადადის. ხელახალი გაშვება უსაფრთხოა — უკვე გადატანილი ანგარიში აღარ იცვლება.
require('dotenv').config();
const mongoose = require('mongoose');
const { LEGACY_ROLES } = require('../constants/staff');
const { confirmWriteTarget } = require('./dbTarget');
require('../models/StaffUser');

const ARCHIVE = 'users_staff_archive';
const col = (name) => mongoose.connection.collection(name);
const legacyStaff = () => col('users').find({ role: { $nin: ['customer', null] } }).toArray();

/** რა უკავშირდება ძველ ჩანაწერს როგორც კლიენტს — ასეთი ჩანაწერი არქივში არ გადადის */
const customerReferences = async (id) =>
  (await Promise.all(['orders', 'reviews'].map((c) => col(c).countDocuments({ user: id })))).reduce((a, b) => a + b, await col('wishlists').countDocuments({ user: id, 'products.0': { $exists: true } }));

/** users-ის ჩანაწერი → staff_users-ის: მხოლოდ თანამშრომლის ველები, იგივე _id და პაროლის ჰეში */
const toStaffRecord = (user, now = new Date()) => ({
  _id: user._id,
  firstName: user.firstName || 'თანამშრომელი',
  lastName: user.lastName || '',
  email: String(user.email || '').trim().toLowerCase(),
  ...(user.password ? { password: user.password } : {}),
  role: user.role,
  isActive: user.isActive !== false,
  mustChangePassword: false,
  createdBy: null,
  migratedAt: now,
  createdAt: user.createdAt || now,
  updatedAt: now,
});

const apply = async ({ dryRun = true, log = console.log } = {}) => {
  const report = { migrated: 0, already: 0, conflicts: [], unknownRoles: [], withoutPassword: [] };
  for (const user of await legacyStaff()) {
    if (!LEGACY_ROLES.includes(user.role)) {
      report.unknownRoles.push(`${user.email} (${user.role})`);
      continue;
    }
    if (!user.password) report.withoutPassword.push(user.email);
    if (await col('staff_users').findOne({ _id: user._id })) {
      report.already += 1;
      continue;
    }
    const record = toStaffRecord(user);
    if (await col('staff_users').findOne({ email: record.email })) {
      report.conflicts.push(record.email);
      continue;
    }
    report.migrated += 1;
    if (dryRun) continue;
    // პირდაპირ კოლექციაში — მოდელი უკვე დაჰეშილ პაროლს ხელახლა დაჰეშავდა
    await col('staff_users').insertOne(record);
  }
  log(`${dryRun ? '[DRY RUN] ' : ''}გადასატანი ანგარიშები: ${report.migrated}; უკვე გადატანილია: ${report.already}`);
  if (report.conflicts.length) log(`  ⚠ ელ. ფოსტა სხვა თანამშრომელს უკავია: ${report.conflicts.join(', ')}`);
  if (report.unknownRoles.length) log(`  ⚠ უცნობი როლი, არ გადადის: ${report.unknownRoles.join(', ')}`);
  if (report.withoutPassword.length) log(`  ⚠ პაროლი არ აქვს (Google-ით შედიოდა) — ადმინისტრატორმა უნდა მისცეს დროებითი: ${report.withoutPassword.join(', ')}`);
  return report;
};

const verify = async ({ log = console.log } = {}) => {
  const problems = [];
  const staff = new Map((await col('staff_users').find().toArray()).map((s) => [String(s._id), s]));
  for (const user of await legacyStaff()) {
    const copy = staff.get(String(user._id));
    if (!copy) problems.push(`არ არის გადატანილი: ${user.email}`);
    else if (Boolean(user.password) && !copy.password) problems.push(`პაროლი დაიკარგა: ${user.email}`);
  }
  const loginable = [...staff.values()].filter((s) => s.role === 'admin' && s.isActive !== false && s.password);
  if (!loginable.length) problems.push('არცერთ აქტიურ ადმინისტრატორს არ აქვს პაროლი — გაუშვით: npm run staff:provision');

  // შეკვეთის მყიდველი უნდა არსებობდეს users-ში (ან არქივში). ადრე წაშლილი ანგარიშები შეცდომად არ ითვლება
  const [orphans] = await col('orders').aggregate([
    { $match: { user: { $ne: null } } },
    { $lookup: { from: ARCHIVE, localField: 'user', foreignField: '_id', as: 'a' } },
    { $match: { 'a.0': { $exists: true } } },
    { $count: 'n' },
  ]).toArray();
  if (orphans?.n) problems.push(`${orphans.n} შეკვეთა მიბმულია არქივში გადატანილ ანგარიშზე`);

  log(`კლიენტები: ${await col('users').countDocuments({ role: { $in: ['customer', null] } })}; თანამშრომლები: ${staff.size}; აქტიური ადმინისტრატორი პაროლით: ${loginable.length}`);
  log(problems.length ? problems.map((p) => `  ✗ ${p}`).join('\n') : '  ✓ ყველაფერი რიგზეა');
  return problems;
};

/** ძველი ჩანაწერი ათავისუფლებს ელ. ფოსტას, რომ თანამშრომელმა სურვილისამებრ ცალკე კლიენტის ანგარიში შექმნას */
const archive = async ({ log = console.log } = {}) => {
  if ((await verify({ log: () => {} })).length) throw new Error('ჯერ გაასწორეთ --verify-ის შენიშვნები');
  let moved = 0;
  const kept = [];
  for (const user of await legacyStaff()) {
    if (await customerReferences(user._id)) {
      kept.push(user.email);
      continue;
    }
    await col(ARCHIVE).replaceOne({ _id: user._id }, user, { upsert: true });
    await col('users').deleteOne({ _id: user._id });
    moved += 1;
  }
  log(`არქივში გადავიდა: ${moved}${kept.length ? `; დარჩა, რადგან აქვს შეკვეთა, შეფასება ან სურვილები: ${kept.join(', ')}` : ''}`);
  return { moved, kept };
};

/** ახალი (პანელიდან შექმნილი) თანამშრომლები რჩება; გადატანის შემდეგ შეცვლილი პაროლი იკარგება */
const rollback = async ({ log = console.log } = {}) => {
  const archived = await col(ARCHIVE).find().toArray();
  for (const user of archived) await col('users').replaceOne({ _id: user._id }, user, { upsert: true });
  const originals = (await legacyStaff()).map((u) => u._id);
  const { deletedCount } = await col('staff_users').deleteMany({ _id: { $in: originals }, migratedAt: { $exists: true } });
  await col('staff_sessions').deleteMany({ staff: { $in: originals } });
  if (archived.length) await col(ARCHIVE).deleteMany({ _id: { $in: archived.map((u) => u._id) } });
  log(`უკან დაბრუნდა: ${deletedCount} ანგარიში; არქივიდან აღდგა: ${archived.length}`);
  return { removed: deletedCount, restored: archived.length };
};

if (require.main === module) {
  const has = (flag) => process.argv.includes(flag);
  const run = async () => {
    await mongoose.connect(process.env.MONGO_URI, { autoIndex: false, autoCreate: false });
    console.log(`ბაზა: ${mongoose.connection.db.databaseName} (${mongoose.connection.host})`);
    if (has('--verify')) return process.exitCode = (await verify()).length ? 1 : 0;
    if (!has('--apply') && !has('--archive') && !has('--rollback')) return apply({ dryRun: true });
    confirmWriteTarget(mongoose.connection);
    if (has('--rollback')) return rollback();
    if (has('--archive')) return archive();
    await mongoose.model('StaffUser').createIndexes();
    await apply({ dryRun: false });
    return process.exitCode = (await verify()).length ? 1 : 0;
  };
  run()
    .catch((err) => {
      console.error(err.message);
      process.exitCode = 1;
    })
    .finally(() => mongoose.disconnect());
}

module.exports = { toStaffRecord, apply, verify, archive, rollback };
