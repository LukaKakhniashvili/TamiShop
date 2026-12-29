const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const { ALL_PERMISSIONS, DEFAULT_ROLES } = require('../constants/permissions');
const { confirmWriteTarget } = require('../utils/dbTarget');
const { apply, plan, print, verify } = require('../utils/migrateRoles');

let mongo;
const col = (name) => mongoose.connection.collection(name);
const quiet = { log: () => {} };
const person = (email, role, fields = {}) => ({
  firstName: 'ა', lastName: '', email, role, isActive: true, password: '$2a$10$hash', mustChangePassword: false,
  mfaEnabled: true, mfaSecretEncrypted: 'v1:secret', mfaRecoveryCodeHashes: ['h1', 'h2'], mfaLastCounter: 42, updatedAt: new Date('2026-01-01'), ...fields,
});
const dump = async () => {
  const names = (await mongoose.connection.db.listCollections().toArray()).map((c) => c.name).sort();
  return JSON.stringify(await Promise.all(names.map(async (n) => [n, await col(n).find().sort({ _id: 1 }).toArray(), await col(n).indexes()])));
};
before(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri('roles'), { autoIndex: false, autoCreate: false });
});
after(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});
beforeEach(async () => {
  await mongoose.connection.dropDatabase();
  await col('staff_users').insertMany([person('boss@x.ge', 'admin'), person('nopass@x.ge', 'admin', { password: undefined, mfaEnabled: false }), person('m@x.ge', 'manager'), person('off@x.ge', 'manager', { isActive: false })]);
  await col('staff_trusted_devices').insertOne({ tokenHash: 'x' });
  await col('users').insertOne({ email: 'c@x.ge', role: 'customer' });
  await col('orders').insertOne({ orderNumber: 'AR-1' });
});

test('dry-run არაფერს წერს და სრულ სურათს აჩვენებს', async () => {
  const state = await dump();
  const report = await plan();
  const lines = [];
  print(report, (l) => lines.push(l));
  assert.equal(await dump(), state);
  assert.deepEqual([report.toCreate.map((r) => r.key), report.assign.length, report.already, report.unknown, report.blockers], [['admin', 'manager'], 4, 0, [], []]);
  assert.deepEqual(report.administrators, { active: 2, withPassword: 1, withMfa: 1 });
  assert.equal(lines.join('\n').includes('boss@x.ge'), false);
  assert.match(lines.join('\n'), /products\.price\.update/);
});

test('შესრულება, უცვლელი ველები, განმეორება, შემოწმება', async () => {
  const others = async () => JSON.stringify(await Promise.all(['users', 'orders', 'staff_trusted_devices'].map((n) => col(n).find().toArray())));
  const [staff, rest] = [await col('staff_users').find().sort({ _id: 1 }).toArray(), await others()];
  assert.ok((await verify(quiet)).length);
  assert.deepEqual(await apply(quiet), { created: 2, assigned: 4, changed: 0 });
  assert.deepEqual(await verify(quiet), []);
  assert.equal(await others(), rest);
  const roles = new Map((await col('roles').find().toArray()).map((r) => [r.key, r]));
  const now = await col('staff_users').find().sort({ _id: 1 }).toArray();
  now.forEach(({ roleId, ...fields }, i) => {
    assert.deepEqual(fields, staff[i]);
    assert.deepEqual(roleId, roles.get(fields.role)._id);
  });
  assert.deepEqual([roles.get('admin').isProtected, roles.get('admin').isSystem, roles.get('manager').isProtected], [true, true, false]);
  assert.deepEqual(roles.get('manager').permissions, DEFAULT_ROLES[1].permissions);
  assert.ok(roles.get('manager').permissions.length < ALL_PERMISSIONS.length);

  // ადმინისტრატორმა მენეჯერი შეცვალა — ხელახალი გაშვება არაფერს უბრუნებს
  await col('roles').updateOne({ key: 'manager' }, { $set: { permissions: ['orders.view'], name: 'ოპერატორი' } });
  const state = await dump();
  assert.deepEqual(await apply(quiet), { created: 0, assigned: 0, changed: 0 });
  assert.equal(await dump(), state);
  await assert.rejects(col('roles').insertOne({ key: 'admin' }), /E11000/);
});

test('შეწყვეტილი მიგრაცია ხელახლა გაშვებით სრულდება', async () => {
  await apply(quiet);
  await col('staff_users').updateOne({ email: 'm@x.ge' }, { $unset: { roleId: 1 } });
  assert.ok((await verify(quiet)).some((p) => p.includes('მინიჭებული')));
  assert.deepEqual(await apply(quiet), { created: 0, assigned: 1, changed: 0 });
});

test('უცნობი როლი, კონფლიქტი, ადმინისტრატორის გარეშე — უარი, ბაზა უცვლელია', async () => {
  const refuses = async (change) => {
    await change();
    const state = await dump();
    await assert.rejects(apply(quiet), /უცვლელია/);
    assert.equal(await dump(), state);
  };
  await refuses(() => col('staff_users').insertOne(person('x@x.ge', 'superuser')));
  assert.equal((await plan()).unknown.length, 1);
  await col('staff_users').deleteOne({ email: 'x@x.ge' });
  await refuses(() => col('staff_users').updateMany({ role: 'admin' }, { $set: { isActive: false } }));
  await col('staff_users').updateMany({ role: 'admin' }, { $set: { isActive: true } });
  await refuses(() => col('roles').insertOne({ key: 'admin', name: 'ყალბი', isProtected: false }));
  await col('roles').deleteMany({});
  await refuses(() => col('staff_users').updateOne({ email: 'm@x.ge' }, { $set: { roleId: new mongoose.Types.ObjectId() } }));
});

test('ცარიელი ბაზა: როლები იქმნება პირველი ადმინისტრატორისთვის', async () => {
  await col('staff_users').deleteMany({});
  assert.deepEqual(await apply(quiet), { created: 2, assigned: 0, changed: 0 });
});

test('საერთო ბაზაში ჩაწერა მხოლოდ აშკარა დადასტურებით', () => {
  const db = { db: { databaseName: 'tamishop_dev' }, host: 'x' };
  assert.throws(() => confirmWriteTarget(db, ['--apply'], { authorizedDb: 'tamishop_dev' }), /დაადასტურეთ/);
  confirmWriteTarget(db, ['--confirm-db=tamishop_dev'], { authorizedDb: 'tamishop_dev' });
});
