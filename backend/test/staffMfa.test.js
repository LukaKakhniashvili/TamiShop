const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');
const { SECRET, otp } = h;
const mfa = require('../services/staffMfa');
const { run: resetCli } = require('../utils/resetStaffMfa');

const PASSWORD = 'Passw0rd1';
const DAY = 24 * 3600e3;
const CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';
const FIREFOX = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:140.0) Gecko/20100101 Firefox/140.0';
let admin;
before(async () => {
  await h.start();
  admin = await h.makeStaff();
});
after(h.stop);

const as = (token) => ({ token });
const login = (email, headers = {}, password = PASSWORD) => h.post('admin-auth-login', { email, password }, { headers: { 'User-Agent': CHROME, ...headers } });
const challengeFor = async (staff, headers) => (await login(staff.user.email, headers)).data.mfa.challenge;
const verify = (challenge, code, extra = {}, headers = {}) => h.post('admin-auth-mfa-verify', { challenge, code, ...extra }, { headers: { 'User-Agent': CHROME, ...headers } });
const fresh = (staff) => h.StaffUser.updateOne({ _id: staff.user._id }, { $set: { mfaLastCounter: 0 }, $unset: { mfaThrottle: 1 } });
const wrong = () => (otp() === '000000' ? '000001' : [otp(SECRET, -1), otp(SECRET, 1)].includes('000000') ? '999999' : '000000');
const emailCode = (email) => /კოდი: (\d{6})/.exec(h.emails.findLast((m) => m.includes(`To: ${email}`)))[1];
const private_ = '+mfaSecretEncrypted +mfaLastCounter +mfaRecoveryCodeHashes +mfaEnrollmentCode +mfaThrottle';
/** პაროლი → კოდი → დამახსოვრება; აბრუნებს მოწყობილობის cookie-ს */
const remember = async (staff) => {
  await fresh(staff);
  const res = await verify(await challengeFor(staff), otp(), { rememberDevice: true });
  assert.equal(res.status, 200);
  return { cookie: { Cookie: res.headers.get('set-cookie').split(';')[0] }, setCookie: res.headers.get('set-cookie'), ...res.data };
};
const stepOf = async (staff, headers) => {
  const { data } = await login(staff.user.email, headers);
  return data.mfa?.step || (data.token && 'token');
};

test('გამოქვეყნებული ვექტორი (RFC 6238) და გასაღების ფორმატი', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1111111109000 });
  assert.equal(otp('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'), '081804');
  const key = process.env.STAFF_MFA_ENCRYPTION_KEY;
  for (const bad of ['', 'short', 'z'.repeat(64)]) {
    process.env.STAFF_MFA_ENCRYPTION_KEY = bad;
    assert.equal(mfa.isConfigured(), false);
  }
  process.env.STAFF_MFA_ENCRYPTION_KEY = Buffer.from(key, 'hex').toString('base64');
  assert.equal(mfa.isConfigured(), true);
  const sealed = mfa.encrypt('a', SECRET);
  process.env.STAFF_MFA_ENCRYPTION_KEY = key;
  assert.equal(mfa.decrypt('a', sealed), SECRET);
  assert.throws(() => mfa.decrypt('b', sealed)); // სხვა ანგარიშში გადატანილი ჩანაწერი
});

test('პირველი შესვლა: პაროლი საკმარისი არ არის; ვინაობა, QR, პირველი კოდი, აღდგენის კოდები', async () => {
  const user = await h.StaffUser.create({ firstName: 'ნია', email: 'nia@example.com', password: PASSWORD, roleId: await h.roleId('manager') });
  const { data, status } = await login(user.email);
  assert.deepEqual([status, data.token, data.staff, data.mfa.step, data.mfa.emailAvailable], [200, undefined, undefined, 'enroll', true]);
  const { challenge } = data.mfa;
  // შეზღუდული ტოკენი პანელში არ მოქმედებს
  assert.equal((await h.get('admin-auth-profile', as(challenge))).status, 401);
  assert.equal((await verify(challenge, '123456')).data.code, 'MFA_CHALLENGE_EXPIRED');
  assert.equal((await h.post('admin-auth-mfa-enable', { challenge, code: '123456' })).data.code, 'MFA_IDENTITY_REQUIRED');
  assert.equal((await h.post('admin-auth-mfa-setup', { challenge })).data.code, 'MFA_CODE_INVALID');
  assert.equal((await h.post('admin-auth-mfa-identity-send', { challenge })).status, 200);
  assert.equal((await h.post('admin-auth-mfa-identity-send', { challenge })).data.code, 'RESEND_COOLDOWN');
  const identityCode = emailCode(user.email);
  const setup = await h.post('admin-auth-mfa-setup', { challenge, identityCode });
  assert.equal(setup.status, 200);
  assert.match(setup.data.qr, /^data:image\/svg\+xml;base64,/);
  assert.deepEqual([setup.data.issuer, setup.data.account], ['Arigato', user.email]);
  const { secret } = setup.data;
  assert.equal((await h.post('admin-auth-mfa-setup', { challenge })).data.secret, secret); // გვერდზე დაბრუნება
  const raw = await h.StaffMfaChallenge.findOne({ staff: user._id }).lean();
  assert.equal(JSON.stringify(raw).includes(secret.replace(/ /g, '')) || JSON.stringify(raw).includes(challenge), false);
  assert.equal((await h.StaffUser.findById(user._id)).mfaEnabled, false);

  assert.equal((await h.post('admin-auth-mfa-enable', { challenge, code: otp(SECRET) })).data.code, 'MFA_CODE_INVALID');
  // პარალელური დადასტურება — მხოლოდ ერთი სრულდება
  const results = await Promise.all([0, 1, 2].map(() => h.post('admin-auth-mfa-enable', { challenge, code: otp(secret) })));
  const done = results.filter((r) => r.status === 200);
  assert.equal(done.length, 1);
  assert.equal(done[0].data.recoveryCodes.length, 10);
  assert.equal((await h.get('order-list', as(done[0].data.token))).status, 200);
  assert.equal(JSON.stringify(done[0].data.staff).includes('Hash') || JSON.stringify(done[0].data.staff).includes('Secret'), false);
  const saved = await h.StaffUser.findById(user._id).select(private_).lean();
  assert.equal(saved.mfaRecoveryCodeHashes.length, 10);
  for (const s of [secret.replace(/ /g, ''), ...done[0].data.recoveryCodes]) assert.equal(JSON.stringify(saved).includes(s), false);
  // იგივე კოდი შესვლისთვის აღარ გამოდგება; შემდეგი ინტერვალის კოდი — კი
  const next = (await login(user.email)).data.mfa;
  assert.equal(next.step, 'verify');
  assert.equal((await verify(next.challenge, otp(secret))).data.code, 'MFA_CODE_INVALID');
  assert.equal((await verify(next.challenge, otp(secret, 1))).status, 200);
  const actions = (await h.StaffAudit.find({ staff: user._id }).lean()).map((a) => a.action);
  for (const a of ['admin-auth-mfa-enroll-started', 'admin-auth-mfa-enable', 'admin-auth-mfa-failed', 'admin-auth-mfa-verify', 'admin-auth-login']) assert.ok(actions.includes(a), a);
});

test('ჩართული 2FA პაროლით ვერ ჩანაცვლდება: ადრე დაწყებული ეტაპიც უარყოფილია', async () => {
  const user = await h.StaffUser.create({ firstName: 'ა', email: 'race@example.com', password: PASSWORD, roleId: await h.roleId('manager') });
  const start = async () => {
    const { challenge } = (await login(user.email)).data.mfa;
    await h.post('admin-auth-mfa-identity-send', { challenge });
    return { challenge, secret: (await h.post('admin-auth-mfa-setup', { challenge, identityCode: emailCode(user.email) })).data.secret };
  };
  const [a, b] = [await start(), await start()];
  const saved = await h.StaffMfaChallenge.findOne({ _id: mfa.sha256(b.challenge) }).lean();
  assert.equal((await h.post('admin-auth-mfa-enable', { challenge: a.challenge, code: otp(a.secret) })).status, 200);
  await h.StaffMfaChallenge.collection.insertOne(saved); // თითქოს წაშლას გადაურჩა
  assert.equal((await h.post('admin-auth-mfa-enable', { challenge: b.challenge, code: otp(b.secret) })).data.code, 'MFA_CHALLENGE_EXPIRED');
  assert.equal((await login(user.email)).data.mfa.step, 'verify');
});

test('კოდი: ფორმატი, ვადა, საათის სხვაობა, განმეორება, მცდელობების ლიმიტი', async (t) => {
  const s = await h.makeStaff();
  let challenge = await challengeFor(s);
  assert.equal((await verify(challenge, wrong())).data.message, 'მითითებული კოდი არასწორია.');
  for (const bad of ['12345', 123456, { $gt: '' }]) assert.equal((await verify(challenge, bad)).status, 400);
  assert.equal((await verify(challenge, otp())).status, 200); // მე-5 მცდელობა ჯერ კიდევ მოქმედებს
  await fresh(s);

  for (const [offset, ok] of [[-1, true], [1, true], [-3, false], [3, false]]) {
    await fresh(s);
    assert.equal((await verify(await challengeFor(s), otp(SECRET, offset))).status, ok ? 200 : 400, String(offset));
  }
  await fresh(s);
  const same = await Promise.all([await challengeFor(s), await challengeFor(s), await challengeFor(s)].map((c) => verify(c, otp())));
  assert.equal(same.filter((r) => r.status === 200).length, 1); // ერთი კოდი პარალელურადაც ერთხელ

  await fresh(s);
  challenge = await challengeFor(s);
  for (let i = 0; i < 5; i++) assert.equal((await verify(challenge, wrong())).data.code, 'MFA_CODE_INVALID');
  assert.equal((await verify(challenge, otp())).data.code, 'MFA_CHALLENGE_EXPIRED');
  // ახალი შესვლა მთვლელს არ ანულებს: 10 მცდელობის შემდეგ ანგარიში დროებით იკეტება
  challenge = await challengeFor(s);
  for (let i = 0; i < 5; i++) await verify(challenge, wrong());
  challenge = await challengeFor(s);
  const lock = await verify(challenge, otp());
  assert.deepEqual([lock.status, lock.data.code], [429, 'MFA_LOCKED']);
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() + 16 * 60e3 });
  assert.equal((await verify(challenge, otp())).data.code, 'MFA_CHALLENGE_EXPIRED'); // ეტაპის ვადა 5 წუთია
  assert.equal((await verify(await challengeFor(s), otp())).status, 200);
});

test('ეტაპი ერთჯერადია; გამოგონილი challenge; გასაღების გარეშე შესვლა დაბლოკილია', async () => {
  const s = await h.makeStaff();
  const challenge = await challengeFor(s);
  assert.equal((await verify(challenge, otp())).status, 200);
  assert.equal((await verify(challenge, otp(SECRET, 1))).data.code, 'MFA_CHALLENGE_EXPIRED');
  for (const bad of ['x', '', null, { $ne: null }]) assert.equal((await verify(bad, otp())).data.code, 'MFA_CHALLENGE_EXPIRED');
  const key = process.env.STAFF_MFA_ENCRYPTION_KEY;
  delete process.env.STAFF_MFA_ENCRYPTION_KEY;
  assert.deepEqual([(await login(s.user.email)).status, (await login(s.user.email)).data.code], [503, 'MFA_UNAVAILABLE']);
  assert.equal((await h.get('product-list')).status, 200);
  process.env.STAFF_MFA_ENCRYPTION_KEY = key;
});

test('სესია 2FA-ს გარეშე (ძველი ვერსიის) აღარ მოქმედებს', async () => {
  const s = await h.makeStaff();
  assert.equal((await h.get('admin-auth-profile', as(s.token))).status, 200);
  await h.StaffSession.updateMany({ staff: s.user._id }, { $unset: { mfaVerifiedAt: 1 } });
  assert.equal((await h.get('admin-auth-profile', as(s.token))).status, 401);
});

test('აღდგენის კოდები: ერთჯერადი, განახლება პაროლითა და კოდით', async () => {
  const s = await h.makeStaff();
  const regenerate = (body) => h.post('admin-auth-mfa-recovery-codes', body, as(s.token));
  assert.equal((await regenerate({ password: 'bad', code: otp() })).data.code, 'PASSWORD_INVALID');
  assert.equal((await regenerate({ password: PASSWORD, code: wrong() })).data.code, 'MFA_CODE_INVALID');
  const { recoveryCodes } = (await regenerate({ password: PASSWORD, code: otp() })).data;
  assert.equal(new Set(recoveryCodes).size, 10);
  const recover = async (recoveryCode) => h.post('admin-auth-mfa-recovery', { challenge: await challengeFor(s), recoveryCode, rememberDevice: true });
  assert.equal((await recover('AAAAA-AAAAA')).status, 400);
  const parallel = await Promise.all([recover(recoveryCodes[0]), recover(recoveryCodes[0].toLowerCase())]);
  assert.deepEqual(parallel.map((r) => r.status).sort(), [200, 400]);
  const ok = parallel.find((r) => r.status === 200);
  assert.deepEqual([ok.data.recoveryCodesLeft, ok.headers.get('set-cookie')], [9, null]);
  await fresh(s);
  const second = (await regenerate({ password: PASSWORD, code: otp() })).data.recoveryCodes;
  assert.equal((await recover(recoveryCodes[1])).status, 400);
  assert.equal((await recover(second[0])).status, 200);
});

test('სანდო მოწყობილობა: ნაგულისხმევად არ იქმნება; 30 დღე კოდის გარეშე, შემდეგ ისევ კოდი', async (t) => {
  const s = await h.makeStaff();
  assert.equal((await verify(await challengeFor(s), otp())).headers.get('set-cookie'), null);
  const start = Date.now();
  const d = await remember(s);
  assert.match(d.setCookie, /^arigato_device_[0-9a-f]{12}=[\w-]{43}; Path=\/api; Expires=[^;]+; HttpOnly; SameSite=Strict$/);
  const raw = await h.StaffTrustedDevice.findOne({ staff: s.user._id }).lean();
  assert.equal(JSON.stringify(raw).includes(d.cookie.Cookie.split('=')[1]), false);
  assert.ok(Math.abs(raw.expiresAt - start - 30 * DAY) < 5000);

  assert.equal(await stepOf(s, d.cookie), 'token'); // მეორე შესვლა — მხოლოდ პაროლი
  assert.equal((await login(s.user.email, d.cookie, 'Wrong0ne')).status, 401); // პაროლი მაინც სავალდებულოა
  assert.equal(await stepOf(s), 'verify'); // სხვა ბრაუზერი
  assert.equal(await stepOf(s, { ...d.cookie, 'User-Agent': FIREFOX }), 'verify'); // გადატანილი cookie
  assert.equal(await stepOf(s, { Cookie: d.cookie.Cookie.slice(0, -3) + 'AAA' }), 'verify');
  const other = await h.makeStaff();
  assert.equal(await stepOf(other, d.cookie), 'verify'); // სხვა თანამშრომელი

  // ჩვეულებრივი გასვლა მოწყობილობას ტოვებს
  await h.post('admin-auth-logout', {}, { token: d.token, headers: d.cookie });
  assert.equal(await stepOf(s, d.cookie), 'token');

  t.mock.timers.enable({ apis: ['Date'], now: start + 29 * DAY });
  assert.equal(await stepOf(s, d.cookie), 'token');
  assert.equal((await h.StaffTrustedDevice.findById(raw._id)).expiresAt.getTime(), raw.expiresAt.getTime()); // ვადა არ გრძელდება
  t.mock.timers.setTime(start + 30 * DAY + 60e3);
  assert.equal(await stepOf(s, d.cookie), 'verify');
});

test('მოწყობილობების მართვა: სია, გაუქმება, სხვისი მოწყობილობა, დავიწყება გასვლისას', async () => {
  const s = await h.makeStaff();
  const [a, b] = [await remember(s), await remember(s)];
  const list = (await h.get('admin-auth-device-list', { token: a.token, headers: a.cookie })).data;
  assert.deepEqual([list.devices.length, list.devices.filter((d) => d.current).map((d) => d._id), list.devices[0].deviceName], [2, [a.trustedDeviceId], 'Chrome · Windows']);
  assert.equal(JSON.stringify(list).includes('tokenHash'), false);
  assert.equal((await h.del(`admin-auth-device-revoke/${a.trustedDeviceId}`, as(admin.token))).status, 404);
  assert.equal(await stepOf(s, a.cookie), 'token');
  assert.equal((await h.del(`admin-auth-device-revoke/${a.trustedDeviceId}`, as(a.token))).status, 200);
  assert.equal((await h.del(`admin-auth-device-revoke/${a.trustedDeviceId}`, as(a.token))).status, 404);
  assert.deepEqual([await stepOf(s, a.cookie), await stepOf(s, b.cookie)], ['verify', 'token']);
  const c = await remember(s);
  assert.equal((await h.post('admin-auth-logout', { forgetDevice: true }, { token: c.token, headers: c.cookie })).status, 200);
  assert.equal(await stepOf(s, c.cookie), 'verify');
  assert.equal((await h.del('admin-auth-device-revoke-all', as(a.token))).data.revoked, 1);
  assert.equal(await stepOf(s, b.cookie), 'verify');
});

test('სანდო მოწყობილობა უქმდება: პაროლის შეცვლა, განახლება, დეაქტივაცია; ბევრი არასწორი პაროლი კოდს აბრუნებს', async () => {
  const s = await h.makeStaff();
  const path = (action) => `admin-user-${action}/${s.user._id}`;
  let d = await remember(s);
  assert.equal((await h.post('admin-auth-password-change', { currentPassword: PASSWORD, newPassword: 'Changed0ne' }, as(d.token))).status, 200);
  assert.equal((await h.get('admin-auth-profile', as(d.token))).status, 200);
  assert.equal((await login(s.user.email, d.cookie, 'Changed0ne')).data.mfa.step, 'verify');
  const stepUp = { password: PASSWORD };
  const { temporaryPassword } = (await h.post(path('password-reset'), { stepUp }, as(admin.token))).data;
  assert.equal((await login(s.user.email, d.cookie, temporaryPassword)).data.mfa.step, 'verify');

  await h.StaffUser.findById(s.user._id).then((u) => Object.assign(u, { password: PASSWORD, mustChangePassword: false }).save());
  d = await remember(s);
  await h.put(path('status-update'), { isActive: false, stepUp }, as(admin.token));
  assert.equal((await login(s.user.email, d.cookie)).status, 403);
  await h.put(path('status-update'), { isActive: true, stepUp }, as(admin.token));
  assert.equal(await stepOf(s, d.cookie), 'verify');

  const target = await h.makeStaff();
  d = await remember(target);
  for (let i = 0; i < 5; i++) await login(target.user.email, {}, 'Wrong0ne');
  assert.equal(await stepOf(target, d.cookie), 'verify');
});

test('authenticator-ის შეცვლა: პაროლი და კოდი; ძველი მოქმედებს დადასტურებამდე', async () => {
  const s = await h.makeStaff();
  const d = await remember(s);
  await fresh(s);
  assert.equal((await h.post('admin-auth-mfa-replace', { password: PASSWORD }, as(d.token))).data.level, 'password_mfa');
  assert.equal((await h.post('admin-auth-mfa-replace', { password: PASSWORD, code: otp() })).status, 401);
  const { challenge } = (await h.post('admin-auth-mfa-replace', { password: PASSWORD, code: otp() }, as(d.token))).data;
  const { secret } = (await h.post('admin-auth-mfa-setup', { challenge })).data;
  assert.equal(await stepOf(s, d.cookie), 'token');
  const { data } = await h.post('admin-auth-mfa-enable', { challenge, code: otp(secret) });
  assert.equal((await h.get('admin-auth-profile', as(data.token))).status, 200);
  assert.equal((await h.get('admin-auth-profile', as(d.token))).status, 401);
  assert.equal(await stepOf(s, d.cookie), 'verify');
  await fresh(s);
  assert.equal((await verify(await challengeFor(s), otp(SECRET))).status, 400);
  assert.equal((await verify(await challengeFor(s), otp(secret))).status, 200);
});

test('ადმინისტრატორის განულება: უფლება, ხელახალი დადასტურება, მიზეზი, აუდიტი, ხელახალი ჩართვა', async () => {
  const s = await h.makeStaff({ role: 'manager' });
  const d = await remember(s);
  const reset = (body, token = admin.token, id = s.user._id) => h.post(`admin-user-mfa-reset/${id}`, body, as(token));
  const reason = 'ტელეფონი დაიკარგა';
  await fresh(admin);
  assert.equal((await reset({ reason, password: PASSWORD, code: otp() }, d.token, admin.user._id)).status, 403);
  assert.equal((await reset({ reason, password: PASSWORD, code: otp() }, admin.token, admin.user._id)).data.code, 'OWN_ACCOUNT');
  assert.equal((await reset({ password: PASSWORD, code: otp() })).status, 400);
  assert.equal((await reset({ reason, password: 'bad', code: otp() })).data.code, 'PASSWORD_INVALID');
  assert.equal((await reset({ reason, password: PASSWORD, code: wrong() })).data.code, 'MFA_CODE_INVALID');
  assert.equal((await h.StaffUser.findById(s.user._id)).mfaEnabled, true);
  const { status, data } = await reset({ reason, password: PASSWORD, code: otp() });
  assert.equal(status, 200);
  assert.equal((await h.get('admin-auth-profile', as(d.token))).status, 401);
  const { mfa: step } = (await login(s.user.email, d.cookie)).data;
  assert.equal(step.step, 'enroll');
  const saved = await h.StaffUser.findById(s.user._id).select(private_).lean();
  assert.deepEqual([saved.mfaSecretEncrypted, saved.mfaRecoveryCodeHashes, JSON.stringify(saved).includes(data.enrollmentCode)], [undefined, undefined, false]);
  const { secret } = (await h.post('admin-auth-mfa-setup', { challenge: step.challenge, identityCode: data.enrollmentCode.toLowerCase() })).data;
  assert.equal((await h.post('admin-auth-mfa-enable', { challenge: step.challenge, code: otp(secret) })).status, 200);
  assert.equal((await h.StaffUser.findById(s.user._id).select(private_).lean()).mfaEnrollmentCode, undefined); // ერთჯერადია
  const audit = await h.waitFor(async () => {
    const list = await h.StaffAudit.find({ target: String(s.user._id), action: /^admin-user-mfa-reset/ }).lean();
    return list.some((a) => a.action === 'admin-user-mfa-reset') && list;
  });
  assert.ok(audit.some((a) => a.action === 'admin-user-mfa-reset-requested') && audit.every((a) => a.details === reason));
  const everything = JSON.stringify(await h.StaffAudit.find().lean());
  for (const x of [data.enrollmentCode, secret, PASSWORD, d.token]) assert.equal(everything.includes(x), false);
});

test('ადმინის კოდის ვადა; production-ში SMTP-ის გარეშე წერილი უარყოფილია', async (t) => {
  const s = await h.makeStaff();
  const { enrollmentCode } = await mfa.reset(s.user._id);
  process.env.NODE_ENV = 'production';
  const { mfa: step } = (await login(s.user.email)).data;
  const count = h.emails.length;
  const send = await h.post('admin-auth-mfa-identity-send', { challenge: step.challenge });
  process.env.NODE_ENV = 'test';
  assert.deepEqual([step.emailAvailable, send.data.code, h.emails.length], [false, 'EMAIL_UNAVAILABLE', count]);
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() + 25 * 3600e3 });
  const { challenge } = (await login(s.user.email)).data.mfa;
  assert.equal((await h.post('admin-auth-mfa-setup', { challenge, identityCode: enrollmentCode })).data.code, 'MFA_CODE_INVALID');
});

test('ბრძანება ბოლო ადმინისტრატორისთვის: dry-run, ბაზის დადასტურება, განულება', async () => {
  const s = await h.makeStaff();
  const args = [`--email=${s.user.email}`, '--reason=დაკარგული ტელეფონი'];
  await assert.rejects(resetCli(args.slice(0, 1)));
  assert.deepEqual(await resetCli(args), { applied: false, role: 'admin', mfaEnabled: true });
  await assert.rejects(resetCli([...args, '--apply']), /დაადასტურეთ/);
  assert.equal(await stepOf(s), 'verify');
  const r = await resetCli([...args, '--apply', '--confirm-db=shop']);
  assert.match(r.enrollmentCode, /^[A-Z2-9]{4}(-[A-Z2-9]{4}){2}$/);
  assert.equal(await stepOf(s), 'enroll');
  assert.equal((await h.StaffAudit.find({ target: String(s.user._id), action: /mfa-reset/ })).length, 2);
});

test('სხვა საიტიდან გამოძახება და ლიმიტი', async () => {
  const s = await h.makeStaff();
  assert.equal((await login(s.user.email, { Origin: 'http://evil.test' })).data.code, 'ORIGIN_FORBIDDEN');
  assert.equal((await login(s.user.email, { Origin: 'http://localhost:5174' })).status, 200);
  process.env.TEST_RATE_LIMITS = 'true';
  const r = await Promise.all(Array.from({ length: 32 }, () => verify('x', '000000')));
  delete process.env.TEST_RATE_LIMITS;
  assert.equal(r.filter((x) => x.status === 429).length, 2);
});
