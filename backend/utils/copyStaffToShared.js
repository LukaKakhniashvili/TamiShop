// ერთჯერადი ოპერაცია: დამტკიცებული თანამშრომლების ასლი საერთო ბაზაში.
//
//   npm run copy:staff -- --ids=<_id>,<_id>                                       — რა ჩაიწერება (არაფერი იწერება)
//   npm run copy:staff -- --ids=<_id>,<_id> --apply --confirm-db=tamishop_dev     — ჩაწერა
//
// --ids სავალდებულოა: გადადის მხოლოდ ჩამოთვლილი ჩანაწერები, სხვა — წყაროში არსებობის შემთხვევაშიც არა.
//
// წყარო:       arigato_dev.staff_users — მხოლოდ იკითხება
// დანიშნულება: tamishop_dev.staff_users — ერთადერთი კოლექცია, სადაც სკრიპტი წერს (მხოლოდ insert)
//
// tamishop_dev.users და სხვა მონაცემები არ იცვლება. არსებული თანამშრომელი არ გადაიწერება; ხელახალი გაშვება უსაფრთხოა.
require('dotenv').config();
const mongoose = require('mongoose');
const StaffUser = require('../models/StaffUser');
const { confirmWriteTarget } = require('./dbTarget');

const SOURCE = { db: 'arigato_dev', collection: 'staff_users' };
const TARGET = { db: 'tamishop_dev', collection: 'staff_users' };
const BCRYPT = /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/;

const assertIds = (ids) => {
  if (!Array.isArray(ids) || !ids.length) throw new Error('მიუთითეთ დამტკიცებული ჩანაწერები: --ids=<_id>,<_id>');
  const invalid = ids.filter((id) => !/^[0-9a-f]{24}$/.test(id));
  if (invalid.length) throw new Error(`არასწორი ID: ${invalid.join(', ')}`);
  if (new Set(ids).size !== ids.length) throw new Error('ID მეორდება');
};

const plan = async (client, approvedIds) => {
  const ids = approvedIds.map((id) => new mongoose.mongo.ObjectId(id));
  const [records, sourceTotal, legacy, existing] = await Promise.all([
    client.db(SOURCE.db).collection(SOURCE.collection).find({ _id: { $in: ids } }).toArray(),
    client.db(SOURCE.db).collection(SOURCE.collection).countDocuments({}),
    client.db(TARGET.db).collection('users').find({ _id: { $in: ids } }, { projection: { email: 1, role: 1, isActive: 1, password: 1 } }).toArray(),
    client.db(TARGET.db).collection(TARGET.collection).find({}, { projection: { email: 1 } }).toArray(),
  ]);
  const missing = approvedIds.filter((id) => !records.some((r) => String(r._id) === id));
  if (missing.length) throw new Error(`${SOURCE.db}.${SOURCE.collection}-ში ვერ მოიძებნა: ${missing.join(', ')}`);

  const errors = await Promise.all(records.map((record) => new StaffUser(record).validate().then(() => null, (err) => err)));
  const items = records.map((record, i) => {
    const problems = [];
    const invalid = errors[i];
    if (invalid) problems.push(`არასწორი ველები: ${Object.keys(invalid.errors).join(', ')}`);
    if (record.password && !BCRYPT.test(record.password)) problems.push('შეუთავსებელი პაროლის ჰეში');
    if (existing.some((s) => s.email === record.email && String(s._id) !== String(record._id))) problems.push('ელ. ფოსტა სხვა თანამშრომელს უკავია');
    // იგივე პიროვნება უნდა იყოს, რაც ძველ users ჩანაწერში — მხოლოდ შედარება
    const old = legacy.find((u) => String(u._id) === String(record._id));
    if (!old || old.email !== record.email) problems.push('users-ში იგივე ID და ელ. ფოსტა ვერ მოიძებნა');
    const same = old && { role: old.role === record.role, status: (old.isActive !== false) === record.isActive, password: (old.password || null) === (record.password || null) };
    const status = existing.some((s) => String(s._id) === String(record._id)) ? 'exists' : problems.length ? 'blocked' : 'insert';
    return { record, problems, same, status };
  });
  return { items, unapproved: sourceTotal - records.length, targetTotal: existing.length };
};

const copyStaff = async (client, { dryRun = true, log = console.log, approvedIds } = {}) => {
  assertIds(approvedIds);
  const { items, unapproved, targetTotal } = await plan(client, approvedIds);
  const target = client.db(TARGET.db).collection(TARGET.collection);
  const uniqueEmail = await target.indexes().then((list) => list.some((i) => i.unique && Object.keys(i.key).join() === 'email'), () => false);
  const yes = (v) => (v ? 'იგივე' : 'განსხვავდება');

  log(`${dryRun ? '[DRY RUN] ' : ''}${SOURCE.db}.${SOURCE.collection} → ${TARGET.db}.${TARGET.collection} (ახლა: ${targetTotal} ჩანაწერი)`);
  for (const { record: r, problems, same, status } of items) {
    log(`  ${r._id}  ${r.role}  ${r.isActive ? 'აქტიური' : 'გამორთული'}  პაროლი: ${r.password ? 'აქვს' : 'არ აქვს'}  ${r.email} — ${{ insert: 'დაემატება', exists: 'უკვე არსებობს, უცვლელია', blocked: '⚠ დაბლოკილია' }[status]}`);
    if (same) log(`      ძველ users ჩანაწერთან შედარება: როლი ${yes(same.role)}, სტატუსი ${yes(same.status)}, პაროლი ${yes(same.password)}`);
    problems.forEach((p) => log(`      ⚠ ${p}`));
  }
  if (unapproved) log(`  წყაროში კიდევ ${unapproved} დაუმტკიცებელი ჩანაწერია — არ გადადის`);
  if (!uniqueEmail) log(`  ⚠ ${TARGET.collection}-ს უნიკალური email ინდექსი არ აქვს`);

  const toInsert = items.filter((i) => i.status === 'insert');
  const report = { toInsert: toInsert.length, existing: items.filter((i) => i.status === 'exists').length, blocked: items.filter((i) => i.status === 'blocked').length, unapproved, inserted: 0 };
  if (!dryRun) {
    // ყველაფერი ან არაფერი: ერთი პრობლემური ჩანაწერიც მთელ ოპერაციას აჩერებს
    if (report.blocked || !uniqueEmail) throw new Error('ოპერაცია შეჩერდა — არაფერი ჩაწერილა');
    for (const { record } of toInsert) {
      await target.insertOne(record);
      report.inserted += 1;
    }
  }
  log(dryRun ? `დასამატებელი: ${report.toInsert}; უკვე არსებობს: ${report.existing}; დაბლოკილი: ${report.blocked}` : `დაემატა: ${report.inserted}; უკვე არსებობდა: ${report.existing}`);
  return report;
};

const parseArgs = (args) => {
  const unknown = args.filter((a) => a !== '--apply' && !a.startsWith('--confirm-db=') && !a.startsWith('--ids='));
  if (unknown.length) throw new Error(`უცნობი პარამეტრი: ${unknown.join(' ')}`);
  const lists = args.filter((a) => a.startsWith('--ids='));
  if (lists.length > 1) throw new Error('--ids მხოლოდ ერთხელ მიუთითეთ');
  const approvedIds = (lists[0] || '').slice('--ids='.length).split(',').map((id) => id.trim().toLowerCase()).filter(Boolean);
  assertIds(approvedIds);
  return { dryRun: !args.includes('--apply'), approvedIds };
};

if (require.main === module) {
  const run = async () => {
    const { dryRun, approvedIds } = parseArgs(process.argv.slice(2));
    if (!process.env.MONGO_URI) throw new Error('MONGO_URI არ არის მითითებული');
    const client = new mongoose.mongo.MongoClient(process.env.MONGO_URI);
    try {
      if (!dryRun) confirmWriteTarget({ db: client.db(TARGET.db), host: client.options.srvHost }, process.argv, { authorizedDb: TARGET.db });
      await client.connect();
      await copyStaff(client, { dryRun, approvedIds });
      if (dryRun) console.log(`\nარაფერი ჩაწერილა. შესასრულებლად: npm run copy:staff -- --ids=${approvedIds.join(',')} --apply --confirm-db=${TARGET.db}`);
    } finally {
      await client.close();
    }
  };
  run().catch((err) => {
    console.error(String(err.message).replace(/\/\/[^@/\s]*@/g, '//***@'));
    process.exitCode = 1;
  });
}

module.exports = { copyStaff, SOURCE, TARGET };
