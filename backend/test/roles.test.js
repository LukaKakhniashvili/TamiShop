const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const h = require('./helpers');
const router = require('../routes/apiRoutes');
const { ALL_PERMISSIONS, REGISTRY, MODULES, DEFAULT_ROLES, isDelegable, withDependencies } = require('../constants/permissions');
const { ORDER_TRANSITIONS } = require('../constants/orderStatus');
const { orderBody, line } = h;

const PASSWORD = 'Passw0rd1';
const staffSecret = crypto.createHmac('sha256', process.env.JWT_SECRET).update('arigato-staff-jwt').digest('hex'); // services/tokens.js
const as = ({ token }) => ({ token });
let admin, adminRole, managerRole, category;
before(async () => {
  await h.start();
  admin = await h.makeStaff();
  adminRole = await h.Role.findOne({ key: 'admin' });
  managerRole = await h.Role.findOne({ key: 'manager' });
  category = await h.makeCategory();
});
after(h.stop);

const stepUp = { password: PASSWORD }; // წესები: test/confirmation.test.js
const create = async (body, staff = admin) => h.post('role-create', { stepUp, ...body }, as(staff));
const audit = (filter) => h.waitFor(() => h.StaffAudit.findOne(filter).sort('-createdAt').lean());
const code = (r) => [r.status, r.data.code];

describe('რეესტრი', () => {
  test('ყველა უფლებას აქვს ორენოვანი აღწერა, დონე და სწორი დამოკიდებულება; თითოეული გამოიყენება', () => {
    for (const p of REGISTRY.values()) {
      assert.ok(p.ka && p.en && p.descriptionKa && p.descriptionEn && ['normal', 'sensitive', 'security', 'admin'].includes(p.level), p.key);
      assert.match(p.key, /^[a-z-]+(\.[a-z]+)+$/);
      if (p.operation !== 'view') assert.ok(withDependencies([p.key]).includes(`${p.module}.view`), p.key);
      // მისანიჭებელი უფლება მხოლოდ მისანიჭებელს შეიძლება მოითხოვდეს
      if (isDelegable(p.key)) assert.ok(withDependencies([p.key]).every(isDelegable), p.key);
    }
    const used = new Set(router.stack.flatMap((l) => l.route?.stack.flatMap((s) => s.handle.permissions || []) || []));
    const inControllers = ['roles.permissions.manage', 'returns.restock'];
    assert.deepEqual(ALL_PERMISSIONS.filter((p) => !used.has(p) && !inControllers.includes(p)), []);
    for (const s of new Set(Object.values(ORDER_TRANSITIONS).flatMap((flow) => Object.values(flow).flat()))) if (s !== 'cancelled') assert.ok(REGISTRY.has(`orders.status.${s}`), s);
    assert.equal(new Set(MODULES.map((m) => m.key)).size, MODULES.length);
  });

  test('მენეჯერის უფლებები ზუსტად ემთხვევა წინა ვერსიისას', () => {
    const { permissions } = DEFAULT_ROLES.find((r) => r.key === 'manager');
    const outside = ALL_PERMISSIONS.filter((p) => !permissions.includes(p));
    // წინა ვერსია: products.delete, settings.manage, customers.manage, staff.manage, staff.mfa-reset — მხოლოდ ადმინისტრატორი
    // ახალი უფლებები (optIn) მენეჯერს თავისით არ ემატება
    assert.equal(permissions.length, 58);
    assert.ok(outside.every((p) => REGISTRY.get(p).optIn || p === 'products.delete' || p === 'settings.update' || /^(customers|staff|roles|audit|transactions|refunds|returns|return-reasons|shipping-methods|shipping-locations|pickup-locations|payment-methods|pages|faq|homepage|media|notifications)\./.test(p)), outside.join());
    assert.deepEqual(permissions, withDependencies(permissions));
    assert.deepEqual([...managerRole.permissions].sort(), [...permissions].sort());
  });

  test('სერვერის გაშვება roles კოლექციას არ ქმნის', () => {
    assert.deepEqual([h.Role.schema.get('autoCreate'), h.Role.schema.get('autoIndex')], [false, false]);
  });
});

describe('როლების მართვა', () => {
  test('შექმნა: უფლებების გარეშე და გათიშული; იდენტიფიკატორი, დასახელება, შემოწმებები', async () => {
    const { status, data } = await create({ name: 'საწყობის ოპერატორი', description: 'მარაგი', isSystem: true, isProtected: true, version: 9, createdBy: null });
    assert.equal(status, 201);
    assert.deepEqual([data.key, data.permissions, data.isActive, data.isSystem, data.isProtected, data.version, data.staffCount], ['satsqobis-operatori', [], false, false, false, 1, 0]);
    assert.equal(data.createdBy._id, String(admin.user._id));
    assert.deepEqual(code(await create({ name: '  საწყობის   ოპერატორი ' })), [409, 'ROLE_NAME_TAKEN']);
    assert.deepEqual(code(await create({ name: ' ' })), [400, 'ROLE_NAME_REQUIRED']);
    assert.deepEqual(code(await create({ name: 'ა', key: 'satsqobis-operatori' })), [409, 'ROLE_KEY_TAKEN']);
    assert.deepEqual(code(await create({ name: 'ა', key: 'Bad Key' })), [400, 'ROLE_KEY_INVALID']);
    for (const key of ['admin', 'manager', 'administrator']) assert.deepEqual(code(await create({ name: 'ა', key })), [400, 'ROLE_KEY_RESERVED']);
    assert.deepEqual(code(await create({ name: 'ა', permissions: ['orders.view', 'orders.fly'] })), [400, 'PERMISSION_UNKNOWN']);
    assert.deepEqual(code(await create({ name: 'ა', permissions: ['orders.cancel'] })), [400, 'PERMISSION_DEPENDENCY']);
    for (const p of ['roles.create', 'roles.permissions.manage', 'staff.role.assign', 'staff.create']) assert.deepEqual(code(await create({ name: 'ა', permissions: [p] })), [400, 'PERMISSION_NOT_DELEGABLE'], p);
    for (const permissions of ['orders.view', { 0: 'orders.view' }, [{ a: 1 }]]) assert.equal((await create({ name: 'ა', permissions })).status, 400);
    assert.equal((await create({ name: 'Admin' })).data.key, 'role-admin');
    // ერთდროულად: უნიკალურობას ინდექსი იცავს
    const parallel = await Promise.all(Array.from({ length: 4 }, () => h.post('role-create', { name: 'პარალელური' }, as(admin))));
    assert.deepEqual(parallel.map((r) => r.status).sort(), [201, 409, 409, 409]);
  });

  test('რედაქტირება: ველები, უფლებების დამატება და მოხსნა, ვერსია, აუდიტი', async () => {
    const role = await h.makeRole(['products.view']);
    const update = async (body) => h.put(`role-update/${role._id}`, body, as(admin));
    const one = await update({ version: 1, name: 'ახალი სახელი', nameEn: 'New name', description: 'აღწერა', permissions: ['products.view', 'products.update'] });
    assert.deepEqual([one.status, one.data.name, one.data.nameEn, one.data.description, one.data.version, one.data.key], [200, 'ახალი სახელი', 'New name', 'აღწერა', 2, role.key]);
    assert.deepEqual(code(await update({ version: 1, name: 'ძველი ხედვა' })), [409, 'ROLE_CONFLICT']);
    assert.deepEqual(code(await update({ name: 'ვერსიის გარეშე' })), [400, 'ROLE_VERSION_REQUIRED']);
    assert.deepEqual(code(await update({ version: 2, key: 'other' })), [400, 'ROLE_KEY_IMMUTABLE']);
    await update({ version: 2, isProtected: true, isSystem: true, isActive: false, isDeleted: true, permissions: ['products.view'] });
    const saved = await h.Role.findById(role._id).lean();
    assert.deepEqual([saved.isProtected, saved.isSystem, saved.isActive, saved.isDeleted, saved.permissions], [false, false, true, false, ['products.view']]);
    assert.deepEqual((await audit({ action: 'role-permission-grant', role: role._id })).next, ['products.update']);
    const revoked = await audit({ action: 'role-permission-revoke', role: role._id });
    const general = await audit({ action: 'role-update', role: role._id });
    assert.deepEqual([revoked.previous, String(revoked.staff), revoked.result, revoked.requestId === general.requestId], [['products.update'], String(admin.user._id), 'success', true]);
    const race = await Promise.all(['ა', 'ბ'].map((s) => update({ version: 3, name: `რბოლა ${s}` })));
    assert.deepEqual(race.map((r) => r.status).sort(), [200, 409]);
    for (const id of ['nope', '507f1f77bcf86cd799439011']) assert.equal((await h.put(`role-update/${id}`, { version: 1 }, as(admin))).status, 404);
  });

  test('სია: ძებნა, ფილტრები, გვერდები, რაოდენობები; დეტალები', async () => {
    const role = await h.makeRole(['orders.view'], { name: 'ძებნა.*', nameKey: 'ძებნა.*', isActive: false });
    const s = await h.makeStaff({ role });
    const list = async (q) => (await h.get(`role-list?${q}`, as(admin))).data;
    assert.deepEqual((await list(`search=${encodeURIComponent('ძებნა.*')}`)).items.map((r) => [r.key, r.staffCount, r.permissionCount]), [[role.key, 1, 1]]);
    assert.deepEqual((await list('type=system')).items.map((r) => r.key), ['admin', 'manager']);
    assert.ok((await list('type=custom&status=inactive')).items.every((r) => !r.isSystem && !r.isActive));
    const paged = await list('limit=1&page=2');
    assert.deepEqual([paged.items.length, paged.page, paged.pages === paged.total], [1, 2, true]);
    const details = (await h.get(`role-details/${role._id}`, as(admin))).data;
    assert.deepEqual(details.staff.map((x) => x._id), [String(s.user._id)]);
    const viewer = await h.makeStaff({ permissions: ['roles.view'] });
    const seen = (await h.get(`role-details/${role._id}`, as(viewer))).data;
    assert.deepEqual([seen.staff, seen.staffCount], [null, 1]);
    assert.equal((await h.get('permission-list', as(viewer))).data.total, ALL_PERMISSIONS.length);
    for (const [method, path] of [['post', 'role-create'], ['put', `role-update/${role._id}`], ['put', `role-status-update/${role._id}`], ['post', `role-duplicate/${role._id}`]]) {
      assert.equal((await h[method](path, { name: 'x', version: 1, isActive: true }, as(viewer))).status, 403, path);
    }
    assert.equal((await h.del(`role-delete/${role._id}`, as(viewer))).status, 403);
  });

  test('დუბლირება: მხოლოდ მისანიჭებელი უფლებები, გათიშული, ნიშნებისა და თანამშრომლების გარეშე', async () => {
    const copy = (await h.post(`role-duplicate/${adminRole._id}`, { stepUp }, as(admin))).data;
    assert.deepEqual([copy.isActive, copy.isSystem, copy.isProtected, copy.staffCount], [false, false, false, 0]);
    assert.deepEqual(copy.permissions, ALL_PERMISSIONS.filter(isDelegable));
    assert.notEqual(copy.key, 'admin');
    const [a, b] = [await h.post(`role-duplicate/${managerRole._id}`, { stepUp }, as(admin)), await h.post(`role-duplicate/${managerRole._id}`, { stepUp }, as(admin))];
    assert.ok(a.data.name !== b.data.name && a.data.key !== b.data.key);
    assert.deepEqual(code(await h.post(`role-duplicate/${managerRole._id}`, { name: a.data.name }, as(admin))), [409, 'ROLE_NAME_TAKEN']);
  });

  test('წაშლა: მინიჭებული როლი არ იშლება; წაშლილი აღარ ჩანს, არ ენიჭება და გასაღები არ მეორდება', async () => {
    const role = await h.makeRole(['orders.view']);
    const s = await h.makeStaff({ role });
    const refused = await h.del(`role-delete/${role._id}`, as(admin));
    assert.deepEqual([...code(refused), refused.data.staffCount], [409, 'ROLE_ASSIGNED', 1]);
    assert.equal((await h.get('order-list', as(s))).status, 200);
    await h.put(`admin-user-role-update/${s.user._id}`, { roleId: managerRole._id, stepUp }, as(admin));
    assert.equal((await h.del(`role-delete/${role._id}`, as(admin))).status, 200);
    assert.equal((await h.get(`role-details/${role._id}`, as(admin))).status, 404);
    assert.deepEqual(code(await h.put(`admin-user-role-update/${s.user._id}`, { roleId: role._id }, as(admin))), [400, 'ROLE_INVALID']);
    const record = await h.Role.findById(role._id).lean();
    assert.deepEqual([record.isDeleted, record.isActive], [true, false]);
    assert.deepEqual(code(await create({ name: 'სხვა', key: role.key })), [409, 'ROLE_KEY_TAKEN']);
    assert.equal((await create({ name: role.name })).status, 201); // დასახელება თავისუფლდება
    // წაშლილ როლზე მიბმული ჩანაწერი წვდომას არ იძლევა
    await h.StaffUser.updateOne({ _id: s.user._id }, { $set: { roleId: role._id } });
    assert.equal((await h.get('order-list', as(s))).status, 401);
  });

  test('ერთდროული მინიჭება და წაშლა: წაშლილი როლი თანამშრომელს არ რჩება', async () => {
    for (let i = 0; i < 8; i++) {
      const role = await h.makeRole(['orders.view']);
      const s = await h.makeStaff({ role: managerRole });
      await Promise.all([h.del(`role-delete/${role._id}`, as(admin)), h.put(`admin-user-role-update/${s.user._id}`, { roleId: role._id, stepUp }, as(admin))]);
      const [r, u] = await Promise.all([h.Role.findById(role._id).lean(), h.StaffUser.findById(s.user._id).lean()]);
      assert.ok(!(r.isDeleted && String(u.roleId) === String(role._id)));
    }
  });
});

describe('დაცული ადმინისტრატორი', () => {
  test('როლი არ იცვლება, არ ითიშება, არ იშლება — მცდელობა აუდიტშია', async () => {
    const id = adminRole._id;
    const attempts = [
      await h.put(`role-update/${id}`, { version: 1, name: 'სხვა', stepUp }, as(admin)),
      await h.put(`role-update/${id}`, { version: 1, permissions: [], stepUp }, as(admin)),
      await h.put(`role-status-update/${id}`, { isActive: false, stepUp }, as(admin)),
      await h.del(`role-delete/${id}`, as(admin)),
    ];
    for (const r of attempts) assert.deepEqual(code(r), [403, 'ROLE_PROTECTED']);
    assert.deepEqual((await h.Role.findById(id).lean()), adminRole.toObject());
    assert.equal((await audit({ action: 'role-delete', target: String(id) })).result, 'denied');
    assert.deepEqual((await h.get('admin-auth-profile', as(admin))).data.permissions, ALL_PERMISSIONS);
  });

  test('ბაზაში ხელით ჩაწერილი უფლება ვერც ადმინისტრატორს აკლებს და ვერც სხვას აძლევს აკრძალულს', async () => {
    await h.Role.collection.updateOne({ _id: adminRole._id }, { $set: { permissions: ['orders.view'] } });
    assert.equal((await h.get('admin-auth-profile', as(admin))).data.permissions.length, ALL_PERMISSIONS.length);
    await h.Role.collection.updateOne({ _id: adminRole._id }, { $set: { permissions: [] } });
    const fake = await h.makeStaff({ role: await h.makeRole([], { permissions: ['roles.create', 'staff.role.assign', 'orders.view', 'nope'] }) });
    assert.deepEqual((await h.get('admin-auth-profile', as(fake))).data.permissions, ['orders.view']);
    assert.equal((await h.post('role-create', { name: 'ესკალაცია' }, as(fake))).status, 403);
  });

  test('ბოლო ადმინისტრატორი რჩება — პარალელური ჩამორთმევა, გათიშვა და წაშლა', async () => {
    const all = await h.StaffUser.find({ roleId: adminRole._id }).distinct('_id');
    await h.StaffUser.updateMany({ _id: { $in: all } }, { $set: { isActive: false } });
    for (let i = 0; i < 5; i++) {
      const [a, b] = [await h.makeStaff(), await h.makeStaff()];
      const demote = async (who, target) => h.put(`admin-user-role-update/${target.user._id}`, { roleId: managerRole._id, stepUp }, as(who));
      const second = [() => demote(b, a), () => h.put(`admin-user-status-update/${a.user._id}`, { isActive: false, stepUp }, as(b)), () => h.del(`admin-user-delete/${a.user._id}`, { ...as(b), body: { stepUp } })][i % 3];
      const results = await Promise.all([demote(a, b), second()]);
      assert.ok((await h.StaffUser.countDocuments({ roleId: adminRole._id, isActive: true })) >= 1, results.map((r) => r.status).join());
      await h.StaffUser.updateMany({ _id: { $in: [a.user._id, b.user._id] } }, { $set: { isActive: false } });
    }
    await h.StaffUser.updateMany({ _id: { $in: all } }, { $set: { isActive: true } });
  });

  test('მინიჭება და ჩამორთმევა: დადასტურება პაროლით; საკუთარი როლი არ იცვლება', async () => {
    const s = await h.makeStaff({ role: 'manager' });
    const assign = (roleId, confirmed) => h.put(`admin-user-role-update/${s.user._id}`, { roleId, stepUp: confirmed }, as(admin));
    assert.deepEqual(code(await assign(adminRole._id)), [403, 'STEP_UP_REQUIRED']);
    assert.equal((await assign(adminRole._id, stepUp)).data.role.key, 'admin');
    const record = await audit({ action: 'admin-user-role-update', target: String(s.user._id) });
    assert.deepEqual([record.previous.key, record.next.key, String(record.role)], ['manager', 'admin', String(adminRole._id)]);
    assert.deepEqual(code(await assign(managerRole._id)), [403, 'STEP_UP_REQUIRED']);
    assert.equal((await assign(managerRole._id, stepUp)).status, 200);
    assert.deepEqual(code(await h.put(`admin-user-role-update/${admin.user._id}`, { roleId: managerRole._id, stepUp }, as(admin))), [409, 'OWN_ACCOUNT']);
    const body = { firstName: 'ახ', email: 'new-admin@example.com', password: 'Temp0rary', roleId: adminRole._id };
    assert.deepEqual(code(await h.post('admin-user-create', body, as(admin))), [403, 'STEP_UP_REQUIRED']);
    assert.equal(await h.StaffUser.exists({ email: body.email }), null);
    assert.equal((await h.post('admin-user-create', { ...body, stepUp }, as(admin))).status, 201);
    assert.ok(await audit({ action: 'admin-user-role-assign', role: adminRole._id }));
  });
});

describe('წვდომა', () => {
  test('თითო endpoint თავის უფლებას ითხოვს: უფლებების გარეშე ყველგან 403, კლიენტს — 401', async () => {
    const nobody = await h.makeStaff({ permissions: [] });
    const buyer = await h.makeBuyer();
    const id = '507f1f77bcf86cd799439011';
    let checked = 0;
    for (const { route } of router.stack.filter((l) => l.route)) {
      const guard = route.stack.map((l) => l.handle).find((f) => f.permissions);
      if (!guard) continue;
      const path = `/api${route.path.replace(/:\w+/g, id)}`;
      const method = route.stack[0].method.toUpperCase();
      const body = method === 'GET' ? undefined : { permissions: ALL_PERMISSIONS, role: 'admin', isAdministrator: true };
      assert.deepEqual(code(await h.call(method, path, { ...as(nobody), body })), [403, 'FORBIDDEN'], path);
      assert.equal((await h.call(method, path, { ...as(buyer), body })).status, 401, path);
      checked += 1;
    }
    assert.ok(checked > 60, String(checked));
    assert.equal((await h.get('admin-auth-profile', as(nobody))).status, 200);
  });

  test('მხოლოდ ნახვა: სია იხსნება, ცვლილება და ექსპორტი — არა', async () => {
    const views = ALL_PERMISSIONS.filter((p) => p.endsWith('.view') && isDelegable(p));
    const viewer = await h.makeStaff({ permissions: views });
    for (const path of ['admin-dashboard', 'product-admin-list', 'category-admin-list', 'brand-admin-list', 'order-list', 'customer-list', 'review-admin-list', 'banner-admin-list', 'campaign-admin-list', 'promo-code-admin-list', 'bundle-admin-list', 'store-settings-full', 'admin-user-list', 'role-list', 'permission-list', 'audit-list']) {
      assert.equal((await h.get(path, as(viewer))).status, 200, path);
    }
    for (const path of ['order-export', 'customer-export', 'audit-export']) assert.equal((await h.get(path, as(viewer))).status, 403, path);
    const denied = await audit({ action: 'customer-export', result: 'denied', staff: viewer.user._id });
    assert.match(denied.details, /customers\.export/);
    const exporter = await h.makeStaff({ permissions: ['customers.export'] });
    await h.makeBuyer();
    const csv = await h.get('customer-export', as(exporter));
    assert.equal(csv.status, 200);
    assert.equal(csv.data.includes(admin.user.email), false);
    // მთავარ გვერდზე მხოლოდ ნებადართული ბლოკებია
    const { data } = await h.get('admin-dashboard', as(await h.makeStaff({ permissions: ['dashboard.view', 'reviews.view'] })));
    assert.deepEqual([data.orders, data.products, data.recentOrders, typeof data.pendingReviews], [null, null, null, 'number']);
  });

  test('პროდუქტის ველები: ფასი, მარაგი, სურათები, ვარიანტები, სტატუსი ცალ-ცალკე', async () => {
    const p = await h.makeProduct({ category: category._id, images: ['/api/image/a'], image: '/api/image/a' });
    const path = `product-update/${p._id}`;
    const allowed = {
      'products.update': { name: 'ახალი სახელი', isFeatured: true },
      'products.price.update': { price: 55 },
      'products.stock.update': { stockQuantity: 3 },
      'products.images.manage': { images: [], image: '' },
      'products.deactivate': { isActive: false },
      'products.activate': { isActive: true },
    };
    for (const [permission, body] of Object.entries(allowed)) {
      const others = Object.keys(allowed).filter((x) => x !== permission);
      const without = await h.makeStaff({ permissions: others });
      assert.deepEqual(code(await h.put(path, body, as(without))), [403, 'FORBIDDEN'], `${permission} აკლია`);
      assert.equal((await h.put(path, body, as(await h.makeStaff({ permissions: [permission] })))).status, 200, permission);
    }
    const editor = await h.makeStaff({ permissions: ['products.update'] });
    const now = (await h.get(`product-admin-details/${p._id}`, as(editor))).data;
    // უცვლელი ფასი და მარაგი უარს არ იწვევს; დამალული ცვლილება — კი, და არაფერი ინახება
    assert.equal((await h.put(path, { ...now, brand: null, category: category._id, name: 'სხვა' }, as(editor))).status, 200);
    for (const extra of [{ price: 1 }, { oldPrice: 999, onSale: true }, { stockQuantity: 0 }, { inStock: false }, { stockQuantity: '' }, { variants: [{ options: [{ key: 'ფერი', value: 'შავი' }], price: 1, stockQuantity: 9 }] }]) {
      assert.equal((await h.put(path, { name: 'გვერდის ავლა', ...extra }, as(editor))).status, 403, JSON.stringify(extra));
    }
    const saved = await h.Product.findById(p._id);
    assert.deepEqual([saved.name, saved.price, saved.stockQuantity, saved.variants.length], ['სხვა', 55, 3, 0]);
  });

  test('ვარიანტის ფასი და მარაგი; გამოტოვებული ველი უცვლელია', async () => {
    const option = (value) => [{ key: 'ფერი', value }];
    const p = await h.makeProduct({ category: category._id, variants: [{ options: option('შავი'), price: 100, stockQuantity: 5, sku: 'V1' }] });
    const [v] = p.variants;
    const put = (variants, s) => h.put(`product-update/${p._id}`, { variants }, as(s));
    const row = { _id: v._id, options: option('შავი') };
    const variants = await h.makeStaff({ permissions: ['products.variants.manage'] });
    const price = await h.makeStaff({ permissions: ['products.price.update'] });
    assert.equal((await put([{ ...row, price: 1 }], variants)).status, 403);
    assert.equal((await put([{ ...row, stockQuantity: 99 }], variants)).status, 403);
    assert.equal((await put([row, { options: option('თეთრი'), price: 1, stockQuantity: 0 }], variants)).status, 403); // ახალ ვარიანტს ფასი სჭირდება
    assert.equal((await put([{ ...row, options: option('ლურჯი') }], variants)).status, 200);
    assert.equal((await put([{ _id: v._id, price: 80 }], price)).status, 200);
    assert.equal((await put([], price)).status, 403);
    const saved = (await h.Product.findById(p._id)).variants[0];
    assert.deepEqual([saved.options[0].value, saved.price, saved.stockQuantity, saved.sku], ['ლურჯი', 80, 5, 'V1']);
  });

  test('დამატება გააქტიურების უფლების გარეშე — გამორთული', async () => {
    const s = await h.makeStaff({ permissions: ['products.create', 'categories.create', 'banners.create'] });
    const product = { name: 'ახალი', price: 10, category: category._id };
    const created = await h.post('product-create', product, as(s));
    assert.deepEqual([created.status, created.data.isActive], [201, false]);
    for (const extra of [{ isActive: true }, { stockQuantity: 5 }, { images: ['/api/image/x'] }]) assert.equal((await h.post('product-create', { ...product, ...extra }, as(s))).status, 403, JSON.stringify(extra));
    assert.equal((await h.post('category-create', { name: 'დამალული' }, as(s))).data.isActive, false);
    assert.equal((await h.post('category-create', { name: 'ხილული', isActive: true }, as(s))).status, 403);
    const banner = (await h.post('banner-create', { title: 'ბანერი' }, as(s))).data;
    assert.equal(banner.isActive, false);
    const activator = await h.makeStaff({ permissions: ['banners.activate'] });
    assert.equal((await h.put(`banner-update/${banner._id}`, { isActive: true, title: 'შეცვლილი' }, as(activator))).status, 403);
    assert.equal((await h.put(`banner-update/${banner._id}`, { isActive: true }, as(activator))).status, 200);
    assert.equal((await h.put(`banner-update/${banner._id}`, { isActive: false }, as(activator))).status, 403);
  });

  test('შეკვეთა: სტატუსი და გაუქმება დამოუკიდებელია; გაუქმებული საბოლოოა, მარაგი ბრუნდება', async () => {
    const p = await h.makeProduct({ category: category._id });
    const buyer = await h.makeBuyer();
    const { _id } = (await h.post('order-create', orderBody([line(p, 2)]), as(buyer))).data;
    const status = (value, s) => h.put(`order-status-update/${_id}`, { status: value }, as(s));
    const clerk = await h.makeStaff({ permissions: ['orders.status.processing'] });
    const canceller = await h.makeStaff({ permissions: ['orders.cancel'] });
    assert.deepEqual((await h.get(`order-admin-details/${_id}`, as(clerk))).data.allowedTransitions, ['processing']);
    assert.deepEqual((await h.get(`order-admin-details/${_id}`, as(canceller))).data.allowedTransitions, ['cancelled']);
    assert.equal((await status('cancelled', clerk)).status, 403);
    assert.equal((await status('processing', canceller)).status, 403);
    assert.equal((await status('processing', clerk)).status, 200);
    assert.equal((await status('shipped', clerk)).status, 403);
    assert.equal((await status('shipped', canceller)).status, 403);
    assert.equal((await status('cancelled', canceller)).status, 200);
    assert.equal((await h.Product.findById(p._id)).stockQuantity, 10);
    assert.deepEqual(code(await status('processing', admin)), [409, 'ORDER_CANCELLED']);
    assert.equal((await h.get(`order-admin-details/${_id}`, as(await h.makeStaff({ permissions: ['orders.view'] })))).status, 403);
  });

  test('შეფასება, კლიენტის სტატუსი', async () => {
    const buyer = await h.makeBuyer();
    const p = await h.makeProduct({ category: category._id });
    await h.post(`review-create/${p._id}`, { rating: 5 }, as(buyer));
    const review = await h.Review.findOne({ product: p._id });
    const approver = await h.makeStaff({ permissions: ['reviews.approve'] });
    for (const status of ['rejected', 'pending']) assert.equal((await h.put(`review-moderate/${review._id}`, { status }, as(approver))).status, 403);
    assert.equal((await h.put(`review-moderate/${review._id}`, { status: 'approved' }, as(approver))).status, 200);
    assert.equal((await h.del(`review-delete/${review._id}`, as(approver))).status, 403);
    const s = await h.makeStaff({ permissions: ['customers.deactivate'] });
    assert.equal((await h.get(`customer-details/${buyer.user._id}`, as(s))).data.orders, null);
    assert.equal((await h.put(`customer-status-update/${buyer.user._id}`, { isActive: false }, as(s))).status, 200);
    assert.equal((await h.put(`customer-status-update/${buyer.user._id}`, { isActive: true }, as(s))).status, 403);
  });

  test('ანგარიშების მართვის უფლება უფრო ძლიერ ანგარიშზე არ მოქმედებს', async () => {
    const support = await h.makeStaff({ permissions: ['staff.update', 'staff.password.reset', 'staff.mfa.reset', 'staff.deactivate', 'staff.delete', 'staff.sessions.revoke'] });
    const manager = await h.makeStaff({ role: 'manager' });
    const weak = await h.makeStaff({ permissions: ['staff.view'] });
    const actions = (id) => [
      ['put', `admin-user-update/${id}`, { email: `stolen-${id}@example.com` }],
      ['post', `admin-user-password-reset/${id}`, {}],
      ['put', `admin-user-password-expire/${id}`, {}],
      ['post', `admin-user-mfa-reset/${id}`, { reason: 'დაკარგა', password: PASSWORD, code: h.otp() }],
      ['put', `admin-user-status-update/${id}`, { isActive: false }],
      ['post', `admin-user-sessions-revoke/${id}`, {}],
    ];
    for (const target of [admin, manager]) {
      for (const [method, path, body] of actions(target.user._id)) assert.deepEqual(code(await h[method](path, body, as(support))), [403, 'STAFF_PROTECTED'], path);
      assert.deepEqual(code(await h.del(`admin-user-delete/${target.user._id}`, as(support))), [403, 'STAFF_PROTECTED']);
    }
    for (const id of [support.user._id, weak.user._id, admin.user._id]) assert.equal((await h.put(`admin-user-role-update/${id}`, { roleId: adminRole._id, stepUp }, as(support))).status, 403);
    assert.equal((await h.post('admin-user-create', { firstName: 'ა', email: 'esc@example.com', password: 'Temp0rary', roleId: adminRole._id, role: 'admin' }, as(support))).status, 403);
    // როლი სხვა endpoint-იდან ვერ შეიცვლება
    assert.equal((await h.put(`admin-user-update/${weak.user._id}`, { firstName: 'ბ', roleId: adminRole._id, role: 'admin', mfaEnabled: false }, as(support))).status, 200);
    const same = await h.StaffUser.findById(weak.user._id);
    assert.deepEqual([String(same.roleId), same.mfaEnabled], [String(weak.role._id), true]);
    assert.equal((await h.post(`admin-user-password-reset/${weak.user._id}`, { stepUp }, as(support))).status, 200);
    assert.equal((await h.get(`admin-user-details/${weak.user._id}`, as(support))).data.activity, null); // აუდიტის უფლება არ აქვს
  });
});

describe('ცვლილება მაშინვე მოქმედებს', () => {
  test('უფლების დამატება და მოხსნა არსებულ სესიაზე; ტოკენში ჩაწერილი უფლება არ ითვლება', async () => {
    const role = await h.makeRole(['orders.view']);
    const s = await h.makeStaff({ role });
    const { sid } = jwt.decode(s.token);
    const claims = { token: jwt.sign({ id: s.user._id, sid, role: 'admin', permissions: ALL_PERMISSIONS }, staffSecret, { audience: jwt.decode(s.token).aud }) };
    assert.equal((await h.get('admin-auth-profile', claims)).status, 200);
    assert.equal((await h.get('customer-list', claims)).status, 403);
    assert.equal((await h.get('order-list', as(s))).status, 200);
    assert.equal((await h.get('review-admin-list', as(s))).status, 403);
    await h.put(`role-update/${role._id}`, { version: 1, permissions: ['reviews.view'] }, as(admin));
    assert.equal((await h.get('order-list', as(s))).status, 403);
    assert.equal((await h.get('review-admin-list', as(s))).status, 200);
    assert.deepEqual((await h.get('admin-auth-profile', as(s))).data.permissions, ['reviews.view']);
    // სხვა როლზე გადაყვანა — სესია რჩება, უფლებები იცვლება
    await h.put(`admin-user-role-update/${s.user._id}`, { roleId: managerRole._id, stepUp }, as(admin));
    assert.equal((await h.get('order-list', as(s))).status, 200);
  });

  test('გათიშვა: სესიები და შესვლა მაშინვე წყდება, მინიჭება რჩება, ახალი მინიჭება აკრძალულია', async () => {
    const role = await h.makeRole(['orders.view']);
    const s = await h.makeStaff({ role });
    await h.StaffTrustedDevice.create({ staff: s.user._id, tokenHash: 'x'.repeat(64), deviceName: 'Chrome', expiresAt: new Date(Date.now() + 1e7) }).catch(() => {});
    const devices = await h.StaffTrustedDevice.countDocuments({ staff: s.user._id, revokedAt: null });
    const off = await h.put(`role-status-update/${role._id}`, { isActive: false }, as(admin));
    assert.deepEqual([off.status, off.data.isActive, off.data.staffCount], [200, false, 1]);
    assert.equal((await h.get('order-list', as(s))).status, 401);
    assert.equal(await h.StaffSession.countDocuments({ staff: s.user._id }), 0);
    assert.equal(await h.StaffTrustedDevice.countDocuments({ staff: s.user._id, revokedAt: null }), devices);
    assert.deepEqual(code(await h.post('admin-auth-login', { email: s.user.email, password: PASSWORD })), [403, 'ROLE_INACTIVE']);
    assert.equal((await h.post('admin-auth-login', { email: s.user.email, password: 'wrong' })).status, 401); // სტატუსი პაროლის გარეშე არ ჩანს
    const kept = (await h.get('admin-user-list', as(admin))).data.find((u) => u._id === String(s.user._id));
    assert.deepEqual([kept.role._id, kept.role.isActive], [String(role._id), false]);
    const other = await h.makeStaff({ role: 'manager' });
    assert.deepEqual(code(await h.put(`admin-user-role-update/${other.user._id}`, { roleId: role._id }, as(admin))), [409, 'ROLE_INACTIVE']);
    assert.deepEqual(code(await h.post('admin-user-create', { firstName: 'ა', email: 'off-role@example.com', password: 'Temp0rary', roleId: role._id }, as(admin))), [409, 'ROLE_INACTIVE']);
    assert.ok(await audit({ action: 'role-deactivate', role: role._id }));
    await h.put(`role-status-update/${role._id}`, { isActive: true }, as(admin));
    assert.equal((await h.staffLogin(s.user.email)).status, 200);
    assert.equal((await h.get('order-list', as(s))).status, 401); // ძველი სესია არ ცოცხლდება
  });

  test('როლის გარეშე ანგარიში: ძველი role ველი წვდომას არ იძლევა', async () => {
    const s = await h.makeStaff();
    await h.StaffUser.collection.updateOne({ _id: s.user._id }, { $unset: { roleId: 1 }, $set: { role: 'admin' } });
    for (const path of ['admin-auth-profile', 'order-list', 'admin-user-list']) assert.equal((await h.get(path, as(s))).status, 401);
    assert.deepEqual(code(await h.post('admin-auth-login', { email: s.user.email, password: PASSWORD })), [403, 'ROLE_INACTIVE']);
  });
});

describe('აუდიტი', () => {
  test('სია, ფილტრები, დეტალები, ექსპორტი; ჩანაწერი უცვლელია', async () => {
    const role = await h.makeRole([]);
    await h.put(`role-update/${role._id}`, { version: 1, description: '=1+1', permissions: ['orders.view'] }, as(admin));
    const record = await audit({ action: 'role-permission-grant', role: role._id });
    const list = (await h.get('audit-list?action=role-permission', as(admin))).data;
    assert.ok(list.items.length && list.items.every((a) => a.action.startsWith('role-permission') && a.ip === undefined && a.next === undefined));
    assert.ok((await h.get('audit-list?result=denied', as(admin))).data.items.every((a) => a.result === 'denied'));
    assert.equal((await h.get('audit-list?from=2020-01-01&to=2020-01-02', as(admin))).data.total, 0);
    assert.deepEqual((await h.get(`audit-details/${record._id}`, as(admin))).data.next, ['orders.view']);
    assert.equal((await h.get(`audit-details/${record._id}`, as(await h.makeStaff({ permissions: ['audit.view'] })))).status, 403);
    const csv = await h.get('audit-export?action=role-', as(admin));
    assert.ok(csv.status === 200 && csv.data.includes('role-permission-grant'));
    for (const [method, path] of [['PUT', 'audit-update'], ['DELETE', 'audit-delete']]) assert.equal((await h.call(method, `${path}/${record._id}`, { ...as(admin), body: {} })).status, 404);
    await assert.rejects(h.StaffAudit.deleteOne({ _id: record._id }), /უცვლელია/);
    await assert.rejects(h.StaffAudit.updateMany({}, { action: 'x' }), /უცვლელია/);
    await assert.rejects(h.StaffAudit.findById(record._id).then((d) => Object.assign(d, { action: 'x' }).save()), /უცვლელია/);
    assert.equal(/\$2[aby]\$|mfaSecret|eyJ/.test(JSON.stringify(await h.StaffAudit.find().lean())), false);
  });

  test('მგრძნობიარე მოქმედებები იზღუდება', async () => {
    process.env.TEST_RATE_LIMITS = 'true';
    const s = await h.makeStaff();
    const results = await Promise.all(Array.from({ length: 62 }, () => h.post('role-create', { name: '' }, as(s))));
    delete process.env.TEST_RATE_LIMITS;
    assert.equal(results.filter((r) => r.status === 429).length, 2);
  });
});
