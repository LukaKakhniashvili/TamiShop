const { test, before, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const h = require('./helpers');
const { customerGate, adminGate, sharedGate } = require('../middleware/accessGate');
const router = require('../routes/apiRoutes');
const { generateCode, hashAccessCode } = require('../utils/securityKeys');

const CODE = 'Test-Code-2026';
const HASH = bcrypt.hashSync(CODE, 10);
const GATE_ENV = ['CUSTOMER_ACCESS_GATE_ENABLED', 'ADMIN_ACCESS_GATE_ENABLED', 'APP_ACCESS_CODE_HASH', 'ACCESS_GATE_SESSION_TTL_HOURS', 'TEST_RATE_LIMITS'];
const env = (customer, admin, hash = HASH) => Object.assign(process.env, { CUSTOMER_ACCESS_GATE_ENABLED: String(customer), ADMIN_ACCESS_GATE_ENABLED: String(admin), APP_ACCESS_CODE_HASH: hash });
let staff, product;
before(async () => {
  await h.start();
  staff = await h.makeStaff();
  product = await h.makeProduct({ category: (await h.makeCategory())._id });
});
after(h.stop);
afterEach(() => GATE_ENV.forEach((k) => delete process.env[k]));

const verify = (app, code = CODE, headers = {}) => h.post('access-gate-verify', { app, code }, { headers });
const cookieOf = (res) => (res.headers.get('set-cookie') || '').split(';')[0];
const pass = async (app) => ({ Cookie: cookieOf(await verify(app)) });
const code = async (method, path, opts) => {
  const r = await h.call(method, path, opts);
  return r.data?.code || r.status;
};

test('ყველა endpoint-ს აქვს წვდომის კოდის შემოწმება, აშკარად ღიების გარდა', async () => {
  const open = [];
  env(true, true);
  for (const { route } of router.stack.filter((l) => l.route)) {
    const first = route.stack[0].handle;
    if (![customerGate, adminGate, sharedGate].includes(first)) {
      open.push(route.path);
      continue;
    }
    if (/admin/.test(route.path)) assert.equal(first, adminGate, route.path);
    const method = route.stack[0].method.toUpperCase();
    assert.equal(await code(method, `/api${route.path.replace(/:\w+/g, '507f1f77bcf86cd799439011')}`, { body: method === 'GET' ? undefined : {} }), 'ACCESS_GATE_REQUIRED', route.path);
  }
  assert.deepEqual(open, ['/access-gate-status', '/access-gate-verify', '/access-gate-logout', '/image/:id']);
  for (const path of ['products', 'categories', 'auth/me', 'orders/my', 'payments/507f1f77bcf86cd799439011/status']) assert.equal(await code('GET', path), 'ACCESS_GATE_REQUIRED', path);
  // საჭირო ინტეგრაციები ღიაა: health და ბანკის შეტყობინება (ხელმოწერას თავად ამოწმებს)
  assert.equal((await h.get('health')).status, 200);
  assert.notEqual(await code('POST', 'payments/callback/bog', { body: {} }), 'ACCESS_GATE_REQUIRED');
});

test('პანელი მაღაზიის endpoint-ს არ იძახებს და მაღაზია - პანელისას: მათ სხვადასხვა კოდი აქვთ', () => {
  const gates = new Map(); // endpoint-ის სახელი პარამეტრების გარეშე → კოდის შემოწმებები
  for (const { route } of router.stack.filter((l) => l.route)) {
    const name = route.path.split('/')[1];
    gates.set(name, [...(gates.get(name) || []), route.stack[0].handle]);
  }
  const files = (dir) => fs.readdirSync(dir, { recursive: true }).filter((f) => /\.jsx?$/.test(f)).map((f) => path.join(dir, f));
  for (const [app, foreign] of [['admin-frontend', customerGate], ['frontend', adminGate]]) {
    let known = 0;
    const wrong = [];
    for (const file of files(path.join(__dirname, '../..', app, 'src')))
      for (const [, name] of fs.readFileSync(file, 'utf8').matchAll(/['"`]\/([a-z]+(?:-[a-z]+)+)(?=[/?'"`$])/g)) {
        if (!gates.has(name)) continue; // გვერდის მისამართი
        known += 1;
        if (gates.get(name).every((gate) => gate === foreign)) wrong.push(`${path.basename(file)}: /${name}`);
      }
    assert.ok(known > 40, `${app}: ${known}`);
    assert.deepEqual(wrong, [], app);
  }
});

test('გამორთული; მხოლოდ მაღაზია; მხოლოდ პანელი; ორივე', async () => {
  const state = async (headers) => [await code('GET', 'product-list', { headers }), await code('GET', 'order-list', { token: staff.token, headers }), await code('POST', 'admin-auth-login', { body: { email: staff.user.email, password: 'Passw0rd1' }, headers })];
  const no = 'ACCESS_GATE_REQUIRED';
  assert.deepEqual((await h.get('access-gate-status?app=customer')).data, { enabled: false, granted: true });
  assert.deepEqual(await state(), [200, 200, 200]);
  env(true, false);
  assert.deepEqual(await state(), [no, 200, 200]);
  assert.deepEqual(await state(await pass('customer')), [200, 200, 200]);
  env(false, true);
  assert.deepEqual(await state(), [200, no, no]);
  assert.deepEqual(await state(await pass('admin')), [200, 200, 200]);
  env(true, true);
  assert.deepEqual(await state(), [no, no, no]);
  // ერთი აპლიკაციის წვდომა მეორეს არ ხსნის; მოთხოვნაში მითითებული აპლიკაცია ან Origin არაფერს ცვლის
  assert.deepEqual(await state({ ...(await pass('customer')), Origin: 'http://localhost:5174' }), [200, no, no]);
  assert.deepEqual(await state(await pass('admin')), [no, 200, 200]);
  assert.equal(await code('GET', 'product-list?app=admin', { headers: await pass('admin') }), no);
});

test('სწორი და არასწორი კოდი, cookie, სესიის აღდგენა და დახურვა', async () => {
  env(true, true);
  for (const bad of ['wrong', '', null, { $ne: '' }, `${CODE} `, 'x'.repeat(100)]) {
    const r = await verify('customer', bad);
    assert.deepEqual([r.status, r.data.message, r.headers.get('set-cookie')], [400, 'წვდომის კოდი არასწორია.', null]);
  }
  assert.equal((await verify('other')).status, 400);
  const ok = await verify('customer');
  assert.match(ok.headers.get('set-cookie'), /^arigato_gate_customer=[^;]+; Path=\/api; Expires=[^;]+; HttpOnly; SameSite=Strict$/);
  assert.equal(JSON.stringify(ok.data).includes(CODE) || cookieOf(ok).includes(HASH), false);
  assert.ok(Math.abs(new Date(ok.data.expiresAt) - Date.now() - 12 * 3600e3) < 5000);
  const headers = { Cookie: cookieOf(ok) };
  assert.equal((await h.get('access-gate-status?app=customer', { headers })).data.granted, true); // გვერდის განახლება
  assert.equal((await h.get('access-gate-status?app=admin', { headers })).data.granted, false);
  assert.match((await h.post('access-gate-logout', { app: 'customer' }, { headers })).headers.get('set-cookie'), /^arigato_gate_customer=;.*1970/);
  // ბრაუზერი, რომელიც cookie-ს არ ინახავს
  assert.equal((await h.get('product-list', { headers: { 'X-Access-Gate': ok.data.token } })).status, 200);
  // production: სხვადასხვა საიტი და ერთი საიტი
  process.env.NODE_ENV = 'production';
  const cross = (await verify('admin', CODE, { 'Sec-Fetch-Site': 'cross-site' })).headers.get('set-cookie');
  const same = (await verify('admin', CODE, { 'Sec-Fetch-Site': 'same-origin' })).headers.get('set-cookie');
  process.env.NODE_ENV = 'test';
  assert.match(cross, /HttpOnly; Secure; Partitioned; SameSite=None|HttpOnly; Secure; SameSite=None; Partitioned/);
  assert.match(same, /HttpOnly; Secure; SameSite=Strict/);
  assert.equal((await verify('customer', CODE, { Origin: 'http://evil.test' })).data.code, 'ORIGIN_FORBIDDEN');
});

test('ვადა, კოდის შეცვლა და ყალბი სესია', async (t) => {
  env(true, true);
  process.env.ACCESS_GATE_SESSION_TTL_HOURS = '2';
  const headers = await pass('customer');
  const list = () => code('GET', 'product-list', { headers });
  assert.equal(await list(), 200);
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() + 2 * 3600e3 + 1000 });
  assert.equal(await list(), 'ACCESS_GATE_REQUIRED');
  t.mock.timers.reset();
  assert.equal(await list(), 200);
  process.env.APP_ACCESS_CODE_HASH = bcrypt.hashSync('Another-Code-1', 10);
  assert.equal(await list(), 'ACCESS_GATE_REQUIRED');
  const forged = jwt.sign({}, process.env.JWT_SECRET, { audience: 'arigato-gate-customer' });
  assert.equal(await code('GET', 'product-list', { headers: { 'X-Access-Gate': forged } }), 'ACCESS_GATE_REQUIRED');
  // წვდომის სესია ანგარიშით შესვლას არ ცვლის
  assert.equal((await h.get('order-list', { headers: await (async () => ({ Cookie: cookieOf(await verify('admin', 'Another-Code-1')) }))() })).status, 401);
});

test('არასწორი კონფიგურაცია წვდომას ბლოკავს', async () => {
  for (const hash of ['', 'plain-code', bcrypt.hashSync(CODE, 4)]) {
    env(true, true, hash);
    for (const path of ['product-list', 'access-gate-status?app=customer', 'admin-user-list']) assert.deepEqual([(await h.get(path, { token: staff.token })).status, await code('GET', path)], [503, 'ACCESS_GATE_UNAVAILABLE'], path);
    assert.equal((await verify('customer')).data.code, 'ACCESS_GATE_UNAVAILABLE');
  }
  env('yes', 'TRUE'); // false-ის გარდა ნებისმიერი მნიშვნელობა ჩართულია
  assert.equal(await code('GET', 'product-list'), 'ACCESS_GATE_REQUIRED');
  assert.equal(await code('GET', 'order-list'), 'ACCESS_GATE_REQUIRED');
});

test('საერთო კატალოგი: პანელს მაღაზიის კოდი არ სჭირდება', async () => {
  const path = `product-by-ids?ids=${product._id}`;
  env(true, false);
  assert.equal(await code('GET', path), 'ACCESS_GATE_REQUIRED');
  assert.equal(await code('GET', path, { token: staff.token }), 200);
  env(true, true);
  assert.equal(await code('GET', path, { headers: await pass('admin') }), 200);
});

test('მცდელობები იზღუდება; კოდი ლოგში არ ხვდება', async () => {
  env(true, true);
  const lines = [];
  const original = console.error;
  console.error = (...a) => lines.push(a.join(' '));
  process.env.TEST_RATE_LIMITS = 'true';
  const results = [];
  for (let i = 0; i < 12; i++) results.push((await verify('customer', `secret-try-${i}`)).status);
  console.error = original;
  // ლიმიტი 10-ია; ორი მცდელობა production რეჟიმის ტესტმა უკვე გამოიყენა
  assert.deepEqual([results.filter((s) => s === 400).length, results.filter((s) => s === 429).length], [8, 4]);
  assert.equal(lines.join('').includes('secret-try'), false);
});

test('SEO: ჩართული კოდის დროს სერვერი შიგთავსს არ აჩვენებს', async () => {
  assert.match((await h.get('/robots.txt')).data, /Sitemap:/);
  assert.equal((await h.get('/sitemap.xml')).status, 200);
  env(true, false);
  assert.equal((await h.get('/robots.txt')).data, 'User-agent: *\nDisallow: /\n');
  assert.equal((await h.get('/sitemap.xml')).status, 404);
});

test('კოდის ჰეშის შექმნა', async () => {
  await assert.rejects(hashAccessCode('short'));
  await assert.rejects(hashAccessCode('ა'.repeat(30)));
  await assert.rejects(hashAccessCode(' padded-code'));
  const generated = generateCode();
  assert.match(generated, /^[A-Z2-9]{4}(-[A-Z2-9]{4}){2}$/);
  env(true, true, await hashAccessCode(generated));
  assert.equal((await verify('customer', generated)).status, 200);
});
