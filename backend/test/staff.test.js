const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const h = require('./helpers');
const auth = require('../middleware/auth');
const router = require('../routes/apiRoutes');
const { keepLastAdmin } = require('../services/staffGuard');
const { signCustomerToken, signStaffToken, assertTokenConfig } = require('../services/tokens');
const { orderBody, line } = h;

let admin, buyer;
const PASSWORD = 'Passw0rd1';
const stepUp = { password: PASSWORD };
before(async () => {
  await h.start();
  admin = await h.makeStaff();
  buyer = await h.makeBuyer();
});
after(h.stop);
const login = h.staffLogin;
// შესვლის ეტაპები: სესია ჯერ არ არსებობს, სანაცვლოდ პაროლი ან შეზღუდული challenge მოწმდება
const PRE_SESSION = /^\/api\/admin-auth-(login|mfa-(verify|recovery|identity-send|setup|enable))$/;
const OWN_ACCOUNT = /^\/api\/admin-auth-(mfa-replace|mfa-recovery-codes|device-(list|revoke|revoke-all)|logout|profile|password-change)(\/|$)/;
const as = (token) => ({ token });

test('ყველა endpoint: კლიენტის ტოკენი პანელში და თანამშრომლის ტოკენი მაღაზიაში უარყოფილია', async () => {
  const id = '507f1f77bcf86cd799439011';
  const counts = { staff: 0, customer: 0 };
  for (const { route } of router.stack.filter((l) => l.route)) {
    const handlers = route.stack.map((l) => l.handle);
    const path = `/api${route.path.replace(/:\w+/g, id)}`;
    const method = route.stack[0].method.toUpperCase();
    const isStaff = handlers.includes(auth.authenticateStaffSession);
    const isCustomer = handlers.includes(auth.authenticateCustomer);
    assert.ok(!(isStaff && isCustomer), path);
    // პანელის სახელით არცერთი endpoint არ უნდა დარჩეს დაუცველი
    if (/admin-|-(create|update|delete|export|reorder|moderate|upload)(\/|$)/.test(path) && !PRE_SESSION.test(path)) assert.ok(isStaff || isCustomer, `${path} დაუცველია`);
    // თითო პანელის endpoint-ს აქვს უფლება რეესტრიდან; გამონაკლისია მხოლოდ საკუთარი სესიისა და უსაფრთხოების მოქმედებები
    if (isStaff && !OWN_ACCOUNT.test(path)) assert.ok(handlers.some((f) => f.permissions?.length), `${path}: უფლება არ არის მითითებული`);
    if (!isStaff && !isCustomer) continue;
    counts[isStaff ? 'staff' : 'customer'] += 1;
    for (const token of [undefined, 'x.y.z', isStaff ? buyer.token : admin.token]) assert.equal((await h.call(method, path, { token, body: method === 'GET' ? undefined : {} })).status, 401, `${method} ${path}`);
  }
  assert.ok(counts.staff > 65 && counts.customer > 15, JSON.stringify(counts));
  for (const path of ['/api/users', '/api/user-create', '/api/user-list']) assert.equal((await h.post(path, { role: 'admin' }, as(admin.token))).status, 404);
});

test('ტოკენები: სხვა audience, ყალბი, ვადაგასული და შერეული გასაღები', async () => {
  const id = admin.user._id;
  const sid = (await h.StaffSession.findOne({ staff: id }))._id;
  const forged = [
    jwt.sign({ id, sid }, process.env.JWT_SECRET, { audience: 'arigato-admin' }),
    jwt.sign({ id, sid }, process.env.JWT_SECRET),
    signCustomerToken(id),
    signStaffToken(id, 'no-session'),
    jwt.sign({ id, sid }, '', { algorithm: 'none', audience: 'arigato-admin' }),
  ];
  for (const token of forged) assert.equal((await h.get('admin-auth-profile', { token })).status, 401);
  for (const token of [jwt.sign({ id: buyer.user._id }, process.env.JWT_SECRET, { audience: 'arigato-admin' }), jwt.sign({ id: buyer.user._id }, process.env.JWT_SECRET, { expiresIn: -1 })]) {
    assert.equal((await h.get('auth-profile', { token })).status, 401);
  }
  // განახლებამდე გაცემული კლიენტის სესია არ წყდება
  assert.equal((await h.get('auth-profile', { token: jwt.sign({ id: buyer.user._id }, process.env.JWT_SECRET) })).status, 200);
  process.env.STAFF_JWT_SECRET = process.env.JWT_SECRET;
  assert.throws(assertTokenConfig);
  delete process.env.STAFF_JWT_SECRET;
});

test('ერთი ელ. ფოსტა ორივე დომენში: თითოეული ანგარიში მხოლოდ თავის აპლიკაციაში შედის', async () => {
  const email = 'both@example.com';
  await h.makeUser({ email, password: 'Customer1' });
  await h.makeStaff({ email, password: 'Employee1' });
  assert.equal((await h.post('auth-login', { email, password: 'Employee1' })).status, 401);
  assert.equal((await login(email, 'Customer1')).status, 401);
  assert.equal((await h.post('auth-login', { email, password: 'Customer1' })).status, 200);
  const { data } = await login(email, 'Employee1');
  assert.equal(data.staff.password, undefined);
  assert.ok(data.staff.permissions.includes('staff.role.assign'));
  assert.equal((await login(admin.user.email, { $ne: null })).status, 400);
  // თანამშრომელი ვერ ყიდულობს
  const p = await h.makeProduct({ category: (await h.makeCategory())._id });
  assert.equal((await h.post('order-create', orderBody([line(p)]), as(data.token))).status, 401);
});

test('ძველი admin ჩანაწერი users-ში კლიენტად ვერ შედის და პაროლს ვერ აღადგენს', async () => {
  const { user, token } = await h.makeUser({ role: 'admin' });
  assert.equal((await h.post('auth-login', { email: user.email, password: PASSWORD })).status, 401);
  assert.equal((await h.get('auth-profile', { token })).status, 401);
  await h.post('auth-password-forgot', { email: user.email });
  assert.equal((await h.User.findById(user._id).select('+resetTokenHash')).resetTokenHash, undefined);
  assert.equal((await h.get('customer-list', as(admin.token))).data.some((c) => c.email === user.email), false);
});

test('თანამშრომლის შექმნა, პირველი შესვლა დროებითი პაროლით, გასვლა', async () => {
  const body = { firstName: 'ლია', email: 'lia@example.com', password: 'Temp0rary', roleId: await h.roleId('manager'), stepUp };
  assert.equal((await h.post('admin-user-create', { ...body, roleId: 'customer' }, as(admin.token))).status, 400);
  assert.equal((await h.post('admin-user-create', { ...body, password: 'weak' }, as(admin.token))).status, 400);
  const created = await h.post('admin-user-create', body, as(admin.token));
  assert.deepEqual([created.status, created.data.password, created.data.mustChangePassword, created.data.createdBy], [201, undefined, true, String(admin.user._id)]);
  assert.equal((await h.post('admin-user-create', body, as(admin.token))).status, 400);
  assert.equal(await h.User.exists({ email: body.email }), null);

  const { token } = (await login(body.email, body.password)).data;
  const other = (await login(body.email, body.password)).data.token;
  assert.equal((await h.get('order-list', as(token))).data.code, 'PASSWORD_CHANGE_REQUIRED');
  const change = (newPassword, currentPassword = body.password) => h.post('admin-auth-password-change', { currentPassword, newPassword }, as(token));
  assert.equal((await change(body.password)).status, 400);
  assert.equal((await change('NewPassw0rd', 'bad')).status, 400);
  assert.equal((await change('NewPassw0rd')).status, 200);
  assert.equal((await h.get('order-list', as(token))).status, 200);
  assert.equal((await h.get('admin-auth-profile', as(other))).status, 401); // სხვა სესია გაუქმდა
  // მენეჯერის უფლებები
  for (const path of ['admin-user-list', 'customer-list', 'customer-export']) assert.equal((await h.get(path, as(token))).status, 403, path);
  assert.equal((await h.post('admin-user-create', { ...body, email: 'x@example.com' }, as(token))).status, 403);
  assert.equal((await h.put(`admin-user-role-update/${created.data._id}`, { roleId: await h.roleId('admin') }, as(token))).status, 403);

  const second = (await login(body.email, 'NewPassw0rd')).data.token;
  assert.equal((await h.post('admin-auth-logout', {}, as(second))).status, 200);
  assert.equal((await h.get('admin-auth-profile', as(second))).status, 401);
  assert.equal((await h.get('admin-auth-profile', as(token))).status, 200);
  assert.equal((await h.get('auth-profile', as(buyer.token))).status, 200);
});

test('როლი, სტატუსი, პაროლის განახლება, სესიების გაუქმება, აუდიტი', async () => {
  const lia = await h.makeStaff({ role: 'manager' });
  const path = (action) => `admin-user-${action}/${lia.user._id}`;
  assert.equal((await h.put(path('role-update'), { role: 'customer' }, as(admin.token))).status, 400);
  const role = await h.makeRole(['orders.view']);
  assert.equal((await h.put(path('role-update'), { roleId: role._id, stepUp }, as(admin.token))).data.role.key, role.key);
  assert.equal((await h.put(path('role-update'), { roleId: await h.roleId('manager'), stepUp }, as(admin.token))).data.role.key, 'manager');
  assert.equal((await h.get('admin-auth-profile', as(lia.token))).status, 200);
  assert.equal((await h.put(path('status-update'), { isActive: false }, as(admin.token))).status, 200);
  assert.equal((await h.get('admin-auth-profile', as(lia.token))).status, 401);
  assert.equal((await login(lia.user.email)).status, 403);
  await h.put(path('status-update'), { isActive: true }, as(admin.token));
  assert.equal((await h.get('admin-auth-profile', as(lia.token))).status, 401); // ძველი სესია არ ცოცხლდება

  const session = (await login(lia.user.email)).data.token;
  assert.equal((await h.post(path('sessions-revoke'), {}, as(admin.token))).data.revoked, 1);
  assert.equal((await h.get('admin-auth-profile', as(session))).status, 401);
  const { temporaryPassword } = (await h.post(path('password-reset'), { stepUp }, as(admin.token))).data;
  assert.equal((await login(lia.user.email)).status, 401);
  assert.equal((await login(lia.user.email, temporaryPassword)).data.staff.mustChangePassword, true);

  const seen = async () => {
    const { data } = await h.get(path('details'), as(admin.token));
    return ['admin-user-status-update', 'admin-user-password-reset', 'admin-auth-login', 'admin-auth-login-failed'].every((a) => data.activity.some((x) => x.action === a)) && data;
  };
  const details = await h.waitFor(seen);
  assert.equal(JSON.stringify(details).includes(temporaryPassword), false);
  assert.equal((await h.StaffAudit.find().lean()).some((a) => JSON.stringify(a).includes(temporaryPassword)), false);
});

test('ბოლო ადმინისტრატორი დაცულია — პარალელური გათიშვისასაც', async () => {
  await h.StaffUser.deleteMany({ role: 'admin' });
  const [a, b] = [await h.makeStaff(), await h.makeStaff()];
  assert.equal((await h.put(`admin-user-status-update/${a.user._id}`, { isActive: false }, as(a.token))).data.code, 'OWN_ACCOUNT');
  const results = await Promise.all([h.put(`admin-user-status-update/${b.user._id}`, { isActive: false, stepUp }, as(a.token)), h.put(`admin-user-role-update/${a.user._id}`, { roleId: await h.roleId('manager'), stepUp }, as(b.token))]);
  assert.ok(await h.StaffUser.countDocuments({ role: 'admin', isActive: true }) >= 1, JSON.stringify(results.map((r) => r.status)));
  await h.StaffUser.deleteMany({ role: 'admin' });
  admin = await h.makeStaff();
  const noPassword = await h.makeStaff({ password: undefined });
  const other = await h.makeStaff();
  const both = await Promise.all([[admin, other], [other, admin]].map(([by, target]) => h.del(`admin-user-delete/${target.user._id}`, { ...as(by.token), body: { stepUp } })));
  assert.ok(await h.StaffUser.exists({ roleId: await h.roleId('admin'), isActive: true, password: { $exists: true } }), JSON.stringify(both.map((r) => r.status)));
  await h.StaffUser.deleteMany({ role: 'admin', _id: { $ne: noPassword.user._id } });
  admin = await h.makeStaff();
  // ბოლო მცველი: ცვლილება უკან ბრუნდება
  const raw = await h.StaffUser.collection.findOne({ _id: admin.user._id });
  for (const change of [{ $set: { isActive: false } }, { $set: { roleId: await h.roleId('manager') } }, null]) {
    await assert.rejects(keepLastAdmin(raw, () => (change ? h.StaffUser.updateOne({ _id: raw._id }, change) : h.StaffUser.deleteOne({ _id: raw._id }))), (e) => e.details.code === 'LAST_ADMIN');
    assert.deepEqual(await h.StaffUser.collection.findOne({ _id: raw._id }), raw);
  }
  // პაროლის გარეშე ანგარიში კრიტიკულ მოქმედებას ვერ ადასტურებს
  assert.equal((await h.del(`admin-user-delete/${admin.user._id}`, { ...as(noPassword.token), body: { stepUp } })).data.code, 'PASSWORD_INVALID');
  assert.ok(await h.StaffUser.exists({ _id: admin.user._id }));
  assert.equal((await h.get('admin-auth-profile', as(admin.token))).status, 200);
});

test('კლიენტების მართვა: დეტალები, გათიშვა; თანამშრომელი კლიენტებში არ ჩანს', async () => {
  const c = await h.makeBuyer();
  const p = await h.makeProduct({ category: (await h.makeCategory())._id });
  await h.post('order-create', orderBody([line(p)]), as(c.token));
  const { data } = await h.get(`customer-details/${c.user._id}`, as(admin.token));
  assert.deepEqual([data.orderCount, data.orders.length, data.password], [1, 1, undefined]);
  assert.equal((await h.get(`customer-details/${admin.user._id}`, as(admin.token))).status, 404);
  assert.equal((await h.put(`customer-status-update/${c.user._id}`, { isActive: false, role: 'admin' }, as(admin.token))).status, 200);
  assert.equal((await h.get('auth-profile', as(c.token))).status, 401);
  assert.equal((await h.get('admin-dashboard', as(admin.token))).data.orders.total, await h.Order.countDocuments());
});

test('CORS ორივე საიტისთვის; შესვლის მცდელობები იზღუდება', async () => {
  const origin = async (Origin) => (await h.get('health', { headers: { Origin } })).headers.get('access-control-allow-origin');
  assert.deepEqual([await origin('http://shop.test'), await origin('http://localhost:5174'), await origin('http://evil.test')], ['http://shop.test', 'http://localhost:5174', null]);
  process.env.TEST_RATE_LIMITS = 'true';
  const statuses = await Promise.all(Array.from({ length: 12 }, () => login('brute@example.com', 'x')));
  delete process.env.TEST_RATE_LIMITS;
  assert.equal(statuses.filter((r) => r.status === 429).length, 2);
});

test('მიგრაცია: dry-run, გადატანა, განმეორება, შემოწმება, არქივი, rollback; პირველი ადმინისტრატორი', async () => {
  const quiet = { log: () => {} };
  const roles = require('../utils/migrateRoles');
  const { apply, verify, archive, rollback } = require('../utils/migrateStaff');
  const { provision } = require('../utils/provisionStaff');
  const { confirmWriteTarget } = require('../utils/dbTarget');
  await Promise.all([h.StaffUser.deleteMany(), h.StaffSession.deleteMany(), h.User.deleteMany({ role: { $ne: 'customer' } })]);
  const boss = (await h.makeUser({ role: 'admin', email: 'boss@example.com' })).user;
  const off = (await h.makeUser({ role: 'manager', isActive: false })).user;
  const google = (await h.makeUser({ role: 'manager', googleId: 'g-staff', password: undefined })).user;
  const p = await h.makeProduct({ category: (await h.makeCategory())._id });
  const order = (await h.post('order-create', orderBody([line(p)]), as(buyer.token))).data;
  await h.Order.collection.updateOne({ _id: (await h.Order.findById(order._id))._id }, { $set: { user: off._id } }); // მენეჯერს აქვს ძველი შეკვეთა
  const before = await h.User.collection.find().sort({ _id: 1 }).toArray();

  assert.equal((await apply({ dryRun: true, ...quiet })).migrated, 3);
  assert.equal(await h.StaffUser.countDocuments(), 0);
  assert.ok((await verify(quiet)).length);
  const report = await apply({ dryRun: false, ...quiet });
  assert.deepEqual([report.migrated, report.withoutPassword], [3, [google.email]]);
  assert.deepEqual(await h.User.collection.find().sort({ _id: 1 }).toArray(), before);
  assert.equal((await apply({ dryRun: false, ...quiet })).already, 3);
  assert.deepEqual(await verify(quiet), []);
  const copy = await h.StaffUser.findById(off._id);
  assert.deepEqual([copy.role, copy.isActive], ['manager', false]);
  assert.equal((await login('boss@example.com')).data.code, 'ROLE_INACTIVE'); // როლების მიგრაციამდე წვდომა არ აქვს
  await roles.apply(quiet);
  const { data } = await login('boss@example.com');
  assert.equal(data.staff._id, String(boss._id));

  assert.deepEqual(await archive(quiet), { moved: 2, kept: [off.email] });
  assert.deepEqual(await verify(quiet), []);
  assert.deepEqual(await rollback(quiet), { removed: 3, restored: 2 });
  assert.deepEqual(await h.User.collection.find().sort({ _id: 1 }).toArray(), before);
  assert.equal(await h.StaffUser.countDocuments(), 0);

  const env = { STAFF_ADMIN_EMAIL: 'First@example.com', STAFF_ADMIN_PASSWORD: 'Initial0ne' };
  await assert.rejects(provision({ ...env, STAFF_ADMIN_PASSWORD: 'weak' }));
  assert.equal((await provision(env)).created, true);
  await assert.rejects(provision({ ...env, STAFF_ADMIN_EMAIL: 'second@example.com' }), /უკვე არსებობს/);
  assert.equal((await login('first@example.com', 'Initial0ne')).data.staff.mustChangePassword, true);
  assert.ok(await bcrypt.compare('Initial0ne', (await h.StaffUser.findOne().select('+password')).password));

  const db = (databaseName) => ({ db: { databaseName }, host: 'x' });
  assert.throws(() => confirmWriteTarget(db('tamishop_dev'), ['--confirm-db=tamishop_dev']), /აკრძალულია/);
  assert.throws(() => confirmWriteTarget(db('arigato'), []), /დაადასტურეთ/);
  confirmWriteTarget(db('arigato'), ['--confirm-db=arigato']);
});
