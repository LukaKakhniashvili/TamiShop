/*
 * Analytics, CRM and marketing sample data for start.cjs. The result is the same on every start except for the dates, which count back from today.
 * - history: about a year of orders by invented customers. They are inserted directly, because the checkout cannot create orders in the past;
 *   they have payment and refund records, but no stock movements and no notifications
 * - everything else (tags, segments, notes, consent, offers, alerts, campaigns) goes through the real endpoints
 * All texts are development examples, not approved wording of the store.
 */
const DAY = 86400000;
const HOUR = 3600000;

module.exports = async ({ req, PASSWORD, as, call, signCustomerToken, cities, section, main, nino, giorgi }) => {
  const M = (n) => req('./models/' + n);
  const { withDependencies } = req('./constants/permissions');
  // a small fixed-seed generator: Math.random would give different totals on every start
  let state = 20270101;
  const random = () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
  const whole = (min, max) => min + Math.floor(random() * (max - min + 1));
  const pick = (list) => list[whole(0, list.length - 1)];
  const now = Date.now();

  // ---- settings: identity, contacts, limits and marketing. Automations are on here because mail and SMS never leave this computer
  await section('general', {
    name: 'Arigato სატესტო',
    nameEn: 'Arigato Sample',
    description: 'სატესტო მაღაზია: ყველა ტექსტი და ფასი ნიმუშია',
    descriptionEn: 'Sample store: all texts and prices are examples',
    supportPhone: '+995 32 200 00 00',
    supportEmail: 'support@arigato.test',
  });
  await section('communications', { perMinute: 600 });
  await section('marketing', {
    externalDelivery: true,
    emailEnabled: true,
    smsEnabled: true,
    inAppEnabled: true,
    abandonedCart: true,
    backInStock: true,
    priceDrop: true,
    maxPerWeek: 10,
    consentVersion: 'sample-1',
  });

  // ---- staff with different permissions
  const staff = [];
  for (const [email, key, name, nameEn, firstName, permissions] of [
    [
      'analyst@arigato.test',
      'test-analyst',
      'ანალიტიკოსი (ტესტი)',
      'Analyst (test)',
      'ანალიტიკოსი',
      ['analytics.view', 'analytics.sales.view', 'analytics.products.view', 'analytics.customers.view', 'analytics.payments.view', 'analytics.delivery.view', 'analytics.returns.view', 'analytics.export'],
    ],
    [
      'crm@arigato.test',
      'test-crm',
      'კლიენტებთან ურთიერთობა (ტესტი)',
      'Customer relations (test)',
      'კონსულტანტი',
      ['customers.view', 'customers.details.view', 'crm.view', 'crm.customers.details.view', 'crm.tags.assign', 'crm.segments.manage', 'crm.notes.view', 'crm.notes.create'],
    ],
    [
      'marketing@arigato.test',
      'test-marketing',
      'მარკეტინგი (ტესტი)',
      'Marketing (test)',
      'მარკეტერი',
      ['crm.view', 'marketing.view', 'marketing.campaigns.create', 'marketing.campaigns.update', 'marketing.templates.manage', 'marketing.reports.view'], // prepares campaigns, cannot send them
    ],
  ]) {
    const role = await M('Role').create({ key, name, nameEn, nameKey: M('Role').nameKeyOf(name), permissions: withDependencies(permissions), isActive: true });
    await M('StaffUser').create({ email, role: key, roleId: role._id, firstName, lastName: 'ტესტი', password: PASSWORD });
    staff.push(email);
  }

  // ---- customers: [first name, months since registration, orders, last order days ago, size of a basket, city]
  const PEOPLE = [
    ['ანა', 12, 22, 3, 3, 'Tbilisi'], // VIP
    ['ლევანი', 12, 18, 6, 3, 'Tbilisi'], // VIP
    ['თამარი', 11, 15, 9, 2, 'Batumi'],
    ['დავითი', 11, 10, 12, 2, 'Kutaisi'],
    ['მარიამი', 10, 9, 5, 2, 'Tbilisi'],
    ['ირაკლი', 10, 8, 20, 1, 'Rustavi'],
    ['ეკა', 9, 7, 15, 2, 'Tbilisi'],
    ['ზურა', 9, 6, 33, 1, 'Tbilisi'],
    ['სალომე', 8, 6, 8, 1, 'Batumi'],
    ['ბექა', 7, 5, 26, 2, 'Tbilisi'],
    ['ნათია', 6, 4, 11, 1, 'Telavi'],
    ['ლუკა', 5, 4, 17, 1, 'Tbilisi'],
    ['ქეთი', 12, 4, 230, 1, 'Tbilisi'], // inactive: longer than the 180 days in the settings
    ['ვახო', 12, 3, 250, 2, 'Kutaisi'], // inactive
    ['მაია', 12, 2, 290, 1, 'Batumi'], // inactive
    ['გოგა', 2, 1, 1, 1, 'Tbilisi'], // new
    ['ელენე', 1, 1, 2, 2, 'Rustavi'], // new
    ['საბა', 1, 1, 0, 1, 'Tbilisi'], // new
    ['ნუცა', 3, 0, 0, 0, 'Tbilisi'], // registered, never bought
    ['რატი', 8, 0, 0, 0, 'Batumi'],
  ];
  const all = await M('Product').find({ slug: /^demo-/ }).lean();
  const popular = ['headphones', 't-shirt', 'lamp', 'dumbbell', 'sneakers'].map((s) => all.find((p) => p.slug === `demo-${s}`));
  const other = ['trousers', 'coffee', 'perfume', 'watch', 'laptop', 'phone', 'power-bank', 'phone-1', 'phone-7', 'phone-12'].map((s) => all.find((p) => p.slug === `demo-${s}`));
  const products = [...popular, ...popular, ...popular, ...other];
  const phones = (i) => `+9955990001${String(i).padStart(2, '0')}`;
  const people = [];
  for (const [i, [firstName, months, , , , city]] of PEOPLE.entries()) {
    const createdAt = new Date(now - months * 30 * DAY - whole(1, 20) * DAY);
    const user = await M('User').create({
      email: `sample${i + 1}@arigato.test`,
      firstName,
      lastName: 'სატესტო',
      password: PASSWORD,
      phone: phones(i),
      phoneVerified: true,
      createdAt,
      addresses: [{ city: cities[city].name, street: `სატესტო ქუჩა ${i + 1}` }],
    });
    people.push({ user, token: signCustomerToken(user._id), city: cities[city] });
  }

  // ---- a year of orders
  const orders = [];
  const transactions = [];
  const refunds = [];
  const methods = Object.fromEntries((await M('PaymentMethod').find().lean()).map((m) => [m.code, m]));
  const id = () => new (req('mongoose').Types.ObjectId)();
  const staffRef = { name: 'ოპერატორი ტესტი' };
  let number = 0;
  const sale = (person, daysAgo, basket) => {
    const at = new Date(Math.min(now - daysAgo * DAY - whole(1, 11) * HOUR, now - HOUR));
    const lines = Array.from({ length: basket }, () => pick(products))
      .filter((p, i, list) => list.indexOf(p) === i)
      .map((p) => {
        const v = p.variants?.length ? pick(p.variants) : null;
        return {
          product: p._id,
          name: p.name,
          nameEn: p.nameEn,
          price: v?.price || p.price,
          quantity: random() < 0.25 ? 2 : 1,
          sku: v?.sku || p.sku,
          slug: p.slug,
          image: p.image || '',
          category: p.category,
          brand: p.brand,
          ...(v ? { variantId: v._id, variantLabel: v.options.map((o) => o.value).join(', '), variantLabelEn: v.options.map((o) => o.valueEn || o.value).join(', ') } : {}),
        };
      });
    const itemsTotal = lines.reduce((s, l) => s + l.price * l.quantity, 0);
    const pickup = random() < 0.15;
    const express = !pickup && person.city.nameEn === 'Tbilisi' && random() < 0.25;
    const promo = random() < 0.15 ? Math.round(itemsTotal * 10) / 100 : 0;
    const cost = pickup ? 0 : express ? 10 : itemsTotal >= 200 ? 0 : person.city.nameEn === 'Tbilisi' ? 5 : 12;
    const totalPrice = Math.round((itemsTotal - promo + cost) * 100) / 100;
    const method = totalPrice > 1500 || random() < 0.45 ? 'card' : random() < 0.75 ? 'cod' : 'bank_transfer';
    const recent = daysAgo < 5;
    const dice = random();
    const outcome = dice < 0.07 ? 'cancelled' : method === 'card' && dice < 0.12 ? 'failed' : dice < 0.2 && !recent ? 'refunded' : 'completed';
    const paid = outcome === 'completed' || outcome === 'refunded';
    const status = !paid ? 'cancelled' : recent && method !== 'cod' ? 'processing' : 'completed';
    const paidAt = paid ? new Date(Math.min(at.getTime() + (method === 'card' ? HOUR / 6 : (method === 'cod' ? 40 : 20) * HOUR), now)) : undefined;
    const dispatchedAt = status === 'completed' ? new Date(at.getTime() + whole(4, 40) * HOUR) : undefined;
    const deliveredAt = dispatchedAt && new Date(Math.min(dispatchedAt.getTime() + whole(express ? 2 : 14, express ? 6 : 60) * HOUR, now));
    const _id = id();
    const orderNumber = `AR-SAMPLE-${String(++number).padStart(4, '0')}`;
    const paymentStatus = outcome === 'failed' ? 'failed' : outcome === 'cancelled' ? (method === 'card' ? 'expired' : 'cancelled') : outcome === 'refunded' ? 'partially_refunded' : 'paid';
    const back = lines[0];
    const share = Math.round(((back.price * 100 * (itemsTotal - promo)) / itemsTotal) * 1) / 100; // one unit, after the discount
    orders.push({
      _id,
      orderNumber,
      user: person.user._id,
      items: lines,
      itemsTotal,
      totalPrice,
      discounts: { bundle: 0, promo, ...(promo ? { promoCode: 'SAMPLE10', promotions: [{ code: 'SAMPLE10', title: 'სატესტო კოდი', titleEn: 'Sample code', kind: 'code', type: 'percent', amount: promo }] } : {}) },
      customerInfo: {
        firstName: person.user.firstName,
        lastName: person.user.lastName,
        phone: person.user.phone,
        email: person.user.email,
        address: { city: person.city.name, cityEn: person.city.nameEn, street: 'სატესტო ქუჩა 1', locationId: String(person.city._id) },
      },
      delivery: pickup
        ? { method: 'pickup', type: 'pickup', label: 'მაღაზიიდან გატანა', labelEn: 'Store pickup', cost: 0 }
        : { method: express ? 'express' : 'standard', type: 'delivery', label: express ? 'ექსპრეს მიწოდება' : 'სტანდარტული მიწოდება', labelEn: express ? 'Express delivery' : 'Standard delivery', cost },
      ...(status === 'completed' ? { fulfillment: { status: 'delivered', dispatchedAt, deliveredAt, at: deliveredAt } } : {}),
      payment: { method, label: methods[method].name, labelEn: methods[method].nameEn, status: paymentStatus, paidAt, ...(method === 'card' ? { provider: 'BOG', mode: 'sandbox' } : {}) },
      status,
      statusHistory: [{ status: 'pending', at, actor: 'customer' }, ...(status === 'pending' ? [] : [{ from: 'pending', status, at: deliveredAt || new Date(at.getTime() + HOUR), actor: 'system' }])],
      ...(outcome === 'refunded' ? { refundedTotal: share } : {}),
      language: random() < 0.8 ? 'ka' : 'en',
      createdAt: at,
      updatedAt: at,
    });
    const expectedMinor = Math.round(totalPrice * 100);
    const transaction = id();
    transactions.push({
      _id: transaction,
      number: `TX-SAMPLE-${String(number).padStart(4, '0')}`,
      order: _id,
      orderNumber,
      user: person.user._id,
      method,
      ...(method === 'card' ? { provider: 'BOG', mode: 'sandbox' } : {}),
      expectedMinor,
      paidMinor: paid ? expectedMinor : 0,
      refundedMinor: outcome === 'refunded' ? Math.round(share * 100) : 0,
      status: paymentStatus,
      paidAt,
      ...(outcome === 'failed' ? { failure: 'სატესტო უარყოფა' } : {}),
      createdAt: at,
      updatedAt: at,
    });
    if (outcome === 'refunded') {
      const completedAt = new Date(Math.min(deliveredAt.getTime() + whole(1, 9) * DAY, now));
      refunds.push({
        number: `RF-SAMPLE-${String(number).padStart(4, '0')}`,
        idempotencyKey: `sample-history-${number}`,
        order: _id,
        orderNumber,
        transaction,
        user: person.user._id,
        channel: 'manual',
        amountMinor: Math.round(share * 100),
        items: [{ line: 0, name: back.name, sku: back.sku, quantity: 1, amountMinor: Math.round(share * 100) }],
        reason: 'სატესტო დაბრუნება',
        status: 'completed',
        createdBy: staffRef,
        completedAt,
        createdAt: completedAt,
        updatedAt: completedAt,
      });
    }
  };
  for (const [i, [, months, count, last, basket]] of PEOPLE.entries())
    for (let n = 0; n < count; n++) {
      const span = Math.max(months * 30 - last - 5, 1);
      // most recent first; more orders in the later months, as in a growing store
      sale(people[i], last + (n ? Math.round(span * (n / count) ** 1.3) + whole(0, 4) : 0), whole(1, basket));
    }
  await M('Order').insertMany(orders);
  await M('PaymentTransaction').insertMany(transactions);
  await M('Refund').insertMany(refunds);

  // ---- tags, segments, notes
  const tag = {};
  for (const [name, nameEn, color, description] of [
    ['VIP', 'VIP', 'orange', 'ხშირი და მაღალი შესყიდვები'],
    ['ყურადღება სჭირდება', 'Needs attention', 'red', 'წარუმატებელი შეკვეთის შემდეგ'],
    ['ადრეული მყიდველი', 'Early buyer', 'blue', ''],
  ])
    tag[nameEn] = await as('POST', 'crm-tag-create', { name, nameEn, color, description });
  await as('POST', 'crm-tag-bulk-assign', { tag: tag.VIP._id, customers: people.slice(0, 3).map((p) => String(p.user._id)), expected: 3 });
  await as('POST', 'crm-tag-bulk-assign', { tag: tag['Early buyer']._id, customers: people.slice(12, 15).map((p) => String(p.user._id)), expected: 3 });
  await as('PUT', `crm-tag-assign/${nino.user._id}`, { add: [tag['Needs attention']._id] });
  const segment = (body) => as('POST', 'crm-segment-create', body);
  const vip = await segment({
    name: 'მაღალი ღირებულება',
    nameEn: 'High value',
    match: 'all',
    rules: [
      { field: 'orderCount', op: 'gte', value: 5 },
      { field: 'totalValue', op: 'gte', value: 1000 },
    ],
  });
  await segment({ name: 'თბილისი, ბოლო 30 დღე', nameEn: 'Tbilisi, last 30 days', match: 'all', rules: [{ field: 'city', op: 'in', value: [cities.Tbilisi.name] }, { field: 'lastPurchaseDays', op: 'lte', value: 30 }] });
  await segment({ name: 'ხელით შერჩეული', nameEn: 'Picked by hand', kind: 'manual', members: [String(main.user._id), String(nino.user._id), String(people[0].user._id)] });
  await as('POST', `crm-note-create/${people[0].user._id}`, { text: 'სატესტო შენიშვნა: ურჩევნია საღამოს მიწოდება' });
  await as('POST', `crm-note-create/${nino.user._id}`, { text: 'სატესტო შენიშვნა: ბარათით გადახდა ვერ მოხერხდა, საჭიროა დახმარება' });

  // ---- consent, as customers would give it. customer@arigato.test stays without consent
  const agree = (who, ...keys) => call('PUT', 'marketing-consent-update', { changes: Object.fromEntries(keys.map((k) => [k, true])) }, who.token);
  for (const [i, p] of people.entries()) if (i % 4 !== 3) await agree(p, 'inApp', 'promotional', ...(i % 2 ? ['email'] : []), ...(i % 5 ? [] : ['sms']));
  await agree(nino, 'inApp', 'email', 'promotional');

  // ---- promotions: a code, an automatic promotion with a high threshold, personal offers
  await as('POST', 'promo-code-create', { code: 'SAMPLE10', title: 'სატესტო კოდი', titleEn: 'Sample code', type: 'percent', value: 10, minOrderTotal: 50, maxDiscount: 100, isActive: true });
  await as('POST', 'promo-code-create', { code: 'BIGCART', title: '10 ₾ დიდ კალათაზე', titleEn: '10 GEL off a large cart', type: 'fixed', value: 10, minOrderTotal: 3000, automatic: true, isActive: true });
  const offer = (body) => as('POST', 'marketing-offer-create', { isActive: true, usageLimitPerCustomer: 1, endsAt: new Date(now + 30 * DAY), ...body });
  await offer({ title: 'მადლობა ერთგულებისთვის: 15%', titleEn: 'Thank you for your loyalty: 15%', type: 'percent', value: 15, maxDiscount: 150, segments: [vip._id] });
  await offer({ title: 'სატესტო საჩუქარი: 20 ₾', titleEn: 'Sample gift: 20 GEL', description: 'მოქმედებს 100 ₾-დან', descriptionEn: 'From 100 GEL', type: 'fixed', value: 20, minOrderTotal: 100, customers: [String(main.user._id)] });

  // ---- an abandoned cart, product alerts
  const slug = (s) => all.find((p) => p.slug === `demo-${s}`)._id;
  for (const p of [people[4], people[8]]) {
    await call('PUT', 'cart-save', { items: [{ productId: String(slug('lamp')), quantity: 2 }, { productId: String(slug('headphones')), quantity: 1 }] }, p.token);
    await M('User').updateOne({ _id: p.user._id }, { $set: { cartUpdatedAt: new Date(now - 6 * HOUR) } });
  }
  await call('POST', 'product-alert-create', { productId: String(slug('smartwatch')), kind: 'back_in_stock', consent: { inApp: true } }, nino.token);
  await call('POST', 'product-alert-create', { productId: String(slug('headphones')), kind: 'price_drop', consent: { inApp: true } }, giorgi.token);

  // ---- templates and campaigns: finished, paused, planned, cancelled and draft
  const text = { subject: 'სატესტო სიახლე', subjectEn: 'Sample news', body: 'ეს სატესტო შეტყობინებაა.', bodyEn: 'This is a sample message.' };
  await as('POST', 'marketing-template-create', { name: 'სეზონური აქცია', channel: 'in_app', ...text });
  await as('POST', 'marketing-template-create', { name: 'წერილი: ახალი კოლექცია', channel: 'email', ...text, body: '<p>ეს სატესტო წერილია.</p>', bodyEn: '<p>This is a sample email.</p>' });
  const campaign = (body) => as('POST', 'marketing-campaign-create', { channel: 'in_app', audience: 'consented', link: '/offers', ...text, ...body });
  const act = async (c, action, body = {}) => {
    const { eligible } = await as('POST', `marketing-campaign-preview/${c._id}`, {});
    return as('POST', `marketing-campaign-${action}/${c._id}`, { expected: eligible, ...body });
  };
  const { runJob } = req('./services/jobs');
  const sent = [await campaign({ name: 'სატესტო: ზამთრის აქცია', description: 'დასრულებული კამპანიის ნიმუში' }), await campaign({ name: 'სატესტო: წერილი ერთგულ კლიენტებს', channel: 'email', audience: 'segment', segment: vip._id, body: '<p>ეს სატესტო წერილია.</p>', bodyEn: '<p>This is a sample email.</p>' })];
  for (const c of sent) await act(c, 'send');
  const settled = async () => (await M('MarketingCampaign').countDocuments({ _id: { $in: sent.map((c) => c._id) }, status: 'completed' })) === sent.length;
  for (let i = 0; i < 40 && !(await settled()); i++) {
    await runJob('campaign-dispatch', { force: true });
    await runJob('notification-outbox', { force: true });
    await new Promise((r) => setTimeout(r, 250));
  }
  if (!(await settled())) throw new Error(`SEED: sample campaigns did not finish: ${JSON.stringify(await M('NotificationDelivery').aggregate([{ $match: { status: { $nin: ['sent', 'captured'] } } }, { $group: { _id: { e: '$event', c: '$channel', s: '$status', r: '$error', a: '$attempts' }, n: { $sum: 1 } } }]))}`);
  // the first one is moved ten days back, so that later orders appear in its results
  const back = new Date(now - 10 * DAY);
  await M('MarketingCampaign').collection.updateOne({ _id: req('mongoose').Types.ObjectId.createFromHexString(String(sent[0]._id)) }, { $set: { startedAt: back, completedAt: back, createdAt: back } });
  await M('NotificationDelivery').collection.updateMany({ campaign: req('mongoose').Types.ObjectId.createFromHexString(String(sent[0]._id)) }, { $set: { sentAt: back, createdAt: back } });

  await act(await campaign({ name: 'სატესტო: დაგეგმილი' }), 'schedule', { scheduledAt: new Date(now + 7 * DAY) });
  const paused = await campaign({ name: 'სატესტო: შეჩერებული' });
  await act(paused, 'schedule', { scheduledAt: new Date(now + 9 * DAY) });
  await as('POST', `marketing-campaign-pause/${paused._id}`, {});
  const cancelled = await campaign({ name: 'სატესტო: გაუქმებული' });
  await act(cancelled, 'schedule', { scheduledAt: new Date(now + 5 * DAY) });
  await as('POST', `marketing-campaign-cancel/${cancelled._id}`, {});
  await campaign({ name: 'სატესტო: მონახაზი' });

  // ---- one email that can be sent again by hand, and one with a permanent error
  await runJob('notification-outbox', { force: true });
  const mails = await M('NotificationDelivery').find({ channel: 'email', category: 'transactional', status: 'sent' }).sort('createdAt').limit(2);
  for (const [i, error] of ['EMAIL_TIMEOUT', 'EMAIL_RECIPIENT_INVALID'].entries()) await M('NotificationDelivery').updateOne({ _id: mails[i]._id }, { $set: { status: 'failed', error, attempts: i ? 1 : 5 } });

  return { staff, orders: orders.length, customers: people.length };
};
