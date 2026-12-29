const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
const { backup, restore, verify, insideGit } = require('../utils/backupDb');

const { MongoClient, Int32, Double, Long, Decimal128, Binary, ObjectId } = mongoose.mongo;
let mongo, client, root;
before(async () => {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  client = await new MongoClient(mongo.getUri(), { monitorCommands: true }).connect();
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'backup-test-'));
  const db = client.db('src');
  await db.collection('ტიპები').insertMany([{ _id: new ObjectId(), i: new Int32(1), d: new Double(1), l: Long.fromString('9007199254740993'), m: Decimal128.fromString('1.10'), b: new Binary(Buffer.from([1, 2]), 0), at: new Date(), re: /ა/i, n: null, nested: { z: 1, a: [new Double(2)] } }, { _id: 'text-id' }]);
  await db.createCollection('capped', { capped: true, size: 4096 });
  await db.createCollection('empty');
  await db.collection('empty').createIndex({ email: 1 }, { unique: true, sparse: true });
  await db.collection('empty').createIndex({ name: 'text', body: 'text' }, { weights: { name: 3 } });
  await db.collection('empty').createIndex({ at: 1 }, { expireAfterSeconds: 60, partialFilterExpression: { x: { $gt: 1 } } });
});
after(async () => {
  await client.close();
  await mongo.stop();
  fs.rmSync(root, { recursive: true, force: true });
});

test('ასლი და აღდგენა ბაიტებით ემთხვევა; წყაროზე მხოლოდ კითხვა; დაზიანება და არაცარიელი ბაზა ვლინდება', async () => {
  const dir = path.join(root, 'a');
  const m = await backup(client, 'src', dir);
  assert.deepEqual([m.totals.collections, m.totals.documents, m.changedDuringBackup], [3, 2, []]);
  assert.ok(m.sourceCommands.every((c) => ['find', 'getMore', 'listCollections', 'listIndexes', 'killCursors', 'endSessions'].includes(c)), m.sourceCommands.join());
  assert.deepEqual((await verify(dir)).mismatches, []);
  await assert.rejects(restore(client, 'src', dir), /ცარიელი არ არის/);

  const file = fs.readdirSync(dir).find((f) => f.endsWith('.bson') && fs.statSync(path.join(dir, f)).size);
  const data = fs.readFileSync(path.join(dir, file));
  data[20] ^= 1;
  fs.writeFileSync(path.join(dir, file), data);
  await assert.rejects(verify(dir), /დაზიანებული/);
});

test('პარალელური ცვლილება მანიფესტში აღინიშნება', async () => {
  // ერთი ჩანაწერი დატვირთულ კომპიუტერზე შეიძლება ასლის დასრულების შემდეგ მისულიყო — ამიტომ იწერება განუწყვეტლივ
  const writer = await new MongoClient(mongo.getUri()).connect();
  let running = true;
  const writes = (async () => {
    for (let i = 0; running; i++) await writer.db('src').collection('empty').insertOne({ email: `a${i}` });
  })();
  const m = await backup(client, 'src', path.join(root, 'b'));
  running = false;
  await writes;
  await writer.close();
  assert.deepEqual(m.changedDuringBackup, ['empty']);
});

test('git რეპოზიტორიაში შენახვა აკრძალულია', () => {
  assert.equal(insideGit(__dirname), true);
  assert.equal(insideGit(root), false);
});
