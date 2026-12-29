// თანამშრომლების ასლი TamiShop-ის ბაზიდან Arigato-ს ბაზაში (ერთი და იგივე Atlas კლასტერი).
//
//   npm run import:staff                                        — ყველა კანდიდატი (არაფერი იწერება)
//   npm run import:staff -- --emails=a@x.ge,b@x.ge              — რა ჩაიწერება ამ სიით (არაფერი იწერება)
//   npm run import:staff -- --emails=a@x.ge,b@x.ge --apply --confirm-db=arigato_dev    — ჩაწერა
//
// --emails — ვინ გადადის; ჩაწერისას სავალდებულოა. სია კოდში არ ინახება, რომ პირადი მისამართები git-ში არ მოხვდეს.
//
// წყარო:      tamishop_dev.users — მხოლოდ იკითხება
// დანიშნულება: arigato_dev.staff_users — ერთადერთი კოლექცია, სადაც სკრიპტი წერს
//
// ბაზების სახელები ფიქსირებულია; MONGO_URI მხოლოდ კლასტერთან დასაკავშირებლად გამოიყენება. გადადის მხოლოდ
// admin და manager, კლიენტის ველების გარეშე. არსებული თანამშრომელი არასდროს იცვლება — ხელახალი გაშვება უსაფრთხოა.
require('dotenv').config();
const mongoose = require('mongoose');
const StaffUser = require('../models/StaffUser');
const { LEGACY_ROLES } = require('../constants/staff');
const { confirmWriteTarget } = require('./dbTarget');
const { toStaffRecord } = require('./migrateStaff');

const SOURCE = { db: 'tamishop_dev', collection: 'users' };
const TARGET = { db: 'arigato_dev', collection: 'staff_users' };
const FIELDS = { firstName: 1, lastName: 1, email: 1, password: 1, role: 1, isActive: 1, createdAt: 1 };
const BCRYPT = /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/;

/** რა მოხდება თითოეულ ანგარიშთან: insert | exists | conflict | invalid | excluded. emails: null — სია მითითებული არ არის */
const plan = async (client, emails) => {
  const users = await client.db(SOURCE.db).collection(SOURCE.collection).find({ role: { $in: LEGACY_ROLES } }, { projection: FIELDS }).sort({ createdAt: 1 }).toArray();
  const records = users.map((user) => {
    const record = toStaffRecord(user);
    // მოდელისთვის შეუთავსებელი ჰეშით შესვლა შეუძლებელია — ასეთი პაროლი არ გადადის
    if (!BCRYPT.test(record.password || '')) delete record.password;
    return { record, badHash: Boolean(user.password) && !record.password };
  });
  const existing = await client.db(TARGET.db).collection(TARGET.collection)
    .find({ $or: [{ _id: { $in: records.map((r) => r.record._id) } }, { email: { $in: records.map((r) => r.record.email) } }] }, { projection: { email: 1 } }).toArray();
  const ids = new Set(existing.map((s) => String(s._id)));
  const taken = new Set(existing.map((s) => s.email));

  const errors = await Promise.all(records.map(({ record }) => new StaffUser(record).validate().then(() => null, (err) => err)));
  return records.map(({ record, badHash }, i) => {
    let status = 'insert';
    const invalid = errors[i];
    if (emails && !emails.includes(record.email)) status = 'excluded';
    else if (ids.has(String(record._id))) status = 'exists';
    else if (taken.has(record.email)) status = 'conflict';
    else if (invalid) status = 'invalid';
    else taken.add(record.email); // წყაროში გამეორებული ელ. ფოსტა
    return { record, badHash, status, reason: invalid ? Object.keys(invalid.errors).join(', ') : '' };
  });
};

const LABELS = { excluded: 'სიაში არ არის — არ გადადის', insert: 'დაემატება', exists: 'უკვე არსებობს — უცვლელია', conflict: '⚠ ელ. ფოსტა სხვა თანამშრომელს უკავია — გამოტოვებულია', invalid: '⚠ მონაცემები არასწორია — გამოტოვებულია' };

const importStaff = async (client, { dryRun = true, emails = null, log = console.log } = {}) => {
  if (!dryRun && !emails?.length) throw new Error('ჩაწერისთვის მიუთითეთ სია: --emails=a@x.ge,b@x.ge');
  const items = await plan(client, emails);
  const missing = (emails || []).filter((e) => !items.some((i) => i.record.email === e));
  if (missing.length) throw new Error(`წყაროში ასეთი admin/manager ვერ მოიძებნა: ${missing.join(', ')}`);
  log(`${dryRun ? '[DRY RUN] ' : ''}${SOURCE.db}.${SOURCE.collection} → ${TARGET.db}.${TARGET.collection}`);
  log(`ნაპოვნია თანამშრომელი: ${items.length}`);
  for (const { record: r, status, reason } of items) {
    log(`  ${r._id}  ${r.role.padEnd(7)}  ${r.isActive ? 'აქტიური  ' : 'გამორთული'}  ${r.password ? 'პაროლი: აქვს ' : 'პაროლი: არ აქვს'}  ${r.email} (${`${r.firstName} ${r.lastName}`.trim()}) — ${LABELS[status]}${reason && ` (${reason})`}`);
  }

  let inserted = 0;
  if (!dryRun) {
    const staff = client.db(TARGET.db).collection(TARGET.collection);
    // უნიკალურობას ბაზა უზრუნველყოფს პარალელური გაშვებისასაც; სახელი იგივეა, რასაც mongoose ქმნის
    await staff.createIndex({ email: 1 }, { unique: true });
    for (const item of items.filter((i) => i.status === 'insert')) {
      try {
        await staff.insertOne(item.record);
        inserted += 1;
      } catch (err) {
        if (err.code !== 11000) throw err;
        item.status = 'exists';
      }
    }
  }

  const count = (status) => items.filter((i) => i.status === status).length;
  const pending = items.filter((i) => ['insert', 'exists'].includes(i.status));
  // უკვე იმპორტირებულს პაროლი შეიძლება მოგვიანებით მიენიჭა — ვითვალისწინებთ დანიშნულების ბაზას
  const provisioned = new Set((await client.db(TARGET.db).collection(TARGET.collection).find({ password: { $exists: true } }, { projection: { _id: 1 } }).toArray()).map((s) => String(s._id)));
  const withoutPassword = pending.filter((i) => !provisioned.has(String(i.record._id)) && (i.status === 'exists' || !i.record.password)).map((i) => i.record);
  const report = { found: items.length, toInsert: count('insert'), inserted, existing: count('exists'), conflicts: count('conflict'), invalid: count('invalid'), excluded: count('excluded'), badHashes: pending.filter((i) => i.badHash).length, withoutPassword: withoutPassword.map((r) => r.email) };

  log(dryRun ? `დასამატებელი: ${report.toInsert}; უკვე არსებობს: ${report.existing}; სიის გარეთ: ${report.excluded}; პრობლემური: ${report.conflicts + report.invalid}` : `დაემატა: ${inserted}; უკვე არსებობდა: ${report.existing}; სიის გარეთ: ${report.excluded}; პრობლემური: ${report.conflicts + report.invalid}`);
  if (report.badHashes) log(`⚠ შეუთავსებელი პაროლის ფორმატი: ${report.badHashes}`);
  if (withoutPassword.length) {
    log(`⚠ პაროლი სჭირდება: ${report.withoutPassword.join(', ')}`);
    log(`  იმპორტის შემდეგ: npm run staff:provision -- --set-password --email=<ელ. ფოსტა> --confirm-db=${TARGET.db}`);
    log('  ან პანელიდან: თანამშრომლები → პაროლის განულება.');
  }
  return report;
};

const parseArgs = (args) => {
  const unknown = args.filter((a) => a !== '--apply' && a !== '--dry-run' && !a.startsWith('--confirm-db=') && !a.startsWith('--emails='));
  if (unknown.length) throw new Error(`უცნობი პარამეტრი: ${unknown.join(' ')}`);
  const dryRun = !args.includes('--apply');
  if (!dryRun && args.includes('--dry-run')) throw new Error('--apply და --dry-run ერთად არ გამოიყენება');
  const list = args.find((a) => a.startsWith('--emails='));
  const emails = list ? [...new Set(list.slice('--emails='.length).split(',').map((e) => e.trim().toLowerCase()).filter(Boolean))] : null;
  if (emails && !emails.length) throw new Error('--emails ცარიელია');
  if (!dryRun && !emails) throw new Error('ჩაწერისთვის მიუთითეთ სია: --emails=a@x.ge,b@x.ge');
  return { dryRun, emails };
};

if (require.main === module) {
  const run = async () => {
    const { dryRun, emails } = parseArgs(process.argv.slice(2));
    if (!process.env.MONGO_URI) throw new Error('MONGO_URI არ არის მითითებული');
    const client = new mongoose.mongo.MongoClient(process.env.MONGO_URI);
    try {
      if (!dryRun) confirmWriteTarget({ db: client.db(TARGET.db), host: client.options.hosts?.[0]?.host || client.options.srvHost });
      await client.connect();
      const collections = async ({ db }) => (await client.db(db).listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name);
      if (!(await collections(SOURCE)).includes(SOURCE.collection)) throw new Error(`${SOURCE.db}.${SOURCE.collection} ვერ მოიძებნა`);
      const target = await collections(TARGET);
      console.log(`${TARGET.db}: ${target.length ? `${target.length} კოლექცია` : '⚠ ბაზა ცარიელია ან არ არსებობს'}; ${TARGET.collection} ${target.includes(TARGET.collection) ? 'არსებობს' : 'ჯერ არ არის'}`);
      await importStaff(client, { dryRun, emails });
      if (dryRun) console.log(`\nარაფერი ჩაწერილა. შესასრულებლად: npm run import:staff -- --emails=${emails?.join(',') || '<სია>'} --apply --confirm-db=${TARGET.db}`);
    } finally {
      await client.close();
    }
  };
  run().catch((err) => {
    console.error(String(err.message).replace(/\/\/[^@/\s]*@/g, '//***@'));
    process.exitCode = 1;
  });
}

module.exports = { importStaff, parseArgs, SOURCE, TARGET };
