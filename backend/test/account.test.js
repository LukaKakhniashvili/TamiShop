const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');
const { line, orderBody } = h;

let cat, staff;
before(async () => {
  await h.start();
  cat = (await h.makeCategory())._id;
  staff = (await h.makeStaff({ role: 'manager' })).token;
});
after(h.stop);

test('სურვილები: დუბლიკატების გარეშე, მოხსნილი პროდუქტი მონიშნულია', async () => {
  const { token } = await h.makeUser();
  const [a, b] = [await h.makeProduct({ category: cat }), await h.makeProduct({ category: cat })];
  await h.post('wishlist-add', { ids: [a._id, a._id, 'junk', '507f1f77bcf86cd799439011'] }, { token });
  const { data } = await h.post('wishlist-add', { ids: [a._id, b._id] }, { token });
  assert.equal(data.ids.length, 2);
  await h.Product.updateOne({ _id: b._id }, { isActive: false });
  const list = (await h.get('wishlist-list', { token })).data;
  assert.deepEqual(list.products.map((p) => p.unavailable), [false, true]);
  assert.equal((await h.del(`wishlist-remove/${a._id}`, { token })).data.ids.length, 1);
});

test('კალათის გაერთიანება: უფრო დიდი რაოდენობა, ხელახლა შესვლა არ აორმაგებს', async () => {
  const { token } = await h.makeUser();
  const [a, b] = [await h.makeProduct({ category: cat }), await h.makeProduct({ category: cat })];
  await h.put('cart-save', { items: [line(a, 3)] }, { token });
  for (let i = 0; i < 2; i++) {
    const { data } = await h.post('cart-merge', { items: [line(a, 1), line(b, 2)] }, { token });
    assert.deepEqual(data.items.map((l) => l.quantity), [3, 2]);
  }
});

test('მისამართები: ერთი ნაგულისხმევი; სხვისი მიუწვდომელია', async () => {
  const { token } = await h.makeUser();
  const other = await h.makeUser();
  const addr = (extra) => ({ city: 'თბილისი', street: 'ჭავჭავაძის 1', ...extra });
  assert.equal((await h.post('address-create', addr({ city: 'Paris' }), { token })).status, 400);
  await h.post('address-create', addr(), { token });
  const { data } = await h.post('address-create', addr({ isDefault: true }), { token });
  assert.deepEqual(data.map((a) => a.isDefault), [false, true]);
  assert.equal((await h.put(`address-update/${data[0]._id}`, addr(), { token: other.token })).status, 404);
  const left = (await h.del(`address-delete/${data[1]._id}`, { token })).data;
  assert.deepEqual(left.map((a) => a.isDefault), [true]);
});

test('შეფასება: მოდერაციამდე არ ჩანს; დადასტურებული შესყიდვა; რეიტინგი რეალურია', async () => {
  const buyer = await h.makeBuyer();
  const p = await h.makeProduct({ category: cat });
  assert.equal((await h.post(`review-create/${p._id}`, { rating: 5 })).status, 401);
  assert.equal((await h.post(`review-create/${p._id}`, { rating: 9 }, { token: buyer.token })).status, 400);
  const order = (await h.post('order-create', orderBody([line(p)]), { token: buyer.token })).data;
  for (const status of ['processing', 'shipped', 'completed']) await h.put(`order-status-update/${order._id}`, { status }, { token: staff });
  assert.equal((await h.post(`review-create/${p._id}`, { rating: 4, text: 'კარგია' }, { token: buyer.token })).status, 201);
  const r = (await h.get(`review-list/${p._id}`, { token: buyer.token })).data;
  assert.equal(r.total, 0);
  assert.equal(r.mine.status, 'pending');
  const [item] = (await h.get('review-admin-list?status=pending', { token: staff })).data.items;
  await h.put(`review-moderate/${item._id}`, { status: 'approved' }, { token: staff });
  const shown = (await h.get(`review-list/${p._id}`)).data;
  assert.deepEqual([shown.total, shown.average, shown.reviews[0].isVerifiedPurchase, shown.reviews[0].user], [1, 4, true, undefined]);
  const details = (await h.get(`product-details/${p._id}`)).data;
  assert.deepEqual([details.rating, details.reviewCount], [4, 1]);
  // რედაქტირება თავიდან გადის მოდერაციას
  await h.post(`review-create/${p._id}`, { rating: 1 }, { token: buyer.token });
  assert.equal((await h.get(`product-details/${p._id}`)).data.reviewCount, 0);
});

test('ბოლოს ნანახი და შეტყობინებების პარამეტრები', async () => {
  const { token } = await h.makeUser();
  const ids = ['507f1f77bcf86cd799439011', '507f1f77bcf86cd799439012'];
  await h.post('viewed-sync', { ids: [ids[0]] }, { token });
  assert.deepEqual((await h.post('viewed-sync', { ids: [ids[1]] }, { token })).data.ids, [ids[1], ids[0]]);
  const r = await h.put('auth-profile-update', { notificationPreferences: { orderUpdates: false } }, { token });
  assert.deepEqual([r.data.notificationPreferences.orderUpdates, r.data.addresses.length], [false, 0]);
});
