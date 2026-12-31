// ტესტები იყენებს დროებით, მეხსიერებაში გაშვებულ MongoDB-ს. .env არ იკითხება — რეალური ბაზა, SMTP და ბანკი არ გამოიყენება.
// utils/-ის ბრძანებები .env-ს თვითონ კითხულობს — ტესტი დეველოპერის პარამეტრებზე არ უნდა იყოს დამოკიდებული
require('dotenv').config = () => ({ parsed: {} });
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret';
process.env.CLIENT_URL = 'http://shop.test';
process.env.EMAIL_DELIVERY = 'log';
process.env.STAFF_MFA_ENCRYPTION_KEY = '0123456789abcdef'.repeat(4);

const mongoose = require('mongoose');
const { Secret, TOTP } = require('otpauth');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
const app = require('../app');
const { signCustomerToken, signStaffToken } = require('../services/tokens');
const models = Object.fromEntries(['User', 'Product', 'Category', 'Brand', 'Order', 'Review', 'Bundle', 'PromoCode', 'Banner', 'Promotion', 'StoreSettings', 'Image', 'Otp', 'StaffUser', 'StaffSession', 'StaffAudit', 'Location', 'DeliveryMethod', 'PickupLocation', 'PaymentMethod', 'PaymentTransaction', 'PaymentEvent', 'Refund', 'ReturnReason', 'ReturnRequest', 'Notification', 'NotificationEvent', 'NotificationDelivery', 'NotificationTemplate', 'Page', 'FaqItem', 'Homepage', 'EmailChange', 'StaffMfaChallenge', 'StaffTrustedDevice', 'PhoneVerification', 'Wishlist', 'Role', 'InventoryMovement', 'SkuEntry', 'Counter', 'ImportPlan', 'ImportBatch', 'ImportRecord', 'JobState', 'ConsentRecord', 'CustomerTag', 'CustomerSegment', 'CustomerNote', 'CartRecovery', 'ProductAlert', 'MarketingCampaign', 'CampaignRecipient', 'MarketingTemplate', 'PromoClaim'].map((m) => [m, require(`../models/${m}`)]));
const { withDependencies } = require('../constants/permissions');
const { encrypt } = require('../services/staffMfa');
const migrateRoles = require('../utils/migrateRoles');
const { reindexProducts } = require('../services/productService');

// წერილები (EMAIL_DELIVERY=log) კონსოლში იბეჭდება — ტესტი აქედან კითხულობს კოდსა და ბმულს
const emails = [];
const log = console.log;
console.log = (...args) => (String(args[0]).includes('[MOCK EMAIL]') ? emails.push(args[0]) : log(...args));

let mongo;
let server;
let base;

const start = async () => {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } }); // ტრანზაქციებს replica set სჭირდება;
  await mongoose.connect(mongo.getUri('shop'));
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
  await migrateRoles.apply({ log: () => {} }); // საწყისი როლები
  server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  base = `http://127.0.0.1:${server.address().port}`;
};
const stop = async () => {
  server.closeAllConnections();
  await new Promise((r) => server.close(r));
  await mongoose.disconnect();
  await mongo.stop();
};

const call = async (method, path, { body, token, orderToken, headers = {}, raw } = {}) => {
  const res = await fetch(base + (path.startsWith('/') ? path : `/api/${path}`), {
    method,
    redirect: 'manual',
    headers: {
      ...(raw ? {} : { 'Content-Type': 'application/json' }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(orderToken ? { 'X-Order-Token': orderToken } : {}),
      ...headers,
    },
    body: raw || (body ? JSON.stringify(body) : undefined),
  });
  const buffer = Buffer.from(await res.arrayBuffer());
  let data = buffer;
  if ((res.headers.get('content-type') || '').includes('json')) data = JSON.parse(buffer.toString());
  else if (/^text|[/+]xml/.test(res.headers.get('content-type') || '')) data = buffer.toString();
  return { status: res.status, data, headers: res.headers };
};
const get = (path, opts) => call('GET', path, opts);
const post = (path, body, opts) => call('POST', path, { body, ...opts });
const put = (path, body, opts) => call('PUT', path, { body, ...opts });
const del = (path, opts) => call('DELETE', path, opts);

let n = 0;
const makeUser = async (fields = {}) => {
  const user = await models.User.create({ firstName: 'ნინო', email: `user${++n}@example.com`, password: 'Passw0rd1', ...fields });
  return { user, token: signCustomerToken(user._id) };
};
/** Authenticator აპლიკაციის კოდი; offset — რამდენი 30-წამიანი ინტერვალით გვიან */
const SECRET = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';
const otp = (secret = SECRET, offset = 0) => new TOTP({ secret: Secret.fromBase32(secret.replace(/ /g, '')) }).generate({ timestamp: Date.now() + offset * 30000 });
/** როლი გასაღებით (admin, manager) ან ახალი როლი უფლებების სიით; დამოკიდებულებები თვითონ ემატება */
const roleId = async (key) => (await models.Role.findOne({ key }))._id;
const makeRole = async (permissions = [], fields = {}) => {
  const name = `როლი ${++n}`;
  return models.Role.create({ key: `role-${n}`, name, nameKey: name, permissions: withDependencies(permissions), isActive: true, ...fields });
};
/** თანამშრომელი ჩართული 2FA-თი (SECRET) და აქტიური სესიით; token — პანელის ტოკენი. role: გასაღები ან Role; permissions — ახალი როლით */
const makeStaff = async ({ role = 'admin', permissions, ...fields } = {}) => {
  const assigned = permissions ? await makeRole(permissions) : role?._id ? role : await models.Role.findOne({ key: role });
  const _id = new mongoose.Types.ObjectId();
  const mfa = { mfaEnabled: true, mfaSecretEncrypted: encrypt(_id, SECRET), mfaLastCounter: 0 };
  const user = await models.StaffUser.create({ _id, ...mfa, firstName: 'გია', email: `staff${++n}@example.com`, password: 'Passw0rd1', roleId: assigned._id, role: assigned.key, ...fields });
  const sid = `session-${n}`;
  await models.StaffSession.create({ _id: sid, staff: user._id, mfaVerifiedAt: new Date(), mfaMethod: 'totp', expiresAt: new Date(Date.now() + 1e7) });
  return { user, role: assigned, token: signStaffToken(user._id, sid) };
};
/** სრული შესვლა: პაროლი და მეორე ეტაპი; პირველად შესვლისას — ჩართვა წერილით მიღებული კოდით */
const enrolled = new Map();
const staffLogin = async (email, password = 'Passw0rd1') => {
  const first = await post('admin-auth-login', { email, password });
  const { step, challenge } = first.data.mfa || {};
  if (!step) return first;
  if (step === 'verify') {
    await models.StaffUser.updateOne({ email }, { $set: { mfaLastCounter: 0 } }); // ტესტი ერთ ინტერვალში რამდენჯერმე შედის
    return post('admin-auth-mfa-verify', { challenge, code: otp(enrolled.get(email)) });
  }
  await post('admin-auth-mfa-identity-send', { challenge });
  const identityCode = /კოდი: (\d{6})/.exec(emails.findLast((m) => m.includes(`To: ${email}`)))[1];
  const { secret } = (await post('admin-auth-mfa-setup', { challenge, identityCode })).data;
  enrolled.set(email, secret);
  return post('admin-auth-mfa-enable', { challenge, code: otp(secret) });
};
/** კლიენტი რეგისტრირებული ტელეფონით — შეკვეთისთვის მზად */
const makeBuyer = (fields = {}) => makeUser({ phone: '+995599123456', phoneVerified: true, ...fields });
const makeCategory = (fields = {}) => models.Category.create({ name: `კატეგორია ${++n}`, slug: `cat-${n}`, ...fields });
const makeProduct = async (fields = {}) => {
  const category = fields.category || (await models.Category.findOne({ slug: 'default-cat' })) || (await makeCategory({ slug: 'default-cat' }));
  const p = await models.Product.create({ name: `პროდუქტი ${++n}`, slug: `p-${n}`, price: 100, stockQuantity: 10, ...fields, category: category._id || category });
  await reindexProducts({ _id: p._id });
  return p;
};

const customer = { firstName: 'ნინო', lastName: 'ბერიძე', email: 'buyer@example.com', address: { city: 'თბილისი', street: 'რუსთაველის 10' } };
const orderBody = (items, extra = {}) => ({ items, customerInfo: customer, paymentMethod: 'cod', termsAccepted: true, ...extra });
const line = (p, quantity = 1, variantId) => ({ productId: String(p._id), quantity, ...(variantId ? { variantId: String(variantId) } : {}) });

/** ელოდება ფონურ მოქმედებას (წერილი) */
const waitFor = async (check) => {
  for (let i = 0; i < 100; i++) {
    const v = await check();
    if (v) return v;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error('დრო ამოიწურა');
};

module.exports = { ...models, start, stop, call, get, post, put, del, emails, waitFor, SECRET, otp, staffLogin, makeUser, roleId, makeRole, makeStaff, makeBuyer, makeCategory, makeProduct, customer, orderBody, line };
