const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const jwt = require('jsonwebtoken');
const h = require('./helpers');
const { MongoMemoryServer } = require('mongodb-memory-server');
const mongoose = require('mongoose');
const { copyStaff, SOURCE, TARGET } = require('../utils/copyStaffToShared');
const { confirmWriteTarget } = require('../utils/dbTarget');

let mongo, client, source, target, users;
const HASH = `$2a$10$${'a'.repeat(53)}`;
const commands = [];
// გამოგონილი ID-ები
const APPROVED_IDS = ['aaaaaaaaaaaaaaaaaaaaaaa1', 'aaaaaaaaaaaaaaaaaaaaaaa2'];
const OTHER_ID = 'bbbbbbbbbbbbbbbbbbbbbbb1';
const IDS = `--ids=${APPROVED_IDS.join(',')}`;
const quiet = { log: () => {}, approvedIds: APPROVED_IDS };
const id = (v) => new mongoose.mongo.ObjectId(v);
before(async () => {
  await h.start();
  mongo = await MongoMemoryServer.create();
  client = await new mongoose.mongo.MongoClient(mongo.getUri(), { monitorCommands: true }).connect();
  [source, target, users] = [client.db(SOURCE.db).collection(SOURCE.collection), client.db(TARGET.db).collection(TARGET.collection), client.db(TARGET.db).collection('users')];
  await target.createIndex({ email: 1 }, { unique: true });
  const person = (_id, email, fields) => ({ _id: id(_id), firstName: 'ა', lastName: '', email, role: 'admin', isActive: true, createdAt: new Date('2026-01-01'), ...fields });
  const people = [person(APPROVED_IDS[0], 'one@x.ge'), person(APPROVED_IDS[1], 'two@x.ge', { password: HASH })];
  await users.insertMany([...people, person(OTHER_ID, 'test@example.invalid', { password: HASH })]);
  await source.insertMany([...people.map((p) => ({ ...p, mustChangePassword: false, createdBy: null })), person(OTHER_ID, 'test@example.invalid', { password: HASH })]);
  client.on('commandStarted', (e) => commands.push(e));
});
after(async () => {
  await client.close();
  await mongo.stop();
  await h.stop();
});
const cli = (...args) => {
  const r = spawnSync(process.execPath, ['utils/copyStaffToShared.js', ...args], { cwd: path.join(__dirname, '..'), encoding: 'utf8', env: { ...process.env, MONGO_URI: mongo.getUri('arigato_dev') } });
  return { code: r.status, out: r.stdout + r.stderr };
};

test('dry-run ნაგულისხმევია; დადასტურების გარეშე არ იწერება; TamiShop-ის ზოგადი დაცვა რჩება', async () => {
  const { code, out } = cli(IDS);
  assert.equal(code, 0, out);
  assert.match(out, /დასამატებელი: 2/);
  assert.doesNotMatch(out, /\$2a\$|test@example/);
  for (const args of [['--apply'], ['--apply', '--confirm-db=arigato_dev'], ['--apply', '--confirm-db=tamishop_dev', '--force']]) assert.equal(cli(IDS, ...args).code, 1);
  // ჩანაწერების სია აშკარად უნდა იყოს მითითებული და სწორი
  for (const ids of [[], ['--ids='], ['--ids=xyz'], [`--ids=${APPROVED_IDS[0]},${APPROVED_IDS[0]}`], [IDS, `--ids=${OTHER_ID}`], ['--ids=cccccccccccccccccccccccc']]) assert.equal(cli(...ids, '--apply', '--confirm-db=tamishop_dev').code, 1, ids.join());
  await assert.rejects(copyStaff(client, { log: () => {}, dryRun: false }), /--ids/);
  assert.equal(await target.countDocuments(), 0);
  const db = (databaseName) => ({ db: { databaseName }, host: 'x' });
  assert.throws(() => confirmWriteTarget(db('tamishop_dev'), ['--confirm-db=tamishop_dev']), /აკრძალულია/);
  assert.throws(() => confirmWriteTarget(db('tamishop_prod'), ['--confirm-db=tamishop_prod'], { authorizedDb: 'tamishop_dev' }), /აკრძალულია/);
});

test('კონფლიქტისას არაფერი იწერება; შემდეგ ზუსტი ასლი, მხოლოდ დამტკიცებული და მხოლოდ staff_users-ში', async () => {
  await target.insertOne({ email: 'two@x.ge' });
  await assert.rejects(copyStaff(client, { ...quiet, dryRun: false }));
  assert.equal(await target.countDocuments(), 1);
  await target.deleteMany({});

  const before = await users.find().toArray();
  commands.length = 0;
  assert.deepEqual(await copyStaff(client, { ...quiet, dryRun: false }), { toInsert: 2, existing: 0, blocked: 0, unapproved: 1, inserted: 2 });
  assert.deepEqual(await target.find().sort({ _id: 1 }).toArray(), await source.find({ _id: { $in: APPROVED_IDS.map(id) } }).sort({ _id: 1 }).toArray());
  assert.equal((await copyStaff(client, { ...quiet, dryRun: false })).inserted, 0);
  assert.deepEqual(await users.find().toArray(), before);
  const writes = commands.filter((c) => /insert|update|delete|create|drop|findAndModify/i.test(c.commandName));
  assert.deepEqual(writes.map((c) => [c.databaseName, c.commandName, c.command.insert]), Array(2).fill([TARGET.db, 'insert', TARGET.collection]));
});

test('ძველი ვერსიის ავტორიზაცია (users.role, საერთო JWT_SECRET, audience-ის გარეშე) პანელში ვერაფერს ხსნის', async () => {
  const legacy = (await h.makeUser({ role: 'admin' })).user; // ძველი აპის user-create / role-update / makeAdmin
  const token = jwt.sign({ id: legacy._id }, process.env.JWT_SECRET, { expiresIn: '7d' });
  // იგივე _id staff_users-შიც არსებობს, როგორც მიგრაციის შემდეგ
  await h.StaffUser.create({ _id: legacy._id, firstName: 'ა', email: legacy.email, password: 'Passw0rd1', role: 'admin' });
  for (const p of ['admin-auth-profile', 'admin-user-list', 'order-list', 'customer-list', 'product-admin-list']) assert.equal((await h.get(p, { token })).status, 401, p);
  assert.equal((await h.get('auth-profile', { token })).status, 401);
  // ძველ აპში users-ის პაროლის ან როლის შეცვლა თანამშრომლის ანგარიშს არ ეხება
  await h.User.collection.updateOne({ _id: legacy._id }, { $set: { password: 'changed', role: 'customer', isActive: false } });
  assert.equal((await h.post('admin-auth-login', { email: legacy.email, password: 'Passw0rd1' })).status, 200);
});
