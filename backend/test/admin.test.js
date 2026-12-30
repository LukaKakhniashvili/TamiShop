const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');
const { csvCell } = require('../utils/csv');
const { line, orderBody } = h;

let cat, admin, manager, buyer;
before(async () => {
  await h.start();
  cat = (await h.makeCategory())._id;
  admin = await h.makeStaff({ role: 'admin', firstName: 'გია', lastName: 'ადმინი' });
  manager = await h.makeStaff({ role: 'manager' });
  buyer = await h.makeBuyer();
});
after(h.stop);

const makeOrder = async (extra, fields) => {
  const p = await h.makeProduct({ category: cat, ...fields });
  const r = await h.post('order-create', orderBody([line(p, 2)], extra), { token: buyer.token });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  return { order: r.data, product: p };
};
const setStatus = (id, status, extra, token = admin.token) => h.put(`order-status-update/${id}`, { status, ...extra }, { token });
// RFC 4180 parser
const parseCsv = (buffer) => {
  const s = buffer.toString('utf8');
  assert.equal(s.charCodeAt(0), 0xfeff, 'BOM');
  const rows = [[]];
  let cell = '';
  let quoted = false;
  for (let i = 1; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { rows.at(-1).push(cell); cell = ''; } else if (c === '\r' && s[i + 1] === '\n') { rows.at(-1).push(cell); cell = ''; rows.push([]); i++; } else cell += c;
  }
  rows.pop();
  const [head, ...body] = rows;
  body.forEach((r) => assert.equal(r.length, head.length));
  return body.map((r) => Object.fromEntries(head.map((k, i) => [k, r[i]])));
};
const download = async (path, token = admin.token) => {
  // ტექსტური helper BOM-ს ტოვებს — ვკითხულობთ ბაიტებს
  const r = await h.get(path, { token });
  return r.status === 200 ? { ...r, rows: parseCsv(Buffer.from(r.data)) } : r;
};

test('სტატუსები: მხოლოდ თანმიმდევრულად, ისტორიით; გამოტოვება და უკან დაბრუნება უარყოფილია', async () => {
  const { order } = await makeOrder();
  assert.equal((await setStatus(order._id, 'processing', {}, buyer.token)).status, 401);
  assert.equal((await h.put(`order-status-update/${order._id}`, { status: 'processing' })).status, 401);
  assert.equal((await h.get(`order-admin-details/${order._id}`, { token: buyer.token })).status, 401);
  assert.equal((await setStatus(order._id, undefined)).status, 400);
  assert.equal((await setStatus(order._id, 'nope')).status, 400);
  assert.equal((await setStatus('507f1f77bcf86cd799439011', 'processing')).status, 404);
  const flow = ['pending', 'processing', 'shipped', 'completed'];
  for (let i = 0; i < flow.length; i++) {
    const details = (await h.get(`order-admin-details/${order._id}`, { token: manager.token })).data;
    assert.equal(details.status, flow[i]);
    // ready ახალი უფლებაა და მენეჯერს თავისით არ ემატება; დასრულებულ შეკვეთას დაბრუნების პროცესი ემსახურება
    assert.deepEqual(details.allowedTransitions, { pending: ['processing', 'cancelled'], processing: ['shipped', 'cancelled'], shipped: ['completed', 'cancelled'], completed: [] }[flow[i]]);
    for (const s of flow.filter((_, n) => n !== i + 1)) {
      const r = await setStatus(order._id, s);
      assert.deepEqual([r.status, r.data.code], [409, 'INVALID_STATUS_TRANSITION'], `${flow[i]} → ${s}`);
    }
    if (flow[i + 1]) assert.equal((await setStatus(order._id, flow[i + 1], { currentStatus: flow[i] })).status, 200);
  }
  const { statusHistory, payment } = (await h.get(`order-admin-details/${order._id}`, { token: admin.token })).data;
  assert.equal(payment.status, 'paid'); // კურიერთან გადახდა — ჩაბარებისას
  assert.deepEqual(statusHistory.map((e) => [e.from, e.status]), [[undefined, 'pending'], ['pending', 'processing'], ['processing', 'shipped'], ['shipped', 'completed']]);
  assert.deepEqual([statusHistory[1].admin, statusHistory[1].adminName], [String(admin.user._id), 'გია ადმინი']);
  // ადმინისტრატორის ვინაობა კლიენტს არ ეგზავნება
  for (const path of [`order-details/${order._id}`, 'order-my-list', `payment-status/${order._id}`]) {
    assert.doesNotMatch(JSON.stringify((await h.get(path, { token: buyer.token })).data), /adminName|გია/, path);
  }
});

test('გაუქმება დასრულებამდე ნებისმიერი ეტაპიდან; მარაგი ერთხელ ბრუნდება, გაგზავნილის - მხოლოდ დადასტურებით; აღდგენა შეუძლებელია; გადახდა არ ბრუნდება ავტომატურად', async () => {
  const shipped = ['processing', 'shipped'];
  const cases = [[[], 10], [['processing'], 10], [shipped, 8], [shipped, 10, true], [['processing', 'ready'], 10]];
  for (const [steps, left, stockReturned] of cases) {
    const { order, product } = await makeOrder();
    for (const s of steps) assert.equal((await setStatus(order._id, s)).status, 200);
    const before = (await h.Order.findById(order._id)).payment.status;
    const results = await Promise.all([1, 2, 3].map(() => setStatus(order._id, 'cancelled', { stockReturned })));
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 409, 409]);
    const p = await h.Product.findById(product._id);
    assert.deepEqual([p.stockQuantity, p.reservedQuantity, p.salesCount], [left, 0, 0]);
    const saved = await h.Order.findById(order._id);
    assert.equal(saved.payment.status, before);
    assert.equal(saved.statusHistory.filter((e) => e.status === 'cancelled').length, 1);
    for (const s of ['pending', 'processing', 'shipped', 'completed', 'cancelled']) assert.equal((await setStatus(order._id, s)).data.code, 'ORDER_CANCELLED');
    assert.deepEqual((await h.get(`order-admin-details/${order._id}`, { token: admin.token })).data.allowedTransitions, []);
  }
});

test('დასრულებული შეკვეთა ჩვეულებრივ აღარ უქმდება', async () => {
  const { order, product } = await makeOrder();
  for (const s of ['processing', 'ready', 'shipped', 'completed']) assert.equal((await setStatus(order._id, s)).status, 200, s);
  assert.deepEqual([(await setStatus(order._id, 'cancelled', { stockReturned: true })).data.code, (await h.Product.findById(product._id)).stockQuantity], ['INVALID_STATUS_TRANSITION', 8]);
});

test('პარალელური და მოძველებული სტატუსის ცვლილება უარყოფილია', async () => {
  const { order } = await makeOrder();
  const results = await Promise.all([1, 2, 3, 4].map(() => setStatus(order._id, 'processing')));
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409, 409, 409]);
  assert.equal((await setStatus(order._id, 'cancelled', { currentStatus: 'pending' })).data.code, 'ORDER_STATUS_CONFLICT');
  assert.equal((await h.Order.findById(order._id)).statusHistory.length, 2);
});

test('შეკვეთების CSV: ფილტრები, სრული სია, ქართული, ეკრანირება, ფორმულისგან დაცვა', async () => {
  const { order } = await makeOrder({}, { name: '=HYPERLINK("http://x"), "ციტატა"\nმეორე ხაზი', sku: 'CSV-1' });
  await setStatus(order._id, 'cancelled');
  const many = await h.Order.findById(order._id).lean();
  await h.Order.collection.insertMany(Array.from({ length: 130 }, (_, i) => {
    const { _id, orderNumber, idempotencyKey, ...rest } = many;
    return { ...rest, orderNumber: `AR-BULK-${i}`, status: 'shipped', customerInfo: { ...rest.customerInfo, firstName: 'მასობრივი', lastName: '+cmd' } };
  }));
  for (const [token, status] of [[undefined, 401], [buyer.token, 401], [manager.token, 200]]) assert.equal((await h.get('order-export', { token })).status, status);

  const all = await download('order-export');
  assert.equal(all.rows.length, await h.Order.countDocuments());
  assert.match(all.headers.get('content-disposition'), /filename="arigato_orders_\d{4}-\d\d-\d\d\.csv"/);
  const query = `customer=${encodeURIComponent('მასობრივი')}&status=shipped&paymentMethod=cod&paymentStatus=pay_on_delivery`;
  const bulk = await download(`order-export?${query}&page=2&limit=5`);
  assert.equal(bulk.rows.length, 130);
  assert.equal((await h.get(`order-list?${query}`, { token: admin.token })).data.total, 130);
  const [row] = bulk.rows;
  assert.equal(row['გვარი'], "'+cmd");
  assert.match(row['პროდუქტები'], /^'=HYPERLINK\("http:\/\/x"\), "ციტატა"\nმეორე ხაზი \[CSV-1\] × 2 - 200 ₾$/);
  assert.deepEqual([row['ნივთების რაოდენობა'], row['ქვეჯამი'], row['ვალუტა'], row['ტელეფონი'], row['შეკვეთის სტატუსი']], ['2', '200', 'GEL', '(+995) 599123456', 'გაგზავნილია']);
  assert.equal((await h.get('order-list?phone=599%2012%2034%2056', { token: admin.token })).data.total, await h.Order.countDocuments());
  const empty = await h.get('order-export?customer=zzz', { token: admin.token });
  assert.deepEqual([empty.status, empty.data.code], [404, 'EXPORT_EMPTY']);
});

test('კლიენტების CSV: მხოლოდ customer როლი, მხოლოდ ადმინისტრატორი, საიდუმლო მონაცემების გარეშე', async () => {
  await h.makeUser({ firstName: '@SUM(A1)', email: 'inactive@example.com', isActive: false, resetTokenHash: 'SECRETHASH' });
  for (const [token, status] of [[undefined, 401], [buyer.token, 401], [manager.token, 403]]) assert.equal((await h.get('customer-export', { token })).status, status);
  const { rows, data, headers } = await download('customer-export?role=admin');
  assert.equal(rows.length, await h.User.countDocuments({ role: 'customer' }));
  assert.equal(rows.some((r) => [admin.user.email, manager.user.email].includes(r['ელ. ფოსტა'])), false);
  assert.doesNotMatch(String(data), /\$2[aby]\$|SECRETHASH/);
  assert.match(headers.get('content-disposition'), /arigato_customers_/);
  assert.equal((await h.get(`customer-export?search=${admin.user.email}`, { token: admin.token })).status, 404);
  const inactive = await download('customer-export?status=inactive&search=INACTIVE');
  assert.deepEqual([inactive.rows.length, inactive.rows[0]['სახელი'], inactive.rows[0]['ანგარიშის სტატუსი']], [1, "'@SUM(A1)", 'გამორთული']);
  assert.equal((await h.get('customer-export?from=2099-01-01', { token: admin.token })).status, 404);
});

test('CSV უჯრა', () => {
  assert.deepEqual([csvCell('=1'), csvCell('\t=1'), csvCell(-5), csvCell(null), csvCell('ა;ბ'), csvCell('a"b')], ["'=1", "'\t=1", '-5', '', '"ა;ბ"', '"a""b"']);
});
