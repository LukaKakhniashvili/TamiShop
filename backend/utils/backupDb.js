// ბაზის სრული ასლი დისკზე და მისი აღდგენა (mongodump-ის ფორმატი: <კოლექცია>.bson + .metadata.json).
//
//   npm run db:backup -- --out=<საქაღალდე git-ის გარეთ>                       — ასლი, შემოწმება და საცდელი აღდგენა
//   npm run db:backup -- --verify=<ასლი>                                       — არსებული ასლის შემოწმება (ბაზას არ ეხება)
//   npm run db:backup -- --restore=<ასლი> --db=<ახალი ბაზა> --confirm-db=<ახალი ბაზა>
//
// წყარო მხოლოდ იკითხება. აღდგენა შესაძლებელია მხოლოდ ცარიელ ბაზაში — არსებული მონაცემები ვერ გადაიწერება.
// ⚠ ასლი შეიცავს კლიენტების მონაცემებს და პაროლის ჰეშებს: არ მოათავსოთ git-ში ან საჯარო საცავში.
require('dotenv').config();
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { once } = require('events');
const mongoose = require('mongoose');
const { confirmWriteTarget } = require('./dbTarget');

const { MongoClient, BSON } = mongoose.mongo;
const { EJSON } = BSON;
const FORMAT = 'arigato-backup-1';
const READ_COMMANDS = new Set(['find', 'getMore', 'listCollections', 'listIndexes', 'killCursors', 'endSessions', 'ping', 'hello', 'buildInfo']);
const canonical = (value) => EJSON.stringify(value, { relaxed: false });
const sha256 = () => crypto.createHash('sha256');
const fileOf = (dir, name, ext) => path.join(dir, `${encodeURIComponent(name)}.${ext}`);

const describe = async (db) => {
  const list = (await db.listCollections().toArray()).filter((c) => !c.name.startsWith('system.')).sort((a, b) => (a.name < b.name ? -1 : 1));
  return Promise.all(
    list.map(async ({ name, type, options }) => ({
      name,
      type,
      options,
      // რიცხვების ტიპებიც უცვლელად (promoteValues: false)
      indexes: type === 'view' ? [] : (await db.collection(name).listIndexes({ promoteValues: false }).toArray()).sort((a, b) => (String(a.name) < String(b.name) ? -1 : 1)),
    }))
  );
};
/** კოლექციის ყოველი დოკუმენტი ნედლ BSON-ად, _id-ით დალაგებული */
const scan = async (db, name, onDoc, session) => {
  const hash = sha256();
  let count = 0;
  let bytes = 0;
  for await (const doc of db.collection(name).find({}, { raw: true, session, sort: { _id: 1 } })) {
    hash.update(doc);
    count += 1;
    bytes += doc.length;
    if (onDoc) await onDoc(doc);
  }
  return { count, bytes, sha256: hash.digest('hex') };
};

const backup = async (client, dbName, dir) => {
  const commands = new Set();
  client.on('commandStarted', (e) => commands.add(e.commandName));
  const db = client.db(dbName);
  const startedAt = new Date();
  const before = await describe(db);
  if (!before.length) throw new Error(`ბაზა "${dbName}" ცარიელია ან არ არსებობს`);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });

  // ყველა კოლექცია ერთი და იმავე მომენტის მდგომარეობით
  const session = client.startSession({ snapshot: true });
  const collections = [];
  try {
    for (const c of before) {
      if (c.type === 'view') {
        collections.push({ name: c.name, type: c.type, count: 0, bytes: 0 });
      } else {
        const stream = fs.createWriteStream(fileOf(dir, c.name, 'bson'), { mode: 0o600, flags: 'wx' });
        const stats = await scan(db, c.name, async (doc) => {
          if (!stream.write(doc)) await once(stream, 'drain');
        }, c.options?.capped ? undefined : session); // capped კოლექციას snapshot არ აქვს; ცვლილებას ქვემოთ განმეორებითი წაკითხვა ავლენს
        stream.end();
        await once(stream, 'finish');
        collections.push({ name: c.name, type: c.type || 'collection', ...stats });
      }
      const metadata = canonical({ options: c.options || {}, indexes: c.indexes, collectionName: c.name, type: c.type || 'collection' });
      fs.writeFileSync(fileOf(dir, c.name, 'metadata.json'), metadata, { mode: 0o600, flag: 'wx' });
      collections.at(-1).metadataSha256 = sha256().update(metadata).digest('hex');
    }
  } finally {
    await session.endSession();
  }

  // პარალელური ცვლილებები: ცოცხალი ბაზა ხელახლა იკითხება და ასლს ედარება
  const after = await describe(db);
  const changed = [];
  if (canonical(before) !== canonical(after)) changed.push('(კოლექციების სია ან ინდექსები)');
  for (const c of collections.filter((x) => x.type !== 'view')) if ((await scan(db, c.name)).sha256 !== c.sha256) changed.push(c.name);

  const forbidden = [...commands].filter((c) => !READ_COMMANDS.has(c));
  const manifest = {
    format: FORMAT,
    database: dbName,
    startedAt,
    finishedAt: new Date(),
    snapshot: true,
    outsideSnapshot: before.filter((c) => c.options?.capped).map((c) => c.name),
    changedDuringBackup: changed,
    sourceCommands: [...commands].sort(),
    totals: { collections: collections.length, documents: collections.reduce((s, c) => s + c.count, 0), bytes: collections.reduce((s, c) => s + c.bytes, 0), indexes: before.reduce((s, c) => s + c.indexes.length, 0) },
    collections,
  };
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2), { mode: 0o600, flag: 'wx' });
  if (forbidden.length) throw new Error(`მოულოდნელი ბრძანება წყაროს ბაზაზე: ${forbidden.join(', ')}`);
  return manifest;
};

const readManifest = (dir) => {
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
  if (manifest.format !== FORMAT) throw new Error('უცნობი ფორმატი');
  return manifest;
};
function* splitBson(buffer) {
  for (let at = 0; at < buffer.length; ) {
    const size = at + 4 <= buffer.length ? buffer.readInt32LE(at) : 0;
    if (size < 5 || at + size > buffer.length || buffer[at + size - 1] !== 0) throw new Error('BSON ფაილი დაზიანებულია');
    yield buffer.subarray(at, at + size);
    at += size;
  }
}
const readCollection = (dir, c) => {
  const metadata = fs.readFileSync(fileOf(dir, c.name, 'metadata.json'), 'utf8');
  if (sha256().update(metadata).digest('hex') !== c.metadataSha256) throw new Error(`${c.name}: metadata შეცვლილია`);
  const data = c.type === 'view' ? Buffer.alloc(0) : fs.readFileSync(fileOf(dir, c.name, 'bson'));
  if (c.type !== 'view' && sha256().update(data).digest('hex') !== c.sha256) throw new Error(`${c.name}: ფაილი შეცვლილია ან დაზიანებული`);
  const docs = [...splitBson(data)];
  if (docs.length !== c.count) throw new Error(`${c.name}: დოკუმენტების რაოდენობა არ ემთხვევა`);
  return { metadata: EJSON.parse(metadata, { relaxed: false }), docs };
};

// ტიპები ზუსტად (Int32/Double/Long, Binary, RegExp) — JS-ის რიცხვებად არ გარდაიქმნება
const EXACT = { promoteValues: false, promoteBuffers: false, bsonRegExp: true };

/** აღდგენა ცარიელ ბაზაში და ბაიტებით შედარება ასლთან */
const restore = async (client, dbName, dir) => {
  const manifest = readManifest(dir);
  const db = client.db(dbName);
  if ((await db.listCollections({}, { nameOnly: true }).toArray()).length) throw new Error(`ბაზა "${dbName}" ცარიელი არ არის — აღდგენა შეჩერდა`);
  const ordered = [...manifest.collections].sort((a, b) => (a.type === 'view') - (b.type === 'view'));
  for (const c of ordered) {
    const { metadata, docs } = readCollection(dir, c);
    await db.createCollection(c.name, metadata.options);
    for (let i = 0; i < docs.length; i += 200) {
      // დიდი დოკუმენტებიც (სურათები) ერთ მოთხოვნაში ეტევა: driver თავად ყოფს 48 MB-ზე
      await db.collection(c.name).insertMany(docs.slice(i, i + 200).map((d) => BSON.deserialize(d, EXACT)), { ordered: true });
    }
    const indexes = metadata.indexes.filter((x) => String(x.name) !== '_id_').map(({ ns, ...spec }) => spec);
    if (indexes.length) await db.command({ createIndexes: c.name, indexes });
  }
  const restored = new Map((await describe(db)).map((c) => [c.name, c]));
  const mismatches = [];
  for (const c of manifest.collections) {
    const { metadata } = readCollection(dir, c);
    const copy = restored.get(c.name);
    if (!copy || canonical(copy.options || {}) !== canonical(metadata.options)) mismatches.push(`${c.name}: პარამეტრები`);
    if (copy && canonical(copy.indexes) !== canonical(metadata.indexes)) mismatches.push(`${c.name}: ინდექსები`);
    if (c.type !== 'view' && (await scan(db, c.name)).sha256 !== c.sha256) mismatches.push(`${c.name}: დოკუმენტები`);
  }
  return { mismatches, collections: restored.size };
};

/** ფაილების შემოწმება და საცდელი აღდგენა დროებით, მეხსიერებაში გაშვებულ MongoDB-ში */
const verify = async (dir) => {
  const { MongoMemoryServer } = require('mongodb-memory-server');
  const mongo = await MongoMemoryServer.create();
  const client = await new MongoClient(mongo.getUri()).connect();
  try {
    return await restore(client, 'restore_test', dir);
  } finally {
    await client.close();
    await mongo.stop();
  }
};

/** საქაღალდე ან მისი რომელიმე მშობელი git რეპოზიტორია */
const insideGit = (dir) => {
  for (let d = path.resolve(dir); ; d = path.dirname(d)) {
    if (fs.existsSync(path.join(d, '.git'))) return true;
    if (path.dirname(d) === d) return false;
  }
};

if (require.main === module) {
  const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
  const mb = (n) => `${(n / 1024 / 1024).toFixed(2)} MB`;
  const report = ({ mismatches, collections }) => {
    if (mismatches.length) throw new Error(`შემოწმება ვერ გაიარა: ${mismatches.join('; ')}`);
    console.log(`✓ შემოწმებულია: ${collections} კოლექცია აღდგა, ყოველი დოკუმენტი და ინდექსი ემთხვევა`);
  };
  const run = async () => {
    if (arg('verify')) return report(await verify(arg('verify')));
    const client = new MongoClient(process.env.MONGO_URI, { monitorCommands: true });
    try {
      if (arg('restore')) {
        const name = arg('db');
        if (!name) throw new Error('მიუთითეთ --db=<ახალი ბაზა>');
        confirmWriteTarget({ db: client.db(name), host: client.options.srvHost });
        return report(await restore(await client.connect(), name, arg('restore')));
      }
      const out = arg('out');
      if (!out) throw new Error('მიუთითეთ --out=<საქაღალდე>');
      if (insideGit(out)) throw new Error('ასლი git რეპოზიტორიაში ვერ შეინახება');
      await client.connect();
      const name = client.options.dbName;
      const dir = path.join(path.resolve(out), `${name}_${new Date().toISOString().slice(0, 19).replace(/:/g, '-')}Z`);
      const m = await backup(client, name, dir);
      m.collections.forEach((c) => console.log(`  ${c.name}: ${c.count}`));
      console.log(`ასლი: ${dir}\nბაზა: ${m.database}; კოლექცია: ${m.totals.collections}; დოკუმენტი: ${m.totals.documents}; ინდექსი: ${m.totals.indexes}; ზომა: ${mb(m.totals.bytes)}`);
      console.log(m.changedDuringBackup.length ? `⚠ ასლის დროს ბაზა შეიცვალა: ${m.changedDuringBackup.join(', ')}. ასლი snapshot-ის მომენტს ასახავს.` : '✓ ასლის დროს ბაზა არ შეცვლილა');
      console.log(`წყაროზე შესრულებული ბრძანებები: ${m.sourceCommands.join(', ')}`);
      return report(await verify(dir));
    } finally {
      await client.close();
    }
  };
  run().catch((err) => {
    console.error(`შეცდომა: ${String(err.message).replace(/\/\/[^@/\s]*@/g, '//***@')}`);
    process.exitCode = 1;
  });
}

module.exports = { backup, restore, verify, insideGit };
