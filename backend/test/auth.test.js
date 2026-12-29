const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');
before(h.start);
after(h.stop);

const code = (email) => h.emails.findLast((m) => m.includes(`To: ${email}`) && m.includes('type=verification')).match(/(?<!\d)(\d{4})(?!\d)/g);

test('რეგისტრაცია ელ. ფოსტის კოდით, შესვლა და პროფილი', async () => {
  const email = 'new@example.com';
  assert.equal((await h.post('auth-verification-code-send', { email })).status, 200);
  let verified;
  for (const c of code(email)) if ((await h.post('auth-verification-code-verify', { email, code: c })).status === 200) { verified = c; break; }
  assert.ok(verified);
  const form = { firstName: 'ანა', email, password: 'Passw0rd1', code: verified };
  assert.equal((await h.post('auth-register', { ...form, password: 'weak' })).status, 400);
  const reg = await h.post('auth-register', form);
  assert.equal(reg.status, 201);
  assert.equal(reg.data.user.password, undefined);
  const login = await h.post('auth-login', { email: 'NEW@example.com', password: 'Passw0rd1' });
  assert.equal(login.status, 200);
  const me = await h.get('auth-profile', { token: login.data.token });
  assert.equal(me.data.email, email);
  assert.equal(me.data.hasPassword, true);
  assert.equal((await h.post('auth-login', { email, password: 'Wrong0000' })).status, 401);
});

test('კოდის გარეშე რეგისტრაცია და NoSQL ინექცია იბლოკება', async () => {
  assert.equal((await h.post('auth-register', { firstName: 'x', email: 'x@example.com', password: 'Passw0rd1', code: '1234' })).status, 400);
  assert.equal((await h.post('auth-login', { email: { $ne: null }, password: { $ne: null } })).status, 400);
});

test('პაროლის აღდგენა: ერთჯერადი ბმული, ძველი სესიები უქმდება, ანგარიშის არსებობა არ მჟღავნდება', async () => {
  const { user, token } = await h.makeUser();
  const known = await h.post('auth-password-forgot', { email: user.email });
  const unknown = await h.post('auth-password-forgot', { email: 'nobody@example.com' });
  assert.deepEqual(known.data, unknown.data);
  const mail = await h.waitFor(() => h.emails.findLast((m) => m.includes('type=password_reset') && m.includes(user.email)));
  assert.equal(h.emails.some((m) => m.includes('nobody@example.com')), false);
  const reset = mail.match(/reset-password\?token=([\w-]+)/)[1];
  assert.equal((await h.post('auth-password-reset', { token: reset, password: 'short' })).status, 400);
  await new Promise((r) => setTimeout(r, 1100)); // JWT iat წამებშია
  const done = await h.post('auth-password-reset', { token: reset, password: 'NewPassw0rd' });
  assert.equal(done.status, 200);
  assert.equal((await h.post('auth-password-reset', { token: reset, password: 'Another1234' })).status, 400);
  assert.equal((await h.get('auth-profile', { token })).status, 401);
  assert.equal((await h.get('auth-profile', { token: done.data.token })).status, 200);
  assert.equal((await h.post('auth-login', { email: user.email, password: 'Passw0rd1' })).status, 401);
  assert.equal((await h.post('auth-password-reset', { token: { $ne: 1 }, password: 'Another1234' })).status, 400);
});

test('პაროლის შეცვლა; Google-ის ანგარიში პაროლს პირველად აყენებს', async () => {
  const { token } = await h.makeUser();
  assert.equal((await h.put('auth-password-change', { currentPassword: 'bad', newPassword: 'NewPassw0rd' }, { token })).status, 400);
  assert.equal((await h.put('auth-password-change', { currentPassword: 'Passw0rd1', newPassword: 'NewPassw0rd' }, { token })).status, 200);
  const google = await h.makeUser({ googleId: 'g1', password: undefined });
  assert.equal((await h.post('auth-login', { email: google.user.email, password: 'Passw0rd1' })).status, 401);
  assert.equal((await h.get('auth-profile', { token: google.token })).data.hasPassword, false);
  assert.equal((await h.put('auth-password-change', { newPassword: 'NewPassw0rd' }, { token: google.token })).status, 200);
});

test('როლები: ადმინის endpoint-ები დაცულია', async () => {
  const user = await h.makeUser();
  const manager = await h.makeStaff({ role: 'manager' });
  const admin = await h.makeStaff({ role: 'admin' });
  const staffOnly = ['order-list', 'brand-admin-list', 'banner-admin-list', 'campaign-admin-list', 'promo-code-admin-list', 'bundle-admin-list', 'review-admin-list', 'store-settings-full'];
  for (const path of staffOnly) {
    assert.equal((await h.get(path)).status, 401, path);
    assert.equal((await h.get(path, { token: user.token })).status, 401, path);
    assert.equal((await h.get(path, { token: manager.token })).status, 200, path);
  }
  assert.equal((await h.get('customer-list', { token: manager.token })).status, 403);
  const users = await h.get('customer-list', { token: admin.token });
  assert.equal(users.status, 200);
  assert.doesNotMatch(JSON.stringify(users.data), /\$2[aby]\$|resetTokenHash/);
  assert.equal((await h.put('store-settings-update', {}, { token: manager.token })).status, 403);
  assert.equal((await h.put('auth-profile-update', { role: 'admin' }, { token: user.token })).status, 200);
  assert.equal((await h.User.findById(user.user._id)).role, 'customer');
});

test('შესვლის მცდელობები იზღუდება', async () => {
  process.env.TEST_RATE_LIMITS = 'true';
  try {
    const statuses = [];
    for (let i = 0; i < 12; i++) statuses.push((await h.post('auth-login', { email: 'brute@example.com', password: 'x' })).status);
    assert.equal(statuses.at(-1), 429);
  } finally {
    delete process.env.TEST_RATE_LIMITS;
  }
});
