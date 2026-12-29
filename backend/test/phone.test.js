const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');
const { PROVIDERS } = require('../services/sms');
const { line, orderBody } = h;

let product;
before(async () => {
  await h.start();
  product = await h.makeProduct({ category: (await h.makeCategory())._id, stockQuantity: 100 });
});
after(h.stop);
beforeEach(() => {
  process.env.OTP_TEST_MODE = 'true';
});

const PHONE = '599 11 22 33';
const SAVED = '+995599112233';
const send = (token, phone = PHONE) => h.post('phone-verification-send', { phone }, { token });
const verify = (token, body) => h.post('phone-verification-verify', { phone: PHONE, code: '000000', ...body }, { token });
const cooled = (user) => h.PhoneVerification.updateOne({ user: user._id }, { lastSentAt: new Date(Date.now() - 31000) });
const fresh = (user) => h.User.findById(user._id).lean();
const order = (token, extra) => h.post('order-create', orderBody([line(product)], extra), { token });

test('შეკვეთა: ანგარიშის გარეშე — 401; ტელეფონის გარეშე — უარი, მოთხოვნაში გამოგზავნილი ნომრითაც', async () => {
  for (const path of ['order-create', '/api/orders']) assert.equal((await h.post(path, orderBody([line(product)]))).status, 401);
  const { token } = await h.makeUser();
  const body = orderBody([line(product)]);
  body.customerInfo = { ...body.customerInfo, phone: '+995599000000' };
  body.user = body.userId = '507f1f77bcf86cd799439011';
  const r = await h.post('order-create', body, { token });
  assert.equal(r.status, 400);
  assert.equal(r.data.code, 'PHONE_VERIFICATION_REQUIRED');
  assert.ok(r.data.fields.phone);
});

test('პირველადი რეგისტრაცია: ნომერი ინახება კოდით; შემდეგი შეკვეთები დადასტურებას არ ითხოვს; ძველი შეკვეთა უცვლელია', async () => {
  const { user, token } = await h.makeUser();
  const sent = await send(token);
  assert.equal(sent.status, 200, JSON.stringify(sent.data));
  assert.doesNotMatch(JSON.stringify(sent.data), /000000|codeHash/);
  assert.equal((await h.PhoneVerification.findOne({ user: user._id })).purpose, 'register');
  assert.equal((await fresh(user)).phone, '');

  const ok = await verify(token, { requestId: sent.data.requestId });
  assert.equal(ok.status, 200, JSON.stringify(ok.data));
  assert.deepEqual([ok.data.user.phone, ok.data.user.phoneVerified, ok.data.user.password], [SAVED, true, undefined]);
  assert.ok((await fresh(user)).phoneVerifiedAt);
  // კოდი ერთჯერადია
  assert.equal((await verify(token, { requestId: sent.data.requestId })).status, 400);

  const spoofed = orderBody([line(product)]);
  spoofed.customerInfo = { ...spoofed.customerInfo, phone: '+995555555555' };
  const first = await h.post('order-create', spoofed, { token });
  assert.equal(first.status, 201);
  assert.equal(first.data.customerInfo.phone, SAVED);
  assert.equal(first.data.user, String(user._id));
  assert.equal((await fresh(user)).phone, SAVED);

  // შეცვლა პროფილიდან
  assert.equal((await send(token, '+995 599 112233')).data.code, 'PHONE_UNCHANGED');
  await cooled(user);
  const change = await send(token, '555 44 33 22');
  assert.equal(change.status, 200);
  assert.equal((await h.PhoneVerification.findOne({ user: user._id })).purpose, 'change');
  const bad = await verify(token, { requestId: change.data.requestId, phone: '555443322', code: '111111' });
  assert.deepEqual([bad.status, bad.data.code, (await fresh(user)).phone], [400, 'CODE_INVALID', SAVED]);
  assert.equal((await verify(token, { requestId: change.data.requestId, phone: '555443322' })).data.user.phone, '+995555443322');
  assert.equal((await order(token)).data.customerInfo.phone, '+995555443322');
  assert.equal((await h.get(`order-details/${first.data._id}`, { token })).data.customerInfo.phone, SAVED);
});

test('არსებული (ამ ფუნქციამდე შენახული) ნომერი ხელახლა დადასტურებას არ საჭიროებს', async () => {
  const { user, token } = await h.makeUser({ phone: '599123456' });
  await h.User.collection.updateOne({ _id: user._id }, { $unset: { phoneVerified: 1 } });
  assert.equal((await order(token)).data.customerInfo.phone, '599123456');
  assert.equal((await send(token, '+995599123456')).data.code, 'PHONE_UNCHANGED');
});

test('პროფილის საერთო endpoint ნომერს ვერ ცვლის; რეგისტრაცია დაუდასტურებელ ნომერს არ ინახავს', async () => {
  const { user, token } = await h.makeBuyer();
  for (const path of ['auth-profile-update', '/api/auth/me']) {
    const r = await h.put(path, { firstName: 'ანა', phone: '+995555000000', phoneVerified: true }, { token });
    assert.deepEqual([r.status, r.data.code], [400, 'PHONE_VERIFICATION_REQUIRED']);
  }
  assert.equal((await h.put('auth-profile-update', { firstName: 'ანა', phoneVerified: false }, { token })).status, 200);
  assert.deepEqual([(await fresh(user)).phone, (await fresh(user)).phoneVerified], ['+995599123456', true]);

  const email = 'fresh@example.com';
  await h.Otp.create({ email, codeHash: h.Otp.hashCode(email, '1234'), expiresAt: new Date(), lastSentAt: new Date(), verifiedAt: new Date(), purgeAt: new Date(Date.now() + 1e6) });
  const reg = await h.post('auth-register', { firstName: 'ანა', email, password: 'Passw0rd1', code: '1234', phone: '599123456' });
  assert.deepEqual([reg.status, reg.data.user.phone], [201, '']);
});

test('კოდი: ფორმატი, ვადა, მცდელობების ლიმიტი (პარალელურადაც), გაუქმება', async () => {
  const { user, token } = await h.makeUser();
  assert.equal((await send(token, '12345')).data.code, 'PHONE_INVALID');
  assert.equal((await send(token, { $gt: '' })).status, 400);
  const { requestId } = (await send(token)).data;
  for (const code of [0, '0', '00000', '0000000', 'abcdef']) assert.equal((await verify(token, { requestId, code })).data.code, 'CODE_FORMAT');
  const wrong = await Promise.all(Array.from({ length: 12 }, () => verify(token, { requestId, code: '123456' })));
  assert.equal(wrong.filter((r) => r.data.code === 'CODE_INVALID').length, 4);
  assert.equal((await verify(token, { requestId })).status, 429);
  assert.equal((await fresh(user)).phone, '');

  await cooled(user);
  const second = (await send(token)).data;
  await h.PhoneVerification.updateOne({ user: user._id }, { expiresAt: new Date(Date.now() - 1000) });
  assert.equal((await verify(token, { requestId: second.requestId })).data.code, 'CODE_EXPIRED');

  await cooled(user);
  const third = (await send(token)).data;
  await h.post('phone-verification-cancel', { requestId: third.requestId }, { token });
  assert.equal((await verify(token, { requestId: third.requestId })).data.code, 'CODE_NOT_FOUND');
  assert.equal((await send(token)).data.code, 'RESEND_COOLDOWN'); // გაუქმება ლოდინს არ ანულებს
  assert.equal((await fresh(user)).phone, '');
});

test('მოთხოვნა მიბმულია მომხმარებელსა და ნომერზე; ახალი ნომერი წინას აუქმებს', async () => {
  const [a, b] = [await h.makeUser(), await h.makeUser()];
  const one = (await send(a.token)).data;
  assert.equal((await verify(b.token, { requestId: one.requestId })).status, 400);
  assert.equal((await verify(a.token, { requestId: one.requestId, phone: '555000000' })).status, 400);
  await cooled(a.user);
  const two = (await send(a.token, '555000000')).data;
  assert.equal((await verify(a.token, { requestId: one.requestId })).status, 400);
  assert.equal((await verify(a.token, { requestId: two.requestId, phone: '555000000' })).status, 200);
  for (const path of ['send', 'verify', 'cancel']) assert.equal((await h.post(`phone-verification-${path}`, {})).status, 401);
});

test('გაგზავნის ლიმიტი: ლოდინი (პარალელურადაც) და საათობრივი მაქსიმუმი', async () => {
  const { user, token } = await h.makeUser();
  const burst = await Promise.all([1, 2, 3, 4].map(() => send(token)));
  assert.deepEqual(burst.map((r) => r.status).sort(), [200, 429, 429, 429]);
  const limited = burst.find((r) => r.status === 429);
  assert.ok(limited.data.resendAvailableInSeconds > 0 && limited.headers.get('retry-after'));
  for (let i = 0; i < 4; i++) {
    await cooled(user);
    assert.equal((await send(token)).status, 200);
  }
  await cooled(user);
  assert.equal((await send(token)).data.code, 'SEND_LIMIT');
  await h.PhoneVerification.updateOne({ user: user._id }, { windowStartedAt: new Date(Date.now() - 3601000) });
  assert.equal((await send(token)).status, 200);
});

test('სატესტო კოდი მხოლოდ OTP_TEST_MODE-ით და არასდროს production-ში; რეალური კოდი მხოლოდ SMS-ით', async () => {
  const { user, token } = await h.makeUser();
  delete process.env.OTP_TEST_MODE;
  assert.equal((await send(token)).status, 503);
  process.env.OTP_TEST_MODE = 'true';
  process.env.NODE_ENV = 'production';
  try {
    assert.equal((await send(token)).status, 503);
  } finally {
    process.env.NODE_ENV = 'test';
  }

  delete process.env.OTP_TEST_MODE;
  const messages = [];
  PROVIDERS.fake = { send: async (m) => messages.push(m) };
  process.env.SMS_PROVIDER = 'fake';
  try {
    const { data } = await send(token);
    assert.equal(messages[0].to, SAVED);
    const code = /\d{6}/.exec(messages[0].text)[0];
    assert.equal(JSON.stringify(data).includes(code), false);
    if (code !== '000000') assert.equal((await verify(token, { requestId: data.requestId })).data.code, 'CODE_INVALID');
    assert.equal((await verify(token, { requestId: data.requestId, code })).status, 200);
    assert.equal((await fresh(user)).phone, SAVED);
  } finally {
    delete PROVIDERS.fake;
    delete process.env.SMS_PROVIDER;
  }
});
