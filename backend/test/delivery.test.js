/* ეტაპი A: მიწოდება, გატანა, კალათა და გაფორმება */
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');
const { orderBody, line } = h;

let admin, buyer, loc, product;
const as = () => ({ token: admin.token });
const code = (r) => [r.status, r.data.code];
const quote = (body, opts) => h.post('cart-quote', body, opts).then((r) => r.data);
const option = (q, id) => q.deliveryOptions.find((o) => o.id === id);
const address = (l, extra = {}) => ({ locationId: String(l._id), street: 'სატესტო ქუჩა 1', ...extra });
const place = (body, token = buyer.token) => h.post('order-create', body, { token });

before(async () => {
  await h.start();
  admin = await h.makeStaff();
  buyer = await h.makeBuyer({ address: { city: 'გორი', street: 'პროფილის 1' } });
  const make = (code, type, name, nameEn, parent, extra = {}) => h.Location.create({ code, type, name, nameEn, parent: parent?._id || null, ...extra });
  const ge = await make('ge', 'country', 'საქართველო', 'Georgia');
  const adjara = await make('adjara', 'region', 'აჭარა', 'Adjara', ge);
  const tbilisiRegion = await make('tbilisi-region', 'region', 'თბილისი', 'Tbilisi', ge);
  const tbilisi = await make('tbilisi', 'city', 'თბილისი', 'Tbilisi', tbilisiRegion);
  const batumi = await make('batumi', 'city', 'ბათუმი', 'Batumi', adjara);
  const vake = await make('vake', 'area', 'ვაკე', 'Vake', tbilisi);
  const closed = await make('closed', 'city', 'დახურული', 'Closed', adjara, { deliveryAvailable: false });
  const hidden = await make('hidden', 'city', 'დამალული', 'Hidden', adjara, { isActive: false });
  loc = { ge, adjara, tbilisiRegion, tbilisi, batumi, vake, closed, hidden };
});
after(h.stop);
beforeEach(async () => {
  await h.DeliveryMethod.deleteMany({});
  await h.PickupLocation.deleteMany({});
  await h.StoreSettings.updateOne({ key: 'store' }, { $unset: { commerce: 1, features: 1 } });
  await h.DeliveryMethod.create([
    { code: 'standard', name: 'სტანდარტული', nameEn: 'Standard', fee: 12, freeFrom: 200, minTime: 2, maxTime: 4, order: 1, rates: [{ location: loc.tbilisi._id, fee: 5, minTime: 1, maxTime: 2 }] },
    { code: 'express', name: 'ექსპრესი', nameEn: 'Express', fee: 10, freeFrom: null, minTime: 3, maxTime: 6, timeUnit: 'hours', order: 2, locations: [loc.tbilisi._id] },
    { code: 'pickup', type: 'pickup', name: 'გატანა', nameEn: 'Pickup', fee: 0, order: 3 },
  ]);
  await h.PickupLocation.create({ name: 'ფილიალი', nameEn: 'Branch', address: 'სატესტო 1', addressEn: 'Test 1', city: loc.tbilisi._id, workingHours: '10-19' });
  product = await h.makeProduct({ price: 50, stockQuantity: 100 });
});

test('ლოკაციის ტარიფი საერთოს ანაცვლებს; ზონა, უბანი, დახურული და უცნობი ადგილი', async () => {
  const items = [line(product)];
  const at = (l) => quote({ items, destination: { locationId: String(l._id) } });
  const tbilisi = await at(loc.tbilisi);
  assert.deepEqual([option(tbilisi, 'standard').cost, option(tbilisi, 'standard').estimateEn, option(tbilisi, 'express').cost, option(tbilisi, 'express').estimate], [5, '1-2 business days', 10, '3-6 საათი']);
  assert.equal(option(await at(loc.vake), 'standard').cost, 5); // უბანი ქალაქის ტარიფს იღებს
  const batumi = await at(loc.batumi);
  assert.deepEqual([option(batumi, 'standard').cost, option(batumi, 'express').available, option(batumi, 'express').reason.code], [12, false, 'METHOD_NOT_IN_AREA']);
  assert.equal(option(await at(loc.closed), 'standard').reason.code, 'DESTINATION_UNAVAILABLE');
  assert.equal(option(await quote({ items, destination: { city: 'ატლანტიდა' } }), 'standard').reason.code, 'DESTINATION_UNKNOWN');
  assert.equal(option(await quote({ items, destination: { city: 'თბილისი' } }), 'standard').cost, 5); // ძველი მისამართი მხოლოდ სახელით
  const none = await quote({ items });
  assert.deepEqual([option(none, 'standard').cost, none.total], [12, 62]);
});

test('უფასო მიწოდება ფასდაკლების შემდეგ დარჩენილი ჯამით ითვლება; პრომოკოდი და ტარიფის საკუთარი ზღვარი', async () => {
  await h.PromoCode.create([{ code: 'MINUS10', type: 'percent', value: 10 }, { code: 'FREESHIP', type: 'free_delivery', value: 0 }]);
  const destination = { locationId: String(loc.tbilisi._id) };
  const q = (quantity, promoCode, deliveryMethod = 'standard') => quote({ items: [line(product, quantity)], destination, promoCode, deliveryMethod });
  const at = async (...args) => { const r = await q(...args); return [r.subtotal, r.delivery.cost, r.delivery.discount, r.delivery.freeReason, r.total]; };
  assert.deepEqual(await at(3), [150, 5, 0, null, 155]);
  assert.deepEqual(await at(4), [200, 0, 5, 'threshold', 200]); // ზუსტად ზღვარზე
  assert.deepEqual(await at(4, 'MINUS10'), [180, 5, 0, null, 185]); // 200 - 10% ზღვარს ქვემოთაა
  assert.deepEqual(await at(1, 'FREESHIP', 'express'), [50, 0, 10, 'promo', 50]);
  await h.DeliveryMethod.updateOne({ code: 'standard' }, { $set: { 'rates.0.noFree': true } });
  assert.deepEqual(await at(10), [500, 5, 0, null, 505]);
});

test('ადმინი: ტარიფების კონფლიქტი, დიაპაზონი, ზონის გარეთ ტარიფი, კოდი და ბოლო აქტიური მეთოდი', async () => {
  const std = await h.DeliveryMethod.findOne({ code: 'standard' });
  const update = (body) => h.put(`shipping-method-update/${std._id}`, body, as());
  const rate = (l, fee, extra = {}) => ({ location: String(l._id), fee, ...extra });
  assert.deepEqual(code(await update({ rates: [rate(loc.tbilisi, 5), rate(loc.tbilisi, 7)] })), [400, 'RATE_CONFLICT']);
  assert.equal((await update({ rates: [rate(loc.tbilisi, 5), rate(loc.tbilisi, 7, { isActive: false })] })).status, 200); // გამორთული ტარიფი არ ეჯახება
  assert.deepEqual(code(await update({ locations: [String(loc.batumi._id)], rates: [rate(loc.tbilisi, 5)] })), [400, 'RATE_OUTSIDE_AREA']);
  assert.equal((await update({ fee: -1 })).status, 400);
  assert.equal((await update({ rates: [rate(loc.tbilisi, -1)] })).status, 400);
  assert.equal((await update({ minTime: 5, maxTime: 2 })).status, 400);
  assert.deepEqual(code(await update({ code: 'other' })), [400, 'CODE_LOCKED']);
  assert.equal((await h.DeliveryMethod.findById(std._id)).fee, 12);
  await h.DeliveryMethod.updateMany({ code: { $ne: 'standard' } }, { isActive: false });
  assert.deepEqual(code(await update({ isActive: false })), [409, 'LAST_ACTIVE_METHOD']);
  assert.deepEqual(code(await h.del(`shipping-method-delete/${std._id}`, as())), [409, 'METHOD_ACTIVE']);
  assert.equal((await h.post('shipping-method-create', { code: 'standard', name: 'დუბლი' }, as())).status, 400);
});

test('ლოკაციები: იერარქია, უნიკალურობა, გამოყენებულის წაშლა', async () => {
  const create = (body) => h.post('shipping-location-create', body, as());
  assert.deepEqual(code(await create({ type: 'city', name: 'ქალაქი' })), [400, 'LOCATION_PARENT_INVALID']);
  assert.deepEqual(code(await create({ type: 'region', name: 'x', parent: String(loc.tbilisi._id) })), [400, 'LOCATION_PARENT_INVALID']);
  assert.equal((await create({ type: 'city', name: 'ბათუმი', parent: String(loc.adjara._id) })).status, 400); // იგივე სახელი იმავე მშობელში
  const made = await create({ type: 'city', name: 'ქობულეთი', nameEn: 'Kobuleti', parent: String(loc.adjara._id) });
  assert.deepEqual([made.status, made.data.code], [201, 'kobuleti']);
  assert.deepEqual(code(await h.del(`shipping-location-delete/${loc.tbilisi._id}`, as())), [409, 'LOCATION_IN_USE']);
  assert.equal((await h.del(`shipping-location-delete/${made.data._id}`, as())).status, 200);
  assert.deepEqual(code(await h.put(`shipping-location-update/${loc.adjara._id}`, { type: 'city', parent: String(loc.ge._id) }, as())), [409, 'LOCATION_HAS_CHILDREN']);
  const viewer = await h.makeStaff({ permissions: ['shipping-locations.view'] });
  assert.equal((await h.get('shipping-location-admin-list', viewer)).status, 200);
  assert.equal((await h.post('shipping-location-create', { type: 'country', name: 'x' }, viewer)).status, 403);
});

test('გაფორმების პარამეტრები: ადგილები, გატანა; დამალული არ ჩანს, დახურული მინიშნებით', async () => {
  const { data } = await h.get('order-checkout-options');
  assert.deepEqual(data.regions.map((r) => r.nameEn).sort(), ['Adjara', 'Tbilisi']);
  const city = (name) => data.cities.find((c) => c.nameEn === name);
  assert.deepEqual([city('Hidden'), city('Closed').available, city('Tbilisi').areas[0].nameEn, data.pickupLocations[0].nameEn, data.pickupLocations[0].cityEn], [undefined, false, 'Vake', 'Branch', 'Tbilisi']);
  await h.StoreSettings.updateOne({ key: 'store' }, { $set: { 'features.pickup': false } });
  const off = (await h.get('order-checkout-options')).data;
  assert.deepEqual([off.pickupLocations, off.deliveryMethods.map((m) => m.id)], [[], ['standard', 'express']]);
});

test('შეკვეთა: მისამართის, ტარიფისა და ენის ასლი; შემდგომი ცვლილება ძველ შეკვეთას არ ეხება; შენახული მისამართი უცვლელია', async () => {
  const saved = (await h.post('address-create', { ...address(loc.batumi), label: 'სახლი' }, { token: buyer.token })).data[0];
  const profile = (await h.User.findById(buyer.user._id)).address;
  const body = orderBody([line(product)], { deliveryMethod: 'standard', language: 'en', customerInfo: { firstName: 'ა', lastName: 'ბ', address: address(loc.vake, { building: '5', apartment: '12', floor: '3', details: 'კოდი 1', postalCode: '0179' }), instructions: 'დარეკეთ' } });
  const { status, data } = await place(body);
  assert.equal(status, 201);
  const a = data.customerInfo.address;
  assert.deepEqual([a.countryEn, a.regionEn, a.cityEn, a.areaEn, a.building, a.apartment, a.floor, a.postalCode], ['Georgia', 'Tbilisi', 'Tbilisi', 'Vake', '5', '12', '3', '0179']);
  assert.deepEqual([data.delivery.cost, data.delivery.baseCost, data.delivery.labelEn, data.delivery.estimateEn, data.totalPrice, data.language], [5, 5, 'Standard', '1-2 business days', 55, 'en']);
  await h.DeliveryMethod.updateOne({ code: 'standard' }, { $set: { nameEn: 'Changed', fee: 99, rates: [] } });
  await h.Location.updateOne({ _id: loc.vake._id }, { $set: { nameEn: 'Renamed' } });
  const again = (await h.get(`order-details/${data._id}`, { token: buyer.token })).data;
  assert.deepEqual([again.delivery.labelEn, again.delivery.cost, again.customerInfo.address.areaEn], ['Standard', 5, 'Vake']);
  await h.Location.updateOne({ _id: loc.vake._id }, { $set: { nameEn: 'Vake' } });
  const user = await h.User.findById(buyer.user._id);
  assert.deepEqual([user.addresses.length, String(user.addresses[0]._id), user.addresses[0].city, user.address.city], [1, saved._id, 'ბათუმი', profile.city]);
});

test('გატანა: მისამართი საჭირო არ არის, წერტილი სავალდებულოა და ასლად ინახება; ეტაპები გატანისაა', async () => {
  const info = { firstName: 'ა', lastName: 'ბ' };
  const bad = await place(orderBody([line(product)], { deliveryMethod: 'pickup', customerInfo: info }));
  assert.deepEqual([bad.status, Object.keys(bad.data.fields)], [400, ['pickupLocation']]);
  const [branch] = await h.PickupLocation.find();
  const { status, data } = await place(orderBody([line(product)], { deliveryMethod: 'pickup', pickupLocationId: String(branch._id), customerInfo: info }));
  assert.deepEqual([status, data.delivery.type, data.delivery.pickup.nameEn, data.delivery.cost, data.totalPrice], [201, 'pickup', 'Branch', 0, 50]);
  await h.PickupLocation.updateOne({ _id: branch._id }, { $set: { name: 'სხვა' } });
  const move = (s) => h.put(`order-status-update/${data._id}`, { status: s }, as());
  await move('processing');
  const details = (await h.get(`order-admin-details/${data._id}`, as())).data;
  assert.deepEqual([details.allowedTransitions, details.delivery.pickup.name], [['ready', 'cancelled'], 'ფილიალი']);
  assert.deepEqual(code(await move('shipped')), [409, 'INVALID_STATUS_TRANSITION']);
  for (const s of ['ready', 'completed']) assert.equal((await move(s)).status, 200);
});

test('სერვერი ყველაფერს თავიდან ამოწმებს: შეცვლილი ტარიფი, ფასი, მიუწვდომელი მეთოდი, ყალბი თანხა', async () => {
  const body = (extra) => orderBody([line(product)], { deliveryMethod: 'standard', customerInfo: { firstName: 'ა', lastName: 'ბ', address: address(loc.tbilisi) }, ...extra });
  await h.DeliveryMethod.updateOne({ code: 'standard' }, { $set: { 'rates.0.fee': 7 } });
  const changed = await place(body({ expectedTotal: 55 }));
  assert.deepEqual([...code(changed), changed.data.quote.total], [409, 'PRICE_CHANGED', 57]);
  await h.Product.updateOne({ _id: product._id }, { price: 60 });
  assert.deepEqual(code(await place(body({ expectedTotal: 57 }))), [409, 'PRICE_CHANGED']);
  // კლიენტის საფასური და ჯამი უგულებელყოფილია
  const ok = await place(body({ expectedTotal: 67, delivery: { cost: 0 }, totalPrice: 1 }));
  assert.deepEqual([ok.status, ok.data.totalPrice, ok.data.delivery.cost], [201, 67, 7]);
  const far = await place(body({ deliveryMethod: 'express', customerInfo: { firstName: 'ა', lastName: 'ბ', address: address(loc.batumi) } }));
  assert.deepEqual(code(far), [409, 'DELIVERY_UNAVAILABLE']);
  assert.deepEqual(code(await place(body({ customerInfo: { firstName: 'ა', lastName: 'ბ', address: address(loc.closed) } }))), [409, 'DELIVERY_UNAVAILABLE']);
  assert.equal((await place(body({ deliveryMethod: 'nope' }))).status, 400);
});

test('წესები: მინიმალური თანხა, მაქსიმალური რაოდენობა, სტუმრის კალათა, გამორთული შენიშვნა', async () => {
  const set = (values) => h.StoreSettings.updateOne({ key: 'store' }, { $set: Object.fromEntries(Object.entries(values).map(([k, v]) => [`commerce.${k}`, v])) }, { upsert: true });
  const items = [line(product)];
  await set({ minOrderAmount: 60, maxItemQuantity: 3, checkoutNotes: false });
  assert.equal((await quote({ items })).orderIssue.code, 'MIN_ORDER_AMOUNT');
  const address_ = { firstName: 'ა', lastName: 'ბ', address: address(loc.tbilisi), instructions: 'დამალული' };
  assert.deepEqual(code(await place(orderBody(items, { customerInfo: address_ }))), [409, 'MIN_ORDER_AMOUNT']);
  assert.equal((await quote({ items: [line(product, 4)] })).lines[0].issue.code, 'QUANTITY_LIMIT');
  const made = await place(orderBody([line(product, 2)], { customerInfo: address_ }));
  assert.deepEqual([made.status, made.data.customerInfo.instructions], [201, '']);
  await set({ guestCart: false });
  assert.deepEqual(code(await h.post('cart-quote', { items })), [401, 'LOGIN_REQUIRED']);
  assert.equal((await h.post('cart-quote', { items }, { token: buyer.token })).status, 200);
});

test('ორმაგი გაგზავნა ერთ შეკვეთას ქმნის; კალათა რეზერვს არ აკეთებს', async () => {
  await quote({ items: [line(product, 5)] });
  assert.equal((await h.Product.findById(product._id)).reservedQuantity || 0, 0);
  const body = orderBody([line(product, 2)], { idempotencyKey: 'delivery-test-key-0001', customerInfo: { firstName: 'ა', lastName: 'ბ', address: address(loc.tbilisi) } });
  const results = await Promise.all([1, 2, 3].map(() => place(body)));
  assert.equal(new Set(results.map((r) => r.data._id)).size, 1);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 200, 201]);
  assert.equal((await h.Product.findById(product._id)).reservedQuantity, 2);
});

test('ცარიელი კოლექცია: ძველი კონფიგურაცია მოქმედებს და პირველი ჩანაწერი მიგრაციას ელოდება', async () => {
  await h.DeliveryMethod.deleteMany({});
  const q = await quote({ items: [line(product)], destination: { city: 'თბილისი' } });
  assert.deepEqual(q.deliveryOptions.map((o) => [o.id, o.cost, o.available]), [['standard', 0, true]]);
  assert.deepEqual(code(await h.post('shipping-method-create', { code: 'new', name: 'ახალი' }, as())), [409, 'CONFIG_NOT_MIGRATED']);
});
