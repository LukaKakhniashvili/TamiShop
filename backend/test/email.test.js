// პროვაიდერები ჩანაცვლებულია: fetch (Resend) და nodemailer-ის transporter (SMTP). რეალური წერილი არ იგზავნება.
const { test, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const nodemailer = require('nodemailer');

const smtp = { calls: [], error: null };
nodemailer.createTransport = () => ({
  sendMail: async (m) => {
    smtp.calls.push(m);
    if (smtp.error) throw smtp.error;
    return { messageId: '<smtp-1@mail.test>', response: '250 OK' };
  },
});

const h = require('./helpers');
const { sendEmail, canDeliver } = require('../services/email/mailer');
const { configErrors, warnEmailConfig } = require('../services/email/config');
const emailService = require('../services/email/emailService');
const { run: smoke } = require('../utils/sendTestEmail');

const KEY = 're_test_0123456789abcdef';
const OWNER = 'owner.secret@example.org';
const SETTINGS = ['NODE_ENV', 'EMAIL_PROVIDER', 'EMAIL_DELIVERY', 'EMAIL_REPLY_TO', 'RESEND_API_KEY', 'RESEND_FROM_EMAIL', 'RESEND_FROM_NAME', 'SMTP_HOST', 'SMTP_USER', 'SMTP_PASS'];
const original = Object.fromEntries(SETTINGS.map((k) => [k, process.env[k]]));
const setEnv = (values) => {
  for (const k of SETTINGS) {
    const v = k in values ? values[k] : k === 'NODE_ENV' ? 'test' : undefined;
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
};
const RESEND = { EMAIL_PROVIDER: 'resend', RESEND_API_KEY: KEY, RESEND_FROM_EMAIL: 'onboarding@resend.dev', RESEND_FROM_NAME: 'Arigato' };
const SMTP = { SMTP_HOST: 'smtp.test', SMTP_USER: 'shop@mail.test', SMTP_PASS: 'smtp-password-1' };

// ---- Resend-ის იმიტაცია; ტესტის საკუთარი სერვერი ჩვეულებრივ მუშაობს
const realFetch = globalThis.fetch;
let api;
const reply = (status, body) => async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
const accepted = reply(200, { id: '49a3999c-0ce1-4ea6-ab68-afcd6dc2e794' });
globalThis.fetch = async (url, options) => {
  if (String(url).startsWith('http://127.0.0.1:')) return realFetch(url, options);
  assert.equal(url, 'https://api.resend.com/emails');
  api.calls.push({ ...options, json: JSON.parse(options.body) });
  return api.respond(options);
};

// ---- ყველა ლოგი
const lines = [];
const methods = ['log', 'error', 'warn', 'info'];
const originals = Object.fromEntries(methods.map((m) => [m, console[m]]));
const logs = () => lines.join('\n');
const events = () => lines.filter((l) => l.startsWith('{"event":"email"')).map((l) => JSON.parse(l));

before(h.start);
after(async () => {
  globalThis.fetch = realFetch;
  await h.stop();
});
beforeEach(() => {
  api = { calls: [], respond: accepted };
  smtp.calls = [];
  smtp.error = null;
  lines.length = 0;
  for (const m of methods) console[m] = (...a) => lines.push(a.map((x) => (x instanceof Error ? `${x.stack} ${JSON.stringify(x)}` : String(x))).join(' '));
});
afterEach(() => {
  Object.assign(console, originals);
  setEnv(original);
});

const mail = (extra = {}) => ({ type: 'verification', to: 'nino@example.com', subject: 'თემა SUBJ-77', html: '<p>კოდი 4821</p>', ...extra });

test('პროვაიდერის არჩევა: ნაგულისხმევად SMTP, resend — მხოლოდ მითითებით', async () => {
  for (const EMAIL_PROVIDER of [undefined, '', 'smtp', ' SMTP ']) {
    setEnv({ ...SMTP, ...RESEND, EMAIL_PROVIDER });
    assert.deepEqual(await sendEmail(mail()), { sent: true, messageId: '<smtp-1@mail.test>' });
  }
  assert.deepEqual([smtp.calls.length, api.calls.length], [4, 0]);
  assert.deepEqual(smtp.calls[0].from, { name: 'Arigato', address: 'shop@mail.test' });

  setEnv({ ...RESEND, EMAIL_REPLY_TO: 'help@example.com' }); // SMTP საერთოდ არ არის მითითებული
  assert.deepEqual([canDeliver(), configErrors()], [true, []]);
  assert.deepEqual(await sendEmail(mail()), { sent: true, messageId: '49a3999c-0ce1-4ea6-ab68-afcd6dc2e794' });
  assert.deepEqual([smtp.calls.length, api.calls.length], [4, 1]);
  const [call] = api.calls;
  assert.deepEqual(call.json, { from: 'Arigato <onboarding@resend.dev>', to: ['nino@example.com'], subject: 'თემა SUBJ-77', html: '<p>კოდი 4821</p>', text: 'კოდი 4821', reply_to: 'help@example.com' });
  assert.deepEqual([call.method, call.redirect, call.headers.Authorization], ['POST', 'error', `Bearer ${KEY}`]);
  assert.ok(call.headers['User-Agent'] && call.signal);
});

test('არასრული ან არასწორი კონფიგურაცია: არაფერი იგზავნება და არაფერი იბეჭდება', async () => {
  const cases = [
    [{ ...SMTP, EMAIL_PROVIDER: 'sendgrid' }, /EMAIL_PROVIDER/],
    [{ ...SMTP, EMAIL_PROVIDER: 'constructor' }, /EMAIL_PROVIDER/],
    [{ ...SMTP, ...RESEND, RESEND_API_KEY: '' }, /RESEND_API_KEY/],
    [{ ...SMTP, ...RESEND, RESEND_API_KEY: 'bad key\r\nX: 1' }, /RESEND_API_KEY/],
    [{ ...SMTP, ...RESEND, RESEND_FROM_EMAIL: undefined }, /RESEND_FROM_EMAIL/],
    [{ ...SMTP, ...RESEND, RESEND_FROM_EMAIL: 'Arigato <a@b.ge>' }, /RESEND_FROM_EMAIL/],
    [{ EMAIL_PROVIDER: 'smtp' }, /SMTP_HOST, SMTP_USER, SMTP_PASS/],
    [{ NODE_ENV: 'production' }, /SMTP_HOST/],
    [{ NODE_ENV: 'production', ...RESEND, EMAIL_DELIVERY: 'log' }, /EMAIL_DELIVERY/],
    [{ NODE_ENV: 'production', ...SMTP, EMAIL_DELIVERY: 'log' }, /EMAIL_DELIVERY/],
  ];
  for (const [env, expected] of cases) {
    setEnv(env);
    assert.equal(canDeliver(), false);
    assert.deepEqual(await sendEmail(mail()), { sent: false, error: 'EMAIL_NOT_CONFIGURED' });
    warnEmailConfig();
    assert.match(lines.at(-1), expected);
  }
  assert.deepEqual([smtp.calls.length, api.calls.length], [0, 0]);
  assert.doesNotMatch(logs(), /4821|SUBJ-77|MOCK EMAIL|bad key|nino@|smtp-password/);
});

test('კონსოლის რეჟიმი მხოლოდ development/test-ზეა', async () => {
  for (const env of [{ EMAIL_DELIVERY: 'log', ...RESEND }, { NODE_ENV: 'development' }]) {
    setEnv(env);
    assert.deepEqual(await sendEmail(mail()), { sent: false, mock: true });
    assert.match(lines.at(-1), /MOCK EMAIL/);
  }
  assert.equal(api.calls.length, 0);
});

test('Resend-ის უარი: კოდი სწორია, ერთი მცდელობა, SMTP-ზე გადართვა და საიდუმლოს გაჟონვა არ ხდება', async () => {
  const testing = `You can only send testing emails to your own email address (${OWNER}). To send emails to other recipients, please verify a domain at resend.com/domains, and change the \`from\` address to an email using this domain.`;
  const cases = [
    [400, { name: 'validation_error', message: 'API key is invalid' }, 'EMAIL_AUTH_FAILED'],
    [401, { name: 'validation_error', message: 'API key is invalid' }, 'EMAIL_AUTH_FAILED'],
    [401, { name: 'missing_api_key', message: 'Missing API Key' }, 'EMAIL_AUTH_FAILED'],
    [403, { name: 'suspended_api_key', message: 'This API key is suspended' }, 'EMAIL_AUTH_FAILED'],
    [403, { name: 'validation_error', message: testing }, 'EMAIL_RECIPIENT_RESTRICTED'],
    [403, { name: 'validation_error', message: 'The `shop.ge` domain is not verified. Please, add and verify your domain.' }, 'EMAIL_DOMAIN_NOT_VERIFIED'],
    [422, { name: 'invalid_from_address', message: 'Invalid `from` field.' }, 'EMAIL_SENDER_REJECTED'],
    [422, { name: 'validation_error', message: 'Invalid `to` field.' }, 'EMAIL_RECIPIENT_INVALID'],
    [429, { name: 'rate_limit_exceeded', message: 'Too many requests.' }, 'EMAIL_RATE_LIMITED'],
    [429, { name: 'daily_quota_exceeded', message: 'You have exceeded your daily email sending quota.' }, 'EMAIL_QUOTA_EXCEEDED'],
    [429, { name: 'monthly_quota_exceeded', message: 'You have exceeded your monthly email sending quota.' }, 'EMAIL_QUOTA_EXCEEDED'],
    [409, { name: 'invalid_idempotent_request', message: 'modified' }, 'EMAIL_PROVIDER_ERROR'],
    [500, { name: 'application_error', message: 'unexpected' }, 'EMAIL_PROVIDER_ERROR'],
    [502, '<html>nino@example.com 4821</html>', 'EMAIL_PROVIDER_ERROR'],
    [200, {}, 'EMAIL_PROVIDER_ERROR'], // იდენტიფიკატორის გარეშე წარმატებად არ ითვლება
    [403, { name: `x ${KEY} ${OWNER}`, message: '' }, 'EMAIL_PROVIDER_ERROR'],
  ];
  setEnv({ ...SMTP, ...RESEND });
  for (const [status, body, error] of cases) {
    api.respond = reply(status, body);
    const before_ = api.calls.length;
    assert.deepEqual(await sendEmail(mail()), { sent: false, error }, `${status} ${JSON.stringify(body)}`);
    assert.equal(api.calls.length, before_ + 1);
    assert.deepEqual([events().at(-1).result, events().at(-1).code], ['failed', error]);
  }
  assert.equal(smtp.calls.length, 0);
  assert.equal(events()[4].providerCode, '403:validation_error');
  for (const secret of [KEY, OWNER, 'nino@', '4821', 'SUBJ-77', 'Bearer', 'smtp-password']) assert.equal(logs().includes(secret), false, secret);
});

test('ქსელის შეცდომა და ვადის გასვლა; ლოგის ველები', async (t) => {
  setEnv({ ...SMTP, ...RESEND });
  api.respond = async () => {
    throw Object.assign(new TypeError(`fetch failed ${KEY}`), { cause: { code: 'ENOTFOUND' } });
  };
  assert.deepEqual(await sendEmail(mail()), { sent: false, error: 'EMAIL_NETWORK_ERROR' });
  // სერვერი არ პასუხობს: მოთხოვნას რეალური AbortSignal წყვეტს
  const timeout = AbortSignal.timeout;
  t.mock.method(AbortSignal, 'timeout', (ms) => {
    assert.ok(ms > 0 && ms <= 15000);
    return timeout.call(AbortSignal, 30);
  });
  const keepAlive = setTimeout(() => {}, 5000);
  api.respond = ({ signal }) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)));
  assert.deepEqual(await sendEmail(mail()), { sent: false, error: 'EMAIL_TIMEOUT' });
  clearTimeout(keepAlive);
  assert.deepEqual([api.calls.length, smtp.calls.length], [2, 0]);

  api.respond = accepted;
  await sendEmail(mail());
  const { at, ...ok } = events().at(-1);
  assert.ok(Date.parse(at));
  assert.deepEqual(ok, { event: 'email', type: 'verification', provider: 'resend', to: '*@example.com', result: 'accepted', messageId: '49a3999c-0ce1-4ea6-ab68-afcd6dc2e794' });
  assert.equal(logs().includes(KEY), false);
});

test('SMTP-ის შეცდომები: ერთი მცდელობა, Resend-ზე გადართვის გარეშე, ტექსტი ლოგში არ ხვდება', async () => {
  setEnv({ ...SMTP, ...RESEND, EMAIL_PROVIDER: 'smtp' });
  for (const [code, responseCode, error] of [['ETIMEDOUT', undefined, 'EMAIL_TIMEOUT'], ['EAUTH', 535, 'EMAIL_AUTH_FAILED'], ['ESOCKET', undefined, 'EMAIL_NETWORK_ERROR'], ['EENVELOPE', 550, 'EMAIL_RECIPIENT_INVALID'], [undefined, undefined, 'EMAIL_PROVIDER_ERROR']]) {
    smtp.error = Object.assign(new Error('nino@example.com smtp-password-1'), { code, responseCode });
    assert.deepEqual(await sendEmail(mail()), { sent: false, error });
  }
  assert.deepEqual([smtp.calls.length, api.calls.length], [5, 0]);
  assert.doesNotMatch(logs(), /nino@|smtp-password|4821/);
});

test('მიმღები ზუსტად ერთი მისამართია', async () => {
  setEnv(RESEND);
  for (const to of ['a@b.ge,c@d.ge', 'X <a@b.ge>', 'x,a@b.ge', 'a@b.ge\r\nBcc: c@d.ge', ['a@b.ge'], '', undefined]) {
    assert.equal((await sendEmail(mail({ to }))).error, 'EMAIL_RECIPIENT_INVALID');
  }
  assert.equal(api.calls.length, 0);
});

test('რეგისტრაცია: უარის შემდეგ 502 და კოდი უქმდება; წარმატებისას კოდი მუშაობს და პასუხში არ ბრუნდება', async () => {
  setEnv(RESEND);
  const email = 'resend-new@example.com';
  api.respond = reply(403, { name: 'validation_error', message: `You can only send testing emails to your own email address (${OWNER}).` });
  const failed = await h.post('auth-verification-code-send', { email });
  assert.deepEqual([failed.status, failed.data.code], [502, 'EMAIL_FAILED']);
  assert.equal(JSON.stringify(failed.data).includes(OWNER), false);
  assert.equal(await h.Otp.countDocuments({ email }), 0);

  api.respond = accepted;
  const sent = await h.post('auth-verification-code-send', { email });
  assert.equal(sent.status, 200);
  assert.equal((await h.post('auth-verification-code-send', { email })).data.code, 'RESEND_COOLDOWN');
  assert.equal(api.calls.length, 2); // ლოდინის დროს მეორე წერილი არ იგზავნება
  assert.deepEqual(api.calls[1].json.to, [email]);
  const code = /^ {4}(\d{4})$/m.exec(api.calls[1].json.text)[1];
  assert.equal(JSON.stringify(sent.data).includes(code), false);
  assert.equal((await h.post('auth-verification-code-verify', { email, code: code === '1111' ? '2222' : '1111' })).data.code, 'CODE_INVALID');
  assert.equal((await h.post('auth-verification-code-verify', { email, code })).status, 200);
  assert.equal(logs().includes(email) || logs().includes(OWNER), false);
});

test('პაროლის აღდგენა: უარი პასუხში არ ჩანს, ძველი პაროლი მუშაობს; ბმული ერთჯერადია და ლოგში არ ხვდება', async () => {
  setEnv(RESEND);
  const { user } = await h.makeUser();
  api.respond = reply(500, { name: 'application_error', message: 'x' });
  const known = await h.post('auth-password-forgot', { email: user.email });
  const unknown = await h.post('auth-password-forgot', { email: 'nobody@example.com' });
  assert.deepEqual([known.status, known.data], [unknown.status, unknown.data]);
  await h.waitFor(() => events().some((e) => e.type === 'password_reset' && e.result === 'failed'));
  assert.equal((await h.post('auth-login', { email: user.email, password: 'Passw0rd1' })).status, 200);

  api.respond = accepted;
  await h.post('auth-password-forgot', { email: user.email });
  await h.waitFor(() => api.calls.length === 2);
  const token = /reset-password\?token=([\w-]+)/.exec(api.calls[1].json.text)[1];
  assert.equal((await h.post('auth-password-reset', { token, password: 'NewPassw0rd' })).status, 200);
  assert.equal((await h.post('auth-password-reset', { token, password: 'NewPassw0rd2' })).status, 400);
  assert.equal(logs().includes(token) || logs().includes(user.email), false);
});

test('2FA-ს ჩართვა: უარის შემდეგ ადმინისტრატორის კოდი მუშაობს; Resend-ით მიღებული კოდიც', async () => {
  setEnv(RESEND);
  const mfa = require('../services/staffMfa');
  const s = await h.makeStaff();
  const { enrollmentCode } = await mfa.reset(s.user._id);
  const login = async () => (await h.post('admin-auth-login', { email: s.user.email, password: 'Passw0rd1' })).data.mfa;
  const step = await login();
  assert.deepEqual([step.step, step.emailAvailable], ['enroll', true]);
  api.respond = reply(429, { name: 'daily_quota_exceeded', message: 'x' });
  const failed = await h.post('admin-auth-mfa-identity-send', { challenge: step.challenge });
  assert.deepEqual([failed.status, failed.data.code], [502, 'EMAIL_FAILED']);
  assert.equal((await h.post('admin-auth-mfa-setup', { challenge: step.challenge, identityCode: enrollmentCode })).status, 200);

  api.respond = accepted;
  const { challenge } = await login();
  assert.equal((await h.post('admin-auth-mfa-identity-send', { challenge })).status, 200);
  assert.deepEqual(api.calls.at(-1).json.to, [s.user.email]);
  const identityCode = /კოდი: (\d{6})/.exec(api.calls.at(-1).json.text)[1];
  const { data } = await h.post('admin-auth-mfa-setup', { challenge, identityCode });
  assert.equal((await h.post('admin-auth-mfa-enable', { challenge, code: h.otp(data.secret) })).status, 200);
  for (const secret of [identityCode, enrollmentCode, s.user.email, data.secret]) assert.equal(logs().includes(secret), false);
});

test('შეკვეთა: თითო მოვლენაზე ერთი წერილი და მუდმივი იდემპოტენტურობის გასაღები; შეცდომა შეკვეთას არ ეხება', async () => {
  setEnv(RESEND);
  const [{ token }, admin, p] = [await h.makeBuyer(), await h.makeStaff(), await h.makeProduct({ category: (await h.makeCategory())._id })];
  const { status, data } = await h.post('order-create', h.orderBody([h.line(p)]), { token });
  assert.equal(status, 201);
  await h.waitFor(async () => (await h.Order.findById(data._id)).notifications?.confirmationEmailSentAt);
  const order = await h.Order.findById(data._id);
  await require('../services/orderPayments').applyConfirmedOrderEffects(order); // განმეორებითი გამოძახება
  assert.equal(api.calls.length, 1);
  assert.equal(api.calls[0].headers['Idempotency-Key'], `order-confirmation/${data._id}`);
  assert.equal(api.calls[0].json.subject.includes(data.orderNumber), true);

  api.respond = reply(500, { name: 'application_error', message: 'x' });
  const change = (body) => h.put(`order-status-update/${data._id}`, body, { token: admin.token });
  const results = await Promise.all([1, 2, 3].map(() => change({ status: 'processing', currentStatus: 'pending' })));
  assert.equal(results.filter((r) => r.status === 200).length, 1);
  await h.waitFor(() => events().some((e) => e.type === 'order_status'));
  assert.equal(api.calls.length, 2);
  assert.equal(api.calls[1].headers['Idempotency-Key'], `order-status/${data._id}/processing`);
  assert.equal((await h.Order.findById(data._id)).status, 'processing');

  const failing = await h.post('order-create', h.orderBody([h.line(p)]), { token });
  assert.equal(failing.status, 201);
  await h.waitFor(async () => (await h.Order.findById(failing.data._id)).notifications?.confirmationEmailError === 'EMAIL_PROVIDER_ERROR');
});

test('საცდელი ბრძანება: --send-ის გარეშე არაფერი იგზავნება', async () => {
  setEnv(RESEND);
  await assert.rejects(smoke([]));
  assert.deepEqual(await smoke(['--to=me@example.com']), { provider: 'resend', from: 'Arigato <onboarding@resend.dev>', applied: false });
  assert.equal(api.calls.length, 0);
  assert.equal((await smoke(['--to=me@example.com', '--send'])).applied, true);
  assert.deepEqual(api.calls[0].json.to, ['me@example.com']);
  api.respond = reply(403, { name: 'validation_error', message: `You can only send testing emails to your own email address (${OWNER}).` });
  await assert.rejects(smoke(['--to=me@example.com', '--send']), /EMAIL_RECIPIENT_RESTRICTED$/);
  setEnv({ EMAIL_DELIVERY: 'log', ...RESEND });
  await assert.rejects(smoke(['--to=me@example.com', '--send']));
  assert.equal(typeof emailService.sendTestEmail, 'function');
});
