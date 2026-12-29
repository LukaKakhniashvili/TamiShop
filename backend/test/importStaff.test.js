const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const { importStaff, SOURCE, TARGET } = require('../utils/importStaff');

let mongo, client, users, staff, hash;
const commands = [];
before(async () => {
  mongo = await MongoMemoryServer.create();
  client = await new mongoose.mongo.MongoClient(mongo.getUri(), { monitorCommands: true }).connect();
  users = client.db(SOURCE.db).collection(SOURCE.collection);
  staff = client.db(TARGET.db).collection(TARGET.collection);
  hash = await bcrypt.hash('Passw0rd1', 4);
  const user = (email, fields) => ({ email, firstName: 'ა', lastName: 'ბ', role: 'admin', isActive: true, createdAt: new Date('2025-01-02'), cart: [{ quantity: 1 }], phone: '599', addresses: [], googleId: `g-${email}`, ...fields });
  await users.insertMany([
    user('Boss@x.ge', { password: hash }),
    user('off@x.ge', { role: 'manager', isActive: false, password: hash }),
    user('google@x.ge', {}),
    user('taken@x.ge', { role: 'manager', password: hash }),
    user('customer@x.ge', { role: 'customer', password: hash }),
    user('norole@x.ge', { role: undefined, password: hash }),
  ]);
  await staff.insertOne({ email: 'taken@x.ge', firstName: 'სხვა', role: 'admin', password: 'x' });
  client.on('commandStarted', (e) => commands.push(e));
});
after(async () => {
  await client.close();
  await mongo.stop();
});
const cli = (...args) => {
  const r = spawnSync(process.execPath, ['utils/importStaff.js', ...args], { cwd: path.join(__dirname, '..'), encoding: 'utf8', env: { ...process.env, MONGO_URI: mongo.getUri('tamishop_dev') } });
  return { code: r.status, out: r.stdout + r.stderr };
};

test('dry-run ნაგულისხმევია; ჩაწერას ზუსტი დადასტურება სჭირდება; ჰეში არ იბეჭდება', async () => {
  for (const args of [[], ['--dry-run'], ['--confirm-db=arigato_dev']]) {
    const { code, out } = cli(...args);
    assert.equal(code, 0, out);
    assert.match(out, /DRY RUN/);
    assert.doesNotMatch(out, /\$2[aby]\$/);
  }
  const scoped = cli('--emails=boss@x.ge').out;
  assert.match(scoped, /დასამატებელი: 1; უკვე არსებობს: 0; სიის გარეთ: 3/);
  const list = '--emails=boss@x.ge';
  for (const args of [['--apply', list], ['--apply', '--confirm-db=arigato_dev'], ['--emails='], ['--emails=customer@x.ge'], [list, '--apply', '--confirm-db=tamishop_dev'], [list, '--apply', '--confirm-db=arigato'], [list, '--aply', '--confirm-db=arigato_dev']]) assert.equal(cli(...args).code, 1, args.join(' '));
  assert.equal(await staff.countDocuments(), 1);
});

test('იმპორტი: მხოლოდ თანამშრომლები, ველების ასლი, იდემპოტენტურობა; წყარო უცვლელია', async () => {
  const before = await users.find().toArray();
  const quiet = { dryRun: false, log: () => {} };
  commands.length = 0;
  await assert.rejects(importStaff(client, quiet));
  await assert.rejects(importStaff(client, { ...quiet, emails: ['boss@x.ge', 'customer@x.ge'] }));
  assert.equal(await staff.countDocuments(), 1);
  const only = await importStaff(client, { ...quiet, emails: ['boss@x.ge'] });
  assert.deepEqual([only.inserted, only.excluded, only.withoutPassword], [1, 3, []]);
  assert.equal(await staff.countDocuments(), 2);
  quiet.emails = ['boss@x.ge', 'off@x.ge', 'google@x.ge', 'taken@x.ge'];
  const report = await importStaff(client, quiet);
  assert.deepEqual([report.found, report.inserted, report.conflicts, report.withoutPassword], [4, 2, 1, ['google@x.ge']]);
  const boss = await staff.findOne({ email: 'boss@x.ge' });
  assert.deepEqual([boss._id, boss.password, boss.role, boss.isActive, boss.createdAt], [before[0]._id, hash, 'admin', true, new Date('2025-01-02')]);
  assert.deepEqual(Object.keys(boss).filter((k) => ['cart', 'phone', 'addresses', 'googleId'].includes(k)), []);
  assert.equal((await staff.findOne({ email: 'off@x.ge' })).isActive, false);
  assert.equal(await staff.countDocuments({ email: { $in: ['customer@x.ge', 'norole@x.ge'] } }), 0);
  assert.equal((await staff.findOne({ email: 'taken@x.ge' })).firstName, 'სხვა');

  await staff.updateOne({ _id: boss._id }, { $set: { firstName: 'შეცვლილი' } });
  const again = await importStaff(client, quiet);
  assert.deepEqual([again.inserted, again.existing], [0, 3]);
  assert.equal((await staff.findOne({ _id: boss._id })).firstName, 'შეცვლილი');
  assert.deepEqual(await users.find().toArray(), before);
  // წყაროს ბაზაში მხოლოდ კითხვა, ჩაწერა მხოლოდ arigato_dev.staff_users-ში
  for (const { databaseName, commandName, command } of commands) {
    if (databaseName === SOURCE.db) assert.equal(commandName, 'find');
    if (['insert', 'update', 'delete', 'createIndexes'].includes(commandName)) assert.deepEqual([databaseName, command[commandName]], [TARGET.db, TARGET.collection]);
  }
});

test('პაროლის მინიჭება: მხოლოდ უპაროლო აქტიურ თანამშრომელს, ერთხელ', async () => {
  const { setPassword } = require('../utils/provisionStaff');
  await mongoose.connect(mongo.getUri(TARGET.db));
  try {
    await assert.rejects(setPassword('google@x.ge', 'weak'));
    for (const email of ['boss@x.ge', 'nobody@x.ge']) await assert.rejects(setPassword(email, 'Temp0rary'), /ვერ მოიძებნა/);
    await setPassword('Google@x.ge', 'Temp0rary');
    const saved = await staff.findOne({ email: 'google@x.ge' });
    assert.ok(saved.mustChangePassword && (await bcrypt.compare('Temp0rary', saved.password)));
    await assert.rejects(setPassword('google@x.ge', 'An0therOne'));
    assert.equal((await staff.findOne({ email: 'boss@x.ge' })).password, hash);
  } finally {
    await mongoose.disconnect();
  }
});
