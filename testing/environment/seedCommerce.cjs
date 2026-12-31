/*
 * Commerce scenarios for start.cjs. Runs after the API is listening and goes through the real endpoints, so every order, payment, return and
 * notification has a genuine history. All prices, texts and people are development examples, not store data.
 */
module.exports = async ({ req, PASSWORD, api }) => {
  const M = (n) => req('./models/' + n);
  const { signCustomerToken, signStaffToken } = req('./services/tokens');
  const { completeSandboxSession } = req('./services/payments/sandbox');
  const mongoose = req('mongoose');
  const sharp = req('sharp');
  const stepUp = { password: PASSWORD };

  const call = async (method, path, body, token, raw) => {
    const res = await fetch(`${api}/${path}`, {
      method,
      headers: { 'Content-Type': raw || 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: raw ? body : body && JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`SEED ${method} ${path}: ${res.status} ${JSON.stringify(data)}`);
    return data;
  };

  // ---- the release migration, exactly as on a real database, then development values on top
  await req('./utils/migrateCommerce').apply({ log: () => {} });

  // a temporary staff session for the seed only; it is removed at the end
  const { encrypt } = req('./services/staffMfa');
  const role = await M('Role').findOne({ key: 'admin' });
  const _id = new mongoose.Types.ObjectId();
  await M('StaffUser').create({
    _id,
    email: 'operator@arigato.test',
    firstName: 'ოპერატორი',
    lastName: 'ტესტი',
    password: PASSWORD,
    roleId: role._id,
    role: role.key,
    mfaEnabled: true,
    mfaSecretEncrypted: encrypt(_id, req('crypto').randomBytes(20).toString('hex')),
    mfaLastCounter: 0,
  });
  await M('StaffSession').create({ _id: 'seed-session', staff: _id, mfaVerifiedAt: new Date(), mfaMethod: 'totp', expiresAt: new Date(Date.now() + 36e5) });
  const admin = signStaffToken(_id, 'seed-session');
  const as = (method, path, body, raw) => call(method, path, body, admin, raw);

  // ---- delivery
  const cities = Object.fromEntries((await M('Location').find({ type: 'city' }).lean()).map((c) => [c.nameEn, c]));
  const kakheti = await M('Location').findOne({ type: 'region', _id: cities.Telavi.parent }).lean();
  const country = await M('Location').findOne({ type: 'country' }).lean();
  await as('POST', 'shipping-location-create', {
    code: 'tbilisi-vake',
    type: 'area',
    name: 'ვაკე',
    nameEn: 'Vake',
    parent: cities.Tbilisi._id,
    isActive: true,
    deliveryAvailable: true,
  });
  await as('POST', 'shipping-location-create', {
    code: 'tbilisi-saburtalo',
    type: 'area',
    name: 'საბურთალო',
    nameEn: 'Saburtalo',
    parent: cities.Tbilisi._id,
    isActive: true,
    deliveryAvailable: true,
    order: 1,
  });
  await as('PUT', `shipping-location-update/${cities.Mestia._id}`, { deliveryAvailable: false });
  const migrated = await M('DeliveryMethod').findOne({ code: 'standard' });
  const dev = 'სატესტო ტარიფი, არ არის მაღაზიის რეალური ფასი';
  const devEn = 'Development example, not real store pricing';
  const method = (body) =>
    as(...(migrated.code === body.code ? ['PUT', `shipping-method-update/${migrated._id}`] : ['POST', 'shipping-method-create']), {
      isActive: true,
      description: dev,
      descriptionEn: devEn,
      ...body,
    });
  await method({
    code: 'standard',
    type: 'delivery',
    name: 'სტანდარტული მიწოდება',
    nameEn: 'Standard delivery',
    fee: 12,
    freeFrom: 200,
    minTime: 2,
    maxTime: 4,
    timeUnit: 'business_days',
    order: 0,
    locations: [country._id],
    rates: [
      { location: cities.Tbilisi._id, fee: 5, freeFrom: 200, minTime: 1, maxTime: 2, isActive: true },
      { location: kakheti._id, fee: 12, noFree: true, isActive: true },
    ],
  });
  await method({
    code: 'express',
    type: 'delivery',
    name: 'ექსპრეს მიწოდება',
    nameEn: 'Express delivery',
    fee: 10,
    minTime: 2,
    maxTime: 5,
    timeUnit: 'hours',
    order: 1,
    locations: [cities.Tbilisi._id],
    maxOrder: 3000,
  });
  await method({
    code: 'pickup',
    type: 'pickup',
    name: 'მაღაზიიდან გატანა',
    nameEn: 'Store pickup',
    fee: 0,
    minTime: 1,
    maxTime: 1,
    timeUnit: 'business_days',
    order: 2,
  });
  const pickup = await as('POST', 'pickup-location-create', {
    name: 'სატესტო ფილიალი',
    nameEn: 'Demo branch',
    address: 'სატესტო ქუჩა 1',
    addressEn: '1 Demo street',
    city: cities.Tbilisi._id,
    phone: '+995 32 200 00 00',
    workingHours: 'ორშ-შაბ 11:00-19:00',
    workingHoursEn: 'Mon-Sat 11:00-19:00',
    instructions: 'თან იქონიეთ შეკვეთის ნომერი',
    instructionsEn: 'Please bring your order number',
    isActive: true,
  });

  // ---- payment methods
  const methods = Object.fromEntries((await as('GET', 'payment-method-admin-list')).items.map((m) => [m.code, m]));
  await as('PUT', `payment-method-update/card`, {
    ...methods.card,
    nameEn: 'Card payment',
    descriptionEn: 'On the bank page (sandbox)',
    banks: ['BOG', 'TBC'],
    isActive: true,
  });
  await as('PUT', `payment-method-update/cod`, {
    ...methods.cod,
    nameEn: 'Cash on delivery',
    descriptionEn: 'You pay when you receive the order',
    isActive: true,
    maxAmount: 1500,
  });
  await as('PUT', `payment-method-update/bank_transfer`, {
    ...methods.bank_transfer,
    nameEn: 'Bank transfer',
    descriptionEn: 'The order is confirmed after the transfer arrives',
    instructions: 'სატესტო ბანკი\nანგარიში: GE00TEST0000000000000000\nმიმღები: სატესტო კომპანია',
    instructionsEn: 'Demo bank\nAccount: GE00TEST0000000000000000\nRecipient: Demo company',
    isActive: true,
  });

  // ---- media, pages, questions, settings, homepage
  const image = (w, h, background, text) =>
    sharp({ create: { width: w, height: h, channels: 3, background } })
      .composite([
        {
          input: Buffer.from(
            `<svg width="${w}" height="${h}"><text x="50%" y="52%" font-size="${Math.round(h / 7)}" font-family="Arial" font-weight="bold" fill="#fff" text-anchor="middle">${text}</text></svg>`,
          ),
        },
      ])
      .png()
      .toBuffer();
  const upload = async (name, folder, ...args) => as('POST', `media-upload?name=${name}&folder=${folder}`, await image(...args), 'image/png');
  const wide = await upload('demo-campaign-wide.png', 'homepage', 1600, 420, '#1f3a5f', 'DEMO CAMPAIGN');
  const tall = await upload('demo-campaign-mobile.png', 'homepage', 900, 700, '#1f3a5f', 'DEMO');
  await upload('demo-spare.png', 'catalog', 800, 800, '#5b3a75', 'SPARE');
  const url = (m) => m.url || `/api/image/${m._id || m.id}`;

  for (const p of await as('GET', 'page-admin-list'))
    if (['delivery', 'returns', 'terms', 'privacy'].includes(p.slug) && p.status === 'draft') await as('POST', `page-publish/${p._id}`, {});
  const guide = await as('POST', 'page-create', {
    slug: 'size-guide',
    title: 'ზომების ცხრილი',
    titleEn: 'Size guide',
    content:
      '<h2>სატესტო გვერდი</h2><table><thead><tr><th>ზომა</th><th>სმ</th></tr></thead><tbody><tr><td>41</td><td>26</td></tr><tr><td>42</td><td>26.5</td></tr></tbody></table>',
    contentEn:
      '<h2>Sample page</h2><table><thead><tr><th>Size</th><th>cm</th></tr></thead><tbody><tr><td>41</td><td>26</td></tr><tr><td>42</td><td>26.5</td></tr></tbody></table>',
    inFooter: true,
    inHeader: true,
  });
  await as('POST', `page-publish/${guide._id}`, {});
  for (const [question, questionEn, answer, answerEn, category, categoryEn] of [
    [
      'რამდენ ხანში მოვა შეკვეთა?',
      'How long does delivery take?',
      'სატესტო პასუხი: თბილისში 1-2 სამუშაო დღე.',
      'Sample answer: 1-2 business days in Tbilisi.',
      'მიწოდება',
      'Delivery',
    ],
    [
      'როგორ გავიტანო შეკვეთა მაღაზიიდან?',
      'How do I pick up an order?',
      'სატესტო პასუხი: აირჩიეთ გატანა და დაელოდეთ შეტყობინებას.',
      'Sample answer: choose pickup and wait for the notification.',
      'მიწოდება',
      'Delivery',
    ],
    [
      'როგორ დავაბრუნო ნივთი?',
      'How do I return an item?',
      'სატესტო პასუხი: გახსენით დასრულებული შეკვეთა და აირჩიეთ „დაბრუნება ან გაცვლა“.',
      'Sample answer: open the completed order and choose "Return or exchange".',
      'დაბრუნება',
      'Returns',
    ],
  ])
    await as('POST', 'faq-create', { question, questionEn, answer, answerEn, category, categoryEn, isActive: true });

  let { revision = 0 } = await as('GET', 'store-settings-full');
  const section = async (name, values) => {
    ({ revision } = await as('PUT', `store-settings-section-update/${name}`, { values, revision, ...(name === 'commerce' || name === 'maintenance' ? { stepUp } : {}) }));
  };
  await M('StoreSettings').updateOne(
    { key: 'store' },
    {
      $set: {
        contact: {
          phone: '+995 32 200 00 00',
          email: 'support@arigato.test',
          address: 'სატესტო ქუჩა 1, თბილისი',
          addressEn: '1 Demo street, Tbilisi',
          workingHours: 'ორშ-შაბ 11:00-19:00',
          workingHoursEn: 'Mon-Sat 11:00-19:00',
        },
      },
    },
    { upsert: true },
  );
  await section('features', { returns: true });
  await section('returns', {
    periodDays: 14,
    statuses: ['completed'],
    exchanges: true,
    instructions: 'სატესტო ინსტრუქცია: შეინახეთ შეფუთვა.',
    instructionsEn: 'Sample instructions: please keep the packaging.',
  });
  await section('commerce', {
    minOrderAmount: 10,
    defaultDeliveryMethod: 'standard',
    confirmationNote: 'სატესტო შენიშვნა: დაგიკავშირდებით დაზუსტებისთვის.',
    confirmationNoteEn: 'Sample note: we will contact you to confirm.',
  });

  const home = await as('GET', 'homepage-admin');
  const sections = home.sections.map(({ _id: skip, ...s }) => s);
  sections.splice(2, 0, {
    key: 'demo-image',
    type: 'image',
    title: 'სატესტო კამპანია',
    titleEn: 'Demo campaign',
    text: 'სურათის ბლოკის ნიმუში',
    textEn: 'Sample image block',
    image: url(wide),
    imageMobile: url(tall),
    imageAlt: 'სატესტო ბანერი',
    imageAltEn: 'Demo banner',
    link: '/offers',
    isActive: true,
  });
  sections.push({
    key: 'demo-info',
    type: 'info',
    title: 'სატესტო საინფორმაციო ბლოკი',
    titleEn: 'Sample information block',
    content: '<p>ეს ტექსტი მხოლოდ შესამოწმებლადაა.</p>',
    contentEn: '<p>This text is only for testing.</p>',
    link: '/size-guide',
    isActive: true,
  });
  const saved = await as('PUT', 'homepage-update', { sections, revision: home.revision });
  await as('POST', 'homepage-publish', { revision: saved.revision });

  // ---- customers
  const customer = async (email, firstName, lastName, phone) => {
    const user = (await M('User').findOne({ email })) || (await M('User').create({ email, firstName, lastName, password: PASSWORD, phone, phoneVerified: true }));
    return { user, token: signCustomerToken(user._id) };
  };
  const main = await customer('customer@arigato.test');
  const nino = await customer('nino@arigato.test', 'ნინო', 'სატესტო', '+995599000001');
  const giorgi = await customer('giorgi@arigato.test', 'გიორგი', 'სატესტო', '+995599000002');
  for (const a of [
    {
      label: 'სახლი',
      firstName: 'კლიენტი',
      lastName: 'ტესტი',
      phone: '+995599000000',
      locationId: cities.Tbilisi._id,
      street: 'სატესტო ქუჩა 10',
      building: '2',
      apartment: '14',
      floor: '5',
      instructions: 'დარეკეთ მოსვლამდე',
      isDefault: true,
    },
    {
      label: 'სამსახური',
      firstName: 'კლიენტი',
      lastName: 'ტესტი',
      phone: '+995599000000',
      locationId: cities.Batumi._id,
      street: 'სანაპიროს ქუჩა 3',
      postalCode: '6000',
    },
  ])
    await call('POST', 'address-create', a, main.token);
  await call(
    'POST',
    'address-create',
    { label: 'სახლი', firstName: 'ნინო', lastName: 'სატესტო', phone: '+995599000001', locationId: cities.Telavi._id, street: 'სატესტო ქუჩა 4', isDefault: true },
    nino.token,
  );

  const P = Object.fromEntries((await M('Product').find({ slug: /^demo-/ })).map((p) => [p.slug.slice(5), p]));
  const line = (slug, quantity = 1, variant) => ({
    productId: String(P[slug]._id),
    quantity,
    ...(variant === undefined ? {} : { variantId: String(P[slug].variants[variant]._id) }),
  });
  await call('PUT', 'cart-save', { items: [line('headphones', 1), line('t-shirt', 2, 0)] }, nino.token);

  // ---- orders
  const order = (who, items, extra = {}) =>
    call(
      'POST',
      'order-create',
      {
        items,
        termsAccepted: true,
        paymentMethod: 'cod',
        deliveryMethod: 'standard',
        customerInfo: {
          firstName: who.user.firstName,
          lastName: who.user.lastName,
          address: { locationId: String(cities.Tbilisi._id), street: 'სატესტო ქუჩა 10', building: '2' },
        },
        ...extra,
      },
      who.token,
    );
  const status = (id, ...list) => list.reduce((p, s) => p.then(() => as('PUT', `order-status-update/${id}`, { status: s })), Promise.resolve());
  const ship = (id, body) => as('PUT', `order-shipping-update/${id}`, body);
  const pay = async (who, id, decision = 'approve', bank = 'BOG') => {
    const { paymentUrl } = await call('POST', `payment-init/${id}`, { bank }, who.token);
    const session = paymentUrl.split('/').pop();
    completeSandboxSession(session, decision);
    await fetch(`${api}/payments/callback/${bank}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ PaymentId: session, sessionId: session, body: { order_id: session } }),
    }); // mock provider callback
    await call('GET', `payment-status/${id}`, undefined, who.token);
  };
  const card = { paymentMethod: 'card', bank: 'BOG' };

  const paid = await order(main, [line('headphones', 1), line('lamp', 2)], card); // paid online, being delivered with tracking
  await pay(main, paid._id);
  await status(paid._id, 'processing', 'shipped');
  await ship(paid._id, { courier: 'სატესტო კურიერი', trackingNumber: 'DEMO-0001', trackingUrl: 'https://example.com/track/DEMO-0001', status: 'in_transit' });
  await as('POST', `order-note-create/${paid._id}`, { text: 'სატესტო შიდა შენიშვნა: შეფუთვა ორმაგია', visibility: 'internal' });
  await as('POST', `order-note-create/${paid._id}`, { text: 'თქვენი შეკვეთა ორ ყუთად მოვა', visibility: 'customer' });
  await as('PUT', `order-assign/${paid._id}`, { staffId: String(_id) });

  const failed = await order(nino, [line('laptop', 1)], card); // declined card, can be retried
  await pay(nino, failed._id, 'decline');
  const expired = await order(nino, [line('coffee', 1)], card); // reservation expired
  await M('Order').updateOne({ _id: expired._id }, { $set: { reservationExpiresAt: new Date(Date.now() - 1000) } });
  await req('./services/orderPayments').expireUnpaidOrders();
  await order(giorgi, [line('perfume', 1)], { paymentMethod: 'bank_transfer' }); // waiting for a manual confirmation
  const collect = await order(giorgi, [line('dumbbell', 1)], { deliveryMethod: 'pickup', pickupLocationId: String(pickup._id) });
  await status(collect._id, 'processing', 'ready');
  await order(nino, [line('t-shirt', 1, 0), line('lamp', 1), line('dumbbell', 1)], {
    customerInfo: { firstName: 'ნინო', lastName: 'სატესტო', address: { locationId: String(cities.Telavi._id), street: 'სატესტო ქუჩა 4' } },
  }); // regional

  // ---- returns: requested, partly refunded, fully refunded, exchanged
  const completed = async (who, items) => {
    const o = await order(who, items);
    await status(o._id, 'processing', 'shipped', 'completed');
    return o;
  };
  const reasons = await M('ReturnReason').find().sort('order').lean();
  const request = (who, id, items, type = 'refund') =>
    call('POST', `return-create/${id}`, { type, reasonId: String(reasons[0]._id), items, comment: 'სატესტო მოთხოვნა', idempotencyKey: `seed-${id}-${type}` }, who.token);
  const inspect = async (id) => {
    for (const s of ['approved', 'received']) await as('PUT', `return-status-update/${id}`, { status: s });
    const { items } = await as('GET', `return-admin-details/${id}`);
    await as('POST', `return-inspect/${id}`, { items: items.map((i) => ({ line: i.line, disposition: 'sellable' })) });
  };
  const refund = async (orderId, body) => {
    const { transactions } = await as('GET', `refund-options/${orderId}`);
    const f = await as('POST', `refund-create/${orderId}`, {
      transactionId: transactions[0].id,
      reason: 'სატესტო დაბრუნება',
      idempotencyKey: `seed-refund-${orderId}`,
      stepUp,
      ...body,
    });
    return as('POST', `refund-confirm/${f._id}`, { reference: 'DEMO-REF', stepUp });
  };
  const open = await completed(main, [line('perfume', 2)]);
  await request(main, open._id, [{ line: 0, quantity: 1 }]);
  const partial = await completed(main, [line('lamp', 2), line('dumbbell', 1)]);
  const r1 = await request(main, partial._id, [{ line: 0, quantity: 1 }]);
  await inspect(r1._id);
  await refund(partial._id, { returnId: r1._id, items: [{ line: 0, quantity: 1 }] });
  const full = await completed(giorgi, [line('lamp', 1)]);
  const r2 = await request(giorgi, full._id, [{ line: 0, quantity: 1 }]);
  await inspect(r2._id);
  await refund(full._id, { returnId: r2._id, items: [{ line: 0, quantity: 1 }], delivery: true });
  const swap = await completed(nino, [line('sneakers', 1, 0)]);
  const r3 = await request(nino, swap._id, [{ line: 0, quantity: 1 }], 'exchange');
  await inspect(r3._id);
  await as('POST', `return-exchange-create/${r3._id}`, { items: [line('sneakers', 1, 1)], paymentMethod: 'cod', expectedDifference: 0, stepUp });
  await completed(main, [line('headphones', 2), line('t-shirt', 1, 1)]); // free to use for trying a new return

  const business = await require('./seedBusiness.cjs')({ req, PASSWORD, as, call, signCustomerToken, cities, section, main, nino, giorgi });
  await req('./services/notifications/outbox').processOutbox();
  await M('StaffSession').deleteMany({ staff: _id });
  await M('StaffUser').updateOne({ _id }, { $set: { mfaEnabled: false }, $unset: { mfaSecretEncrypted: 1, mfaLastCounter: 1 } }); // enrol normally on first sign-in
  return { staff: ['operator@arigato.test', ...business.staff], customers: ['nino@arigato.test', 'giorgi@arigato.test', `sample1-${business.customers}@arigato.test`] };
};
