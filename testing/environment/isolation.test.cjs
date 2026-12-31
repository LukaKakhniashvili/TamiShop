/* The isolated environment must not reach any other database, whatever backend/.env contains. Needs no running environment. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { ROOT, DATABASE, isolatedEnv, guardDatabase } = require('./config.cjs');

const backend = require('node:module').createRequire(path.join(ROOT, 'backend/app.js'));

test('real settings from .env do not replace the isolated ones', () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'arigato-isolation-')), '.env');
  const names = [...fs.readFileSync(path.join(ROOT, 'backend/.env.example'), 'utf8').matchAll(/^#?\s*([A-Z][A-Z0-9_]*)=/gm)].map((m) => m[1]);
  fs.writeFileSync(file, names.map((n) => `${n}=real-value`).join('\n'));
  const env = isolatedEnv();
  backend('dotenv').config({ path: file, processEnv: env });
  fs.rmSync(path.dirname(file), { recursive: true });
  assert.ok(names.includes('MONGO_URI'));
  assert.deepEqual(
    Object.entries(env)
      .filter(([, v]) => v === 'real-value')
      .map(([k]) => k),
    [],
  );
  for (const name of ['MONGO_URI', 'RESEND_API_KEY', 'SMTP_PASS', 'BOG_CLIENT_SECRET', 'TBC_CLIENT_SECRET', 'GOOGLE_CLIENT_ID']) assert.equal(env[name], '');
});

test('every setting that the server reads is listed in .env.example', () => {
  const example = fs.readFileSync(path.join(ROOT, 'backend/.env.example'), 'utf8');
  const walk = (dir) =>
    fs
      .readdirSync(dir, { withFileTypes: true })
      .flatMap((e) =>
        ['node_modules', 'test'].includes(e.name) ? [] : e.isDirectory() ? walk(path.join(dir, e.name)) : e.name.endsWith('.js') ? [path.join(dir, e.name)] : [],
      );
  const used = new Set(
    walk(path.join(ROOT, 'backend')).flatMap((f) =>
      [...fs.readFileSync(f, 'utf8').matchAll(/(?:process\.env\.|(?:intEnv|isOn|envText)\(')([A-Z][A-Z0-9_]+)/g)].map((m) => m[1]),
    ),
  );
  assert.deepEqual(
    [...used].filter((n) => !n.startsWith('TEST_') && n !== 'RENDER_GIT_COMMIT' && !new RegExp(`^#?\\s*${n}=`, 'm').test(example)),
    [],
  );
});

test('only the temporary local database can be opened', async () => {
  const opened = [];
  const mongoose = { connect: async (uri) => opened.push(uri), createConnection: () => opened.push('second') };
  guardDatabase(mongoose);
  for (const uri of [
    'mongodb+srv://user:pass@cluster.example.net/shop',
    'mongodb://127.0.0.1:27017/shop',
    `mongodb://db.example.net:27017/${DATABASE}`,
    `mongodb://127.0.0.1:27017@db.example.net:27017/${DATABASE}`,
    undefined,
  ])
    await assert.rejects(mongoose.connect(uri), /only to its own temporary database/);
  assert.throws(() => mongoose.createConnection(), /only to its own temporary database/);
  await mongoose.connect(`mongodb://127.0.0.1:50000/${DATABASE}?replicaSet=testset`);
  assert.equal(opened.length, 1);
});
