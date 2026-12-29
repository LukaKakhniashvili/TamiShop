// დინამიური როლები: `roles` კოლექცია საწყისი როლებით და თითოეული თანამშრომლის ბმული თავის როლზე (staff_users.roleId).
//
//   npm run migrate:roles                                    — რა შეიცვლება (არაფერი იწერება)
//   npm run migrate:roles -- --apply --confirm-db=<ბაზა>     — შესრულება
//   npm run migrate:roles -- --verify                        — შედეგის შემოწმება (არაფერი იწერება)
//
// იცვლება მხოლოდ: ახალი კოლექცია `roles` (2 ჩანაწერი, 2 ინდექსი) და ახალი ველი staff_users.roleId. სხვა ველი — პაროლი, 2FA,
// აღდგენის კოდები, სტატუსი, ძველი role — და სხვა კოლექცია ხელუხლებელია. ხელახალი გაშვება უსაფრთხოა: არსებული როლი და მინიჭება
// არ იცვლება. უცნობი როლის, კონფლიქტის ან ადმინისტრატორის არარსებობის შემთხვევაში არაფერი იწერება.
require('dotenv').config();
const { isDeepStrictEqual } = require('util');
const mongoose = require('mongoose');
const Role = require('../models/Role');
const { LEGACY_ROLES } = require('../constants/staff');
const { ALL_PERMISSIONS, DEFAULT_ROLES } = require('../constants/permissions');
const { confirmWriteTarget } = require('./dbTarget');

const AUTHORIZED_DB = 'tamishop_dev';
const mask = (email) => String(email || '').replace(/^(.{2})[^@]*/, '$1***');

/** მხოლოდ კითხვა. blockers — მიზეზები, რომელთა გამოც apply უარს ამბობს */
const plan = async (connection = mongoose.connection) => {
  const [roles, staff] = await Promise.all([connection.collection('roles').find().toArray(), connection.collection('staff_users').find().toArray()]);
  const blockers = [];
  const byKey = new Map(roles.map((r) => [r.key, r]));
  const byId = new Map(roles.map((r) => [String(r._id), r]));
  const toCreate = DEFAULT_ROLES.filter((d) => !byKey.has(d.key));
  for (const d of DEFAULT_ROLES) {
    const existing = byKey.get(d.key);
    if (existing && (Boolean(existing.isProtected) !== d.isProtected || !existing.isSystem)) blockers.push(`როლი "${d.key}" უკვე არსებობს, მაგრამ სისტემური არ არის`);
    const nameTaken = !existing && roles.find((r) => !r.isDeleted && r.nameKey === Role.nameKeyOf(d.name));
    if (nameTaken) blockers.push(`დასახელება "${d.name}" სხვა როლს აქვს (${nameTaken.key})`);
  }
  const admin = byKey.get('admin');
  if (admin && (!admin.isActive || admin.isDeleted)) blockers.push('ადმინისტრატორის როლი გათიშული ან წაშლილია');

  const report = { roles, toCreate, assign: [], already: 0, unknown: [], unavailable: [], blockers, staffTotal: staff.length };
  const administrators = [];
  for (const s of staff) {
    let key;
    if (s.roleId) {
      const role = byId.get(String(s.roleId));
      report.already += 1;
      key = role?.key;
      if (!role || role.isDeleted) report.unknown.push(`${mask(s.email)}: მინიჭებული როლი აღარ არსებობს`);
    } else if (LEGACY_ROLES.includes(s.role)) {
      key = s.role;
      const target = byKey.get(key);
      if (target && (!target.isActive || target.isDeleted)) report.unavailable.push(`${mask(s.email)}: როლი "${key}" გათიშულია ან წაშლილია`);
      report.assign.push({ _id: s._id, key });
    } else report.unknown.push(`${mask(s.email)}: უცნობი როლი "${s.role ?? ''}"`);
    if (key === 'admin' && s.isActive !== false) administrators.push({ password: Boolean(s.password), mfa: Boolean(s.mfaEnabled) });
  }
  report.administrators = { active: administrators.length, withPassword: administrators.filter((a) => a.password).length, withMfa: administrators.filter((a) => a.password && a.mfa).length };
  if (report.unknown.length) blockers.push(`თანამშრომლები, რომელთა როლიც ვერ განისაზღვრა: ${report.unknown.length}`);
  if (staff.length && !report.administrators.withPassword) blockers.push('პაროლიანი აქტიური ადმინისტრატორი არ არის');
  return report;
};

const print = (r, log = console.log) => {
  log(`არსებული როლები: ${r.roles.length ? r.roles.map((x) => `${x.key}${x.isDeleted ? ' (წაშლილი)' : x.isActive ? '' : ' (გათიშული)'}`).join(', ') : 'არ არის'}`);
  log(`შესაქმნელი როლები: ${r.toCreate.length ? '' : 'არ არის'}`);
  for (const d of r.toCreate) {
    log(`  + ${d.key} — ${d.name} (${d.isProtected ? `დაცული; ყველა უფლება: ${ALL_PERMISSIONS.length}, მომავალიც` : `უფლებები: ${d.permissions.length}`})`);
    if (d.permissions.length) log(`      ${d.permissions.join(', ')}`);
  }
  const count = (key) => r.assign.filter((a) => a.key === key).length;
  log(`თანამშრომლები: სულ ${r.staffTotal}; როლი მიენიჭება: ${r.assign.length}${r.assign.length ? ` (${LEGACY_ROLES.map((k) => `${k}: ${count(k)}`).join(', ')})` : ''}; უკვე აქვს: ${r.already}`);
  log(`აქტიური ადმინისტრატორი: ${r.administrators.active}; პაროლით: ${r.administrators.withPassword}; პაროლითა და 2FA-თი: ${r.administrators.withMfa}`);
  log(`უცნობი როლი: ${r.unknown.length || 'არ არის'}`);
  r.unknown.forEach((x) => log(`  ✗ ${x}`));
  if (r.unavailable.length) log(`  ⚠ წვდომა არ ექნებათ:\n${r.unavailable.map((x) => `      ${x}`).join('\n')}`);
  log(r.blockers.length ? `შეუძლებელია:\n${r.blockers.map((x) => `  ✗ ${x}`).join('\n')}` : 'კონფლიქტი არ არის');
};

/**
 * ჯერ როლები, შემდეგ მინიჭება. შუა გზაზე შეწყვეტა უსაფრთხოა: ვისაც როლი ჯერ არ მიენიჭა, ახალ ვერსიაში წვდომა არ აქვს,
 * ძველში — ჩვეულებრივ მუშაობს; ხელახალი გაშვება დანარჩენს ასრულებს.
 */
const apply = async ({ connection = mongoose.connection, log = console.log } = {}) => {
  const before = await plan(connection);
  if (before.blockers.length) {
    print(before, log);
    throw new Error('მიგრაცია არ შესრულდა — ბაზა უცვლელია');
  }
  const staffBefore = await connection.collection('staff_users').find().sort({ _id: 1 }).toArray();
  const RoleModel = connection === mongoose.connection ? Role : connection.model('Role', Role.schema);
  await RoleModel.createCollection();
  await RoleModel.createIndexes();
  const roles = connection.collection('roles');
  const now = new Date();
  for (const d of DEFAULT_ROLES) {
    await roles.updateOne(
      { key: d.key },
      { $setOnInsert: { ...d, nameKey: Role.nameKeyOf(d.name), isActive: true, isDeleted: false, version: 1, createdBy: null, updatedBy: null, createdAt: now, updatedAt: now } },
      { upsert: true }
    );
  }
  const ids = new Map((await roles.find({ key: { $in: LEGACY_ROLES } }).toArray()).map((r) => [r.key, r._id]));
  let assigned = 0;
  for (const { _id, key } of before.assign) {
    // პირობა ბაზაშივე მოწმდება: ამასობაში შეცვლილი ჩანაწერი არ გადაიწერება
    assigned += (await connection.collection('staff_users').updateOne({ _id, role: key, roleId: null }, { $set: { roleId: ids.get(key) } })).modifiedCount;
  }
  const staffAfter = new Map((await connection.collection('staff_users').find().toArray()).map((s) => [String(s._id), s]));
  const untouched = ({ roleId, ...rest }) => rest;
  const changed = staffBefore.filter((s) => !isDeepStrictEqual(untouched(s), untouched(staffAfter.get(String(s._id)) || {}))).length;
  log(`შეიქმნა როლი: ${before.toCreate.length}; როლი მიენიჭა: ${assigned}; როლის გარდა სხვა ველი შეეცვალა: ${changed}`);
  return { created: before.toCreate.length, assigned, changed };
};

const verify = async ({ connection = mongoose.connection, log = console.log } = {}) => {
  const r = await plan(connection);
  const indexes = await connection.collection('roles').indexes().catch(() => []);
  const problems = [
    ...r.blockers,
    ...r.toCreate.map((d) => `როლი არ არსებობს: ${d.key}`),
    ...(r.assign.length ? [`როლი არ აქვს მინიჭებული: ${r.assign.length}`] : []),
    ...['key', 'nameKey'].filter((f) => !indexes.some((i) => i.unique && i.key[f])).map((f) => `უნიკალური ინდექსი არ არის: ${f}`),
  ];
  log(problems.length ? problems.map((p) => `  ✗ ${p}`).join('\n') : `  ✓ როლები: ${r.roles.length}; თანამშრომლები როლით: ${r.already}; აქტიური ადმინისტრატორი: ${r.administrators.withPassword}`);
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

module.exports = { plan, print, apply, verify };
