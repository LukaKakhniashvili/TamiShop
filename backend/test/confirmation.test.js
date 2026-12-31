const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');
const auth = require('../middleware/auth');
const router = require('../routes/apiRoutes');
const { REGISTRY, isSensitive } = require('../constants/permissions');
const { LEVELS, POLICY, requiredLevel } = require('../services/confirmation');
const { orderBody, line } = h;

const PASSWORD = 'Passw0rd1';
const stepUp = { password: PASSWORD };
const as = ({ token }) => ({ token });
const code = (r) => [r.status, r.data.code, r.data.level].filter(Boolean);
const NEED_PASSWORD = [403, 'STEP_UP_REQUIRED', 'password'];
const NEED_MFA = [403, 'STEP_UP_REQUIRED', 'password_mfa'];
const ACCOUNTS = ['staff.password.reset', 'staff.deactivate', 'staff.sessions.revoke'];
let admin, adminRole, managerRole;
before(async () => {
  await h.start();
  admin = await h.makeStaff();
  adminRole = await h.Role.findOne({ key: 'admin' });
  managerRole = await h.Role.findOne({ key: 'manager' });
});
beforeEach(() => h.StaffUser.updateOne({ _id: admin.user._id }, { $set: { mfaLastCounter: 0 }, $unset: { mfaThrottle: 1, passwordThrottle: 1 } }));
after(h.stop);

test('პანელის ყოველ ცვლილებას დადასტურების წესი აქვს', () => {
  const operations = new Set();
  for (const { route } of router.stack.filter((l) => l.route)) {
    if (route.stack[0].method === 'get' || !route.stack.some((l) => l.handle === auth.authenticateStaffSession)) continue;
    operations.add(route.path.split('/')[1]);
  }
  assert.ok(operations.size > 45);
  assert.deepEqual([...operations].filter((o) => !POLICY[o]), []);
  assert.deepEqual(Object.keys(POLICY).filter((o) => !operations.has(o)), []);
  assert.throws(() => requiredLevel('unknown-operation'));
  // კოდი მხოლოდ მეორე ფაქტორის შემცვლელ მოქმედებებს სჭირდება
  assert.deepEqual(Object.keys(POLICY).filter((o) => POLICY[o] === 'password_mfa'), ['admin-user-mfa-reset', 'admin-auth-mfa-replace', 'admin-auth-mfa-recovery-codes']);
  assert.ok(Object.values(POLICY).every((r) => typeof r === 'function' || LEVELS.includes(r)));
});

test('კლასიფიკაცია: კატალოგი, შეკვეთები და პარამეტრები ჩვეულებრივია', () => {
  const sensitive = [...REGISTRY.keys()].filter(isSensitive);
  assert.deepEqual(sensitive.filter((k) => !/^(staff|roles|audit)\./.test(k)), ['orders.export', 'transactions.export', 'transactions.confirm', 'refunds.create', 'refunds.confirm', 'customers.export', 'analytics.export', 'crm.customers.details.view', 'marketing.campaigns.schedule', 'marketing.campaigns.send', 'marketing.reports.export', 'system.view']);
  for (const k of ['staff.view', 'roles.view']) assert.equal(isSensitive(k), false);
});

test('ჩვეულებრივი როლი: შექმნა, შეცვლა, დუბლირება, გააქტიურება და მინიჭება დადასტურების გარეშე', async () => {
  const permissions = ['products.view', 'products.price.update', 'orders.view', 'orders.details.view', 'orders.cancel', 'settings.view', 'settings.update'];
  const { status, data } = await h.post('role-create', { name: 'ჩვეულებრივი', permissions, isActive: true }, as(admin));
  assert.equal(status, 201);
  assert.deepEqual(data.confirmations, { assign: 'confirmation', activate: 'none', deactivate: 'confirmation', delete: 'confirmation', duplicate: 'none' });
  const update = (body) => h.put(`role-update/${data._id}`, body, as(admin));
  assert.equal((await update({ version: 1, permissions: ['products.view', 'products.delete'] })).status, 200);
  assert.equal((await update({ version: 2, name: 'ახალი', description: 'აღწერა' })).status, 200);
  assert.equal((await h.post(`role-duplicate/${data._id}`, {}, as(admin))).status, 201);
  const s = await h.makeStaff({ permissions: ['orders.view'] });
  assert.equal((await h.put(`admin-user-role-update/${s.user._id}`, { roleId: data._id }, as(admin))).status, 200);
  assert.equal((await h.put(`role-status-update/${data._id}`, { isActive: false }, as(admin))).status, 200);
  assert.equal((await h.put(`role-status-update/${data._id}`, { isActive: true }, as(admin))).status, 200);
  assert.equal((await h.post('admin-user-create', { firstName: 'ა', email: 'plain@example.com', password: 'Temp0rary', roleId: data._id }, as(admin))).status, 201);
});

test('მგრძნობიარე როლის დასახელება პაროლს არ ითხოვს; ადევს მხოლოდ რეალურ ცვლილებას', async () => {
  const role = await h.makeRole(['customers.export', 'products.view']);
  const update = (body) => h.put(`role-update/${role._id}`, body, as(admin));
  // სია იგივეა ან ჩვეულებრივი უფლება იცვლება
  assert.equal((await update({ version: 1, name: 'სხვა სახელი', permissions: role.permissions })).status, 200);
  assert.equal((await update({ version: 2, permissions: [...role.permissions, 'products.update'] })).status, 200);
  // მოხსნაც დადასტურდება; კლიენტის ნიშნები უგულებელყოფილია
  assert.deepEqual(code(await update({ version: 3, permissions: ['products.view'], level: 'none', confirmed: true, sensitive: false })), NEED_PASSWORD);
  assert.equal((await update({ version: 3, permissions: ['products.view'], stepUp })).status, 200);
});

test('მგრძნობიარე ცვლილება: პაროლი საჭიროა, კოდი — არა; არასწორი პაროლი არაფერს ცვლის', async () => {
  const role = await h.makeRole(['customers.view']);
  const update = (credentials) => h.put(`role-update/${role._id}`, { version: 1, permissions: ['customers.view', 'customers.export'], stepUp: credentials }, as(admin));
  for (const bad of [undefined, {}, { password: '' }, { code: h.otp() }, null, 'x']) assert.deepEqual(code(await update(bad)), NEED_PASSWORD);
  for (const bad of ['wrong', 5, ['Passw0rd1'], true]) assert.deepEqual(code(await update({ password: bad })), [400, 'PASSWORD_INVALID']);
  assert.notEqual((await update({ password: { $ne: null } })).status, 200);
  assert.equal((await h.Role.findById(role._id)).version, 1);
  assert.equal((await update(stepUp)).status, 200);
  // წინა დადასტურება შემდეგ მოქმედებაზე არ გადადის
  assert.deepEqual(code(await h.put(`role-update/${role._id}`, { version: 2, permissions: ['customers.view'] }, as(admin))), NEED_PASSWORD);

  const granted = await h.waitFor(() => h.StaffAudit.findOne({ action: 'role-update', role: role._id }).lean());
  assert.deepEqual([granted.confirmation, granted.result], ['password', 'success']);
  const failed = await h.StaffAudit.findOne({ action: 'admin-auth-confirm-failed', target: String(role._id) }).lean();
  assert.deepEqual([failed.result, failed.details, failed.confirmation], ['failed', 'role-update', 'password']);
  const log = JSON.stringify(await h.StaffAudit.find().lean());
  for (const secret of [PASSWORD, 'wrong']) assert.equal(log.includes(secret), false);
});

test('პაროლი მოქმედი თანამშრომლისაა და არა სამიზნის', async () => {
  const target = await h.makeStaff({ role: 'manager', password: 'Target0ne' });
  const reset = (password) => h.post(`admin-user-password-reset/${target.user._id}`, { stepUp: { password } }, as(admin));
  assert.deepEqual(code(await reset('Target0ne')), [400, 'PASSWORD_INVALID']);
  assert.equal((await reset(PASSWORD)).status, 200);
});

test('ყოველი მგრძნობიარე მოქმედება ითხოვს პაროლს და მის გარეშე არაფერი იცვლება', async () => {
  const target = await h.makeStaff();
  const manager = await h.makeStaff({ role: 'manager' });
  const support = await h.makeRole(ACCOUNTS, { isActive: false });
  const [active, unused, spare] = [await h.makeRole(ACCOUNTS), await h.makeRole(ACCOUNTS), await h.makeRole(ACCOUNTS)];
  const id = target.user._id;
  const person = { firstName: 'ა', password: 'Temp0rary' };
  const actions = [
    ['post', 'role-create', { name: 'მხარდაჭერა', permissions: active.permissions }],
    ['post', `role-duplicate/${adminRole._id}`, {}],
    ['put', `role-status-update/${support._id}`, { isActive: true }],
    ['put', `role-status-update/${active._id}`, { isActive: false }],
    ['delete', `role-delete/${unused._id}`, {}],
    ['post', 'admin-user-create', { ...person, email: 'c1@example.com', roleId: adminRole._id }],
    ['post', 'admin-user-create', { ...person, email: 'c2@example.com', roleId: spare._id }],
    ['put', `admin-user-role-update/${manager.user._id}`, { roleId: adminRole._id }],
    ['put', `admin-user-role-update/${id}`, { roleId: managerRole._id }],
    ['put', `admin-user-update/${id}`, { email: 'moved@example.com' }],
    ['post', `admin-user-password-reset/${manager.user._id}`, {}],
    ['post', `admin-user-sessions-revoke/${id}`, {}],
    ['put', `admin-user-status-update/${id}`, { isActive: false }],
    ['put', `admin-user-status-update/${id}`, { isActive: true }],
    ['delete', `admin-user-delete/${id}`, {}],
  ];
  const state = async () => JSON.stringify([await h.Role.find().sort('_id').lean(), await h.StaffUser.find().sort('_id').lean(), await h.StaffSession.find().sort('_id').lean()]);
  const before_ = await state();
  for (const [method, path, body] of actions) assert.deepEqual(code(await h.call(method.toUpperCase(), path, { ...as(admin), body })), NEED_PASSWORD, path);
  assert.equal(await state(), before_);
  for (const [method, path, body] of actions) {
    const r = await h.call(method.toUpperCase(), path, { ...as(admin), body: { ...body, stepUp } });
    assert.ok(r.status < 300, `${path}: ${r.status} ${r.data.message}`);
    // სესიის გარეშე სწორი პაროლიც არაფერს იძლევა
    assert.equal((await h.call(method.toUpperCase(), path, { body: { ...body, stepUp } })).status, 401);
  }
});

test('არაპრივილეგირებული თანამშრომელი: გათიშვა, წაშლა, სესიები და სახელი პაროლის გარეშე', async () => {
  const s = await h.makeStaff({ role: 'manager' });
  const id = s.user._id;
  const { confirmations } = (await h.get(`admin-user-details/${id}`, as(admin))).data;
  assert.deepEqual(confirmations, { roleChange: 'password', activate: 'none', deactivate: 'confirmation', delete: 'confirmation', passwordReset: 'password', passwordExpire: 'confirmation', sessionsRevoke: 'confirmation' });
  assert.equal((await h.put(`admin-user-update/${id}`, { firstName: 'ბ', email: 'renamed@example.com' }, as(admin))).status, 200);
  assert.equal((await h.post(`admin-user-sessions-revoke/${id}`, {}, as(admin))).status, 200);
  for (const isActive of [false, true]) assert.equal((await h.put(`admin-user-status-update/${id}`, { isActive }, as(admin))).status, 200);
  assert.equal((await h.del(`admin-user-delete/${id}`, as(admin))).status, 200);
  // ადმინისტრატორის სახელი ჩვეულებრივი ველია, ელ. ფოსტა — არა
  const other = await h.makeStaff();
  assert.equal((await h.put(`admin-user-update/${other.user._id}`, { firstName: 'გ', email: other.user.email }, as(admin))).status, 200);
});

test('მაღაზიის მოქმედებები მხოლოდ უფლებას ითხოვს', async () => {
  const manager = await h.makeStaff({ role: 'manager' });
  const category = (await h.post('category-create', { name: 'დადასტურება' }, as(manager))).data;
  const product = await h.makeProduct({ category: category._id });
  assert.equal((await h.put(`product-update/${product._id}`, { price: 55, stockQuantity: 4, stockQuantityBefore: 10 }, as(manager))).status, 200);
  const buyer = await h.makeBuyer();
  const order = (await h.post('order-create', orderBody([line(product)]), { token: buyer.token })).data;
  assert.equal((await h.put(`order-status-update/${order._id}`, { status: 'cancelled' }, as(manager))).status, 200);
  assert.equal((await h.Product.findById(product._id)).stockQuantity, 4); // მარაგი დაბრუნდა
  assert.equal((await h.del(`product-delete/${product._id}`, as(manager))).status, 403);
  assert.equal((await h.del(`product-delete/${product._id}`, as(admin))).status, 200);
  assert.equal((await h.del(`category-delete/${category._id}`, as(manager))).status, 200);
  assert.equal((await h.put('store-settings-update', { phone: '+995322000000' }, as(admin))).status, 200);
  assert.equal((await h.put(`customer-status-update/${buyer.user._id}`, { isActive: false }, as(admin))).status, 200);
});

test('უფლების გარეშე სწორი პაროლიც უარყოფილია და მცდელობად არ ითვლება', async () => {
  const manager = await h.makeStaff({ role: 'manager' });
  assert.deepEqual(code(await h.post('role-create', { name: 'x', permissions: ['customers.view', 'customers.export'], stepUp }, as(manager))), [403, 'FORBIDDEN']);
  assert.deepEqual(code(await h.put(`admin-user-role-update/${manager.user._id}`, { roleId: adminRole._id, stepUp }, as(manager))), [403, 'FORBIDDEN']);
  assert.equal((await h.StaffUser.findById(manager.user._id).select('+passwordThrottle')).passwordThrottle, undefined);
});

test('2FA: პაროლი და ახალი კოდი; მხოლოდ პაროლი ან გამოყენებული კოდი არ კმარა', async () => {
  const target = await h.makeStaff({ role: 'manager' });
  const reset = (body) => h.post(`admin-user-mfa-reset/${target.user._id}`, { reason: 'დაკარგული ტელეფონი', ...body }, as(admin));
  assert.deepEqual(code(await reset({})), NEED_MFA);
  assert.deepEqual(code(await reset({ password: PASSWORD })), NEED_MFA);
  assert.deepEqual(code(await reset({ stepUp: { password: PASSWORD } })), NEED_MFA);
  assert.deepEqual(code(await reset({ password: PASSWORD, code: '000000' })), [400, 'MFA_CODE_INVALID']);
  assert.equal((await h.StaffUser.findById(target.user._id)).mfaEnabled, true);
  const used = h.otp();
  assert.equal((await reset({ password: PASSWORD, code: used })).status, 200);
  assert.equal((await h.waitFor(() => h.StaffAudit.findOne({ action: 'admin-user-mfa-reset', target: String(target.user._id) }).lean())).confirmation, 'password_mfa');
  for (const path of ['admin-auth-mfa-recovery-codes', 'admin-auth-mfa-replace']) {
    assert.deepEqual(code(await h.post(path, { password: PASSWORD }, as(admin))), NEED_MFA);
    assert.deepEqual(code(await h.post(path, { password: PASSWORD, code: used }, as(admin))), [400, 'MFA_CODE_INVALID']);
  }
});

test('მცდელობების ლიმიტი: პარალელურადაც; სწორი პაროლი კოდის მრიცხველს არ ანულებს', async () => {
  const a = await h.makeStaff();
  const victim = await h.makeStaff({ role: 'manager' });
  const reset = (password) => h.post(`admin-user-password-reset/${victim.user._id}`, { stepUp: { password } }, as(a));
  const mfa = () => h.post('admin-auth-mfa-recovery-codes', { password: PASSWORD, code: '000000' }, as(a));
  for (let i = 0; i < 3; i++) await mfa();
  assert.equal((await reset(PASSWORD)).status, 200);
  assert.equal((await h.StaffUser.findById(a.user._id).select('+mfaThrottle')).mfaThrottle.count, 3);
  const results = await Promise.all(Array.from({ length: 15 }, () => reset('nope')));
  assert.equal(results.filter((r) => r.status === 400).length, 10);
  assert.equal(results.filter((r) => r.status === 429).length, 5);
  assert.equal((await reset(PASSWORD)).status, 429); // ლიმიტის შემდეგ სწორი პაროლიც
  const profile = (await h.get('admin-auth-profile', as(a))).data;
  assert.equal(JSON.stringify(profile).includes('hrottle'), false);
});
