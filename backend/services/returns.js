const Order = require('../models/Order');
const PaymentTransaction = require('../models/PaymentTransaction');
const Product = require('../models/Product');
const Refund = require('../models/Refund');
const ReturnReason = require('../models/ReturnReason');
const ReturnRequest = require('../models/ReturnRequest');
const { RETURN_LABELS, RETURN_TRANSITIONS, CLOSED_WITHOUT_RETURN, CUSTOMER_CANCELLABLE, DISPOSITIONS } = require('../constants/returns');
const { loadCategoryTree } = require('./categoryTree');
const { insertOrder, itemOf, reportLowStock } = require('./checkout');
const { restockReturned } = require('./inventory');
const ledger = require('./ledger');
const { claimPrivateImages } = require('./imageService');
const { emit, kick } = require('./notifications/outbox');
const { applyConfirmedOrderEffects } = require('./orderPayments');
const { checkMethod } = require('./paymentMethods');
const { quoteCart, normalizeLines } = require('./pricing');
const { lineValues, unitsValue, ensureTransaction } = require('./refunds');
const { storeConfig } = require('./storeSettings');
const { httpError, isId, text } = require('../utils/helpers');
const { fromMinor, toMinor } = require('../utils/money');
const { documentNumber } = require('../utils/numbers');
const { inTransaction } = require('../utils/transaction');

/*
 * დაბრუნება და გაცვლა. სამი დამოუკიდებელი მოვლენა: მოთხოვნის ეტაპი (constants/returns.js), მარაგი (მხოლოდ შემოწმებისას, ერთხელ)
 * და თანხა (services/refunds.js). არცერთი მეორეს ავტომატურად არ იწვევს.
 * ერთი და იგივე ცალი ორ ღია მოთხოვნაში ვერ მოხვდება: მოთხოვნა შეკვეთის ჩანაწერს ტრანზაქციაში ცვლის, ამიტომ პარალელური მოთხოვნები რიგდება.
 */
const DAY = 24 * 60 * 60 * 1000;
const MAX_IMAGES = 5;

const deliveredAt = (order) => order.fulfillment?.deliveredAt || order.statusHistory?.findLast((h) => h.status === 'completed')?.at || order.updatedAt || order.createdAt;
/** წესი შეკვეთის მომენტიდან; თუ მაშინ დაბრუნება არ მოქმედებდა — მიმდინარე */
const policyOf = (order, settings) => (order.returnPolicy?.enabled ? { periodDays: order.returnPolicy.periodDays, statuses: order.returnPolicy.statuses, exchanges: order.returnPolicy.exchanges } : { periodDays: settings.returns.periodDays, statuses: settings.returns.statuses, exchanges: settings.returns.exchanges });

const claimedQuantities = async (orderId, session) => {
  const requests = await ReturnRequest.find({ order: orderId, status: { $nin: CLOSED_WITHOUT_RETURN } }).select('items.line items.quantity').session(session || null).lean();
  const map = new Map();
  requests.forEach((r) => r.items.forEach((i) => map.set(i.line, (map.get(i.line) || 0) + i.quantity)));
  return map;
};

const REASONS = {
  DISABLED: 'დაბრუნების მოთხოვნა დროებით მიუწვდომელია',
  STATUS: 'ამ ეტაპზე შეკვეთის დაბრუნება შეუძლებელია',
  UNPAID: 'შეკვეთა გადახდილი არ არის',
  EXPIRED: 'დაბრუნების ვადა ამოიწურა',
  NOTHING_LEFT: 'დასაბრუნებელი ნივთი აღარ არის',
};
/** შეიძლება თუ არა დაბრუნება და რომელი ნივთის */
const eligibility = async (order, session) => {
  const settings = await storeConfig();
  const policy = policyOf(order, settings);
  const deadline = new Date(new Date(deliveredAt(order)).getTime() + policy.periodDays * DAY);
  const [claimed, products, tree] = await Promise.all([claimedQuantities(order._id, session), Product.find({ _id: { $in: order.items.map((i) => i.product) } }).select('category').lean(), loadCategoryTree()]);
  const excludedProducts = new Set(settings.returns.excludedProducts.map(String));
  const excludedCategories = new Set(settings.returns.excludedCategories.flatMap((id) => tree.descendants(id).map(String)));
  const items = order.items.map((i, line) => {
    const category = products.find((p) => String(p._id) === String(i.product))?.category;
    const excluded = excludedProducts.has(String(i.product)) || excludedCategories.has(String(category));
    return { line, product: i.product, name: i.name, nameEn: i.nameEn, variantLabel: i.variantLabel, variantLabelEn: i.variantLabelEn, image: i.image, purchased: i.quantity, excluded, available: excluded ? 0 : i.quantity - (claimed.get(line) || 0) };
  });
  const code = !settings.features.returns ? 'DISABLED' : !policy.statuses.includes(order.status) ? 'STATUS' : !['paid', 'partially_refunded'].includes(order.payment?.status) ? 'UNPAID' : deadline < new Date() ? 'EXPIRED' : !items.some((i) => i.available > 0) ? 'NOTHING_LEFT' : null;
  return { eligible: !code, reason: code && { code, message: REASONS[code] }, deadline, periodDays: policy.periodDays, exchanges: policy.exchanges, items, claimed };
};
/** შეკვეთის გვერდისთვის */
const customerReturnState = async (order) => {
  const { eligible, reason, deadline } = await eligibility(order);
  return { return: eligible, returnReason: reason, returnDeadline: eligible ? deadline : undefined };
};

/** შეკვეთის შეჯამება ყველა მოთხოვნიდან */
const summarizeOrder = async (orderId, session) => {
  const [order, requests] = await Promise.all([Order.findById(orderId).select('items.quantity').session(session).lean(), ReturnRequest.find({ order: orderId }).select('status items.quantity').session(session).lean()]);
  const active = requests.filter((r) => !CLOSED_WITHOUT_RETURN.includes(r.status));
  const open = active.filter((r) => r.status !== 'completed');
  const count = (list) => list.reduce((s, i) => s + i.quantity, 0);
  const returned = active.filter((r) => r.status === 'completed').reduce((s, r) => s + count(r.items), 0);
  const summary = open.length ? (open.every((r) => r.status === 'requested') ? 'requested' : 'in_progress') : returned ? (returned >= count(order.items) ? 'returned' : 'partially_returned') : requests.some((r) => r.status === 'rejected') ? 'rejected' : null;
  await Order.updateOne({ _id: orderId }, summary ? { $set: { returnStatus: summary } } : { $unset: { returnStatus: 1 } }, { session });
};

/** კლიენტის მოთხოვნა. body: { type, items: [{ line, quantity }], reasonId, comment?, images?, idempotencyKey } */
const createReturn = async (user, orderId, body) => {
  const { type } = body;
  if (!['refund', 'exchange'].includes(type)) throw httpError(400, 'აირჩიეთ თანხის დაბრუნება ან გაცვლა', { fields: { type: 'აირჩიეთ თანხის დაბრუნება ან გაცვლა' } });
  const reason = isId(String(body.reasonId || '')) ? await ReturnReason.findOne({ _id: body.reasonId, isActive: true }).lean() : null;
  if (!reason) throw httpError(400, 'აირჩიეთ მიზეზი', { fields: { reason: 'აირჩიეთ მიზეზი' } });
  const comment = text(body.comment, 1000);
  if (reason.requiresComment && comment.length < 5) throw httpError(400, 'აღწერეთ მიზეზი', { fields: { comment: 'აღწერეთ მიზეზი' } });
  const images = [...new Set((Array.isArray(body.images) ? body.images : []).map(String))];
  if (images.length > MAX_IMAGES || images.some((id) => !isId(id))) throw httpError(400, `მაქსიმუმ ${MAX_IMAGES} სურათი`, { fields: { images: `მაქსიმუმ ${MAX_IMAGES} სურათი` } });
  const idempotencyKey = /^[\w-]{16,64}$/.test(String(body.idempotencyKey || '')) ? `${user._id}:${body.idempotencyKey}` : undefined;
  const existing = idempotencyKey && (await ReturnRequest.findOne({ idempotencyKey }));
  if (existing) return existing;

  const run = () => inTransaction(async (session) => {
    // ჩანაწერის შეცვლა პარალელურ მოთხოვნას ამავე შეკვეთაზე ელოდინებს და თავიდან ათვლევინებს
    const order = isId(String(orderId)) ? await Order.findOneAndUpdate({ _id: orderId, user: user._id }, { $set: { returnStatus: 'requested' } }, { session, returnDocument: 'after' }) : null;
    if (!order) throw httpError(404, 'შეკვეთა ვერ მოიძებნა');
    const rules = await eligibility(order, session);
    if (!rules.eligible) throw httpError(409, rules.reason.message, { code: `RETURN_${rules.reason.code}` });
    if (type === 'exchange' && !rules.exchanges) throw httpError(409, 'გაცვლა მიუწვდომელია', { code: 'EXCHANGE_DISABLED' });
    const values = lineValues(order);
    const seen = new Set();
    const items = (Array.isArray(body.items) ? body.items : []).filter((i) => Number(i?.quantity) !== 0).map((i) => {
      const rule = rules.items[Number(i?.line)];
      const quantity = Number(i?.quantity);
      if (!rule || seen.has(rule.line) || !Number.isInteger(quantity) || quantity < 1) throw httpError(400, 'ნივთების სია არასწორია', { code: 'RETURN_ITEMS_INVALID' });
      if (quantity > rule.available) throw httpError(409, `${rule.name}: დაბრუნება შეიძლება მხოლოდ ${rule.available} ცალზე`, { code: 'RETURN_QUANTITY', line: rule.line, available: rule.available });
      seen.add(rule.line);
      const source = order.items[rule.line];
      return { line: rule.line, product: source.product, variantId: source.variantId, name: source.name, nameEn: source.nameEn, variantLabel: source.variantLabel, variantLabelEn: source.variantLabelEn, sku: source.sku, image: source.image, quantity, valueMinor: unitsValue(values[rule.line], source.quantity, rules.claimed.get(rule.line) || 0, quantity) };
    });
    if (!items.length) throw httpError(400, 'აირჩიეთ დასაბრუნებელი ნივთები', { fields: { items: 'აირჩიეთ დასაბრუნებელი ნივთები' } });
    const [request] = await ReturnRequest.create([{
      number: documentNumber('RT'), idempotencyKey, order: order._id, orderNumber: order.orderNumber, user: user._id, type, items, comment, images,
      reason: { id: reason._id, name: reason.name, nameEn: reason.nameEn }, statusHistory: [{ status: 'requested', actor: 'customer' }], policy: { periodDays: rules.periodDays, deadline: rules.deadline },
    }], { session });
    if (images.length) await claimPrivateImages(images, user._id, request._id, session);
    await summarizeOrder(order._id, session);
    await emit('return.requested', { key: `return/${request._id}/requested`, order: order._id, returnRequest: request._id, user: user._id }, session);
    return request;
  });
  let request;
  try {
    request = await run();
  } catch (err) {
    if (err.code !== 11000 || !idempotencyKey) throw err;
    request = await ReturnRequest.findOne({ idempotencyKey });
    if (!request) throw err;
  }
  kick();
  return request;
};

const EVENTS = { approved: 'return.approved', rejected: 'return.rejected', completed: 'return.completed' };
/** ერთი პირობითი გადასვლა. actor: { type: 'admin' | 'customer' | 'system', staff?, name? } */
const move = async (id, to, actor, { reason = '', from, set = {}, expected } = {}, session) => {
  const current = await ReturnRequest.findById(id).session(session);
  if (!current) throw httpError(404, 'მოთხოვნა ვერ მოიძებნა');
  if ((expected !== undefined && expected !== current.status) || (from && !from.includes(current.status))) throw httpError(409, 'მოთხოვნის სტატუსი უკვე შეიცვალა. განაახლეთ და სცადეთ თავიდან.', { code: 'RETURN_STATUS_CONFLICT' });
  if (!RETURN_TRANSITIONS[current.status].includes(to)) throw httpError(409, `ცვლილება დაუშვებელია: ${RETURN_LABELS[current.status]} → ${RETURN_LABELS[to] || to}`, { code: 'INVALID_RETURN_TRANSITION' });
  const updated = await ReturnRequest.findOneAndUpdate(
    { _id: id, status: current.status },
    { $set: { status: to, ...set }, $push: { statusHistory: { from: current.status, status: to, actor: actor.type, staff: actor.staff, staffName: actor.name, reason: text(reason, 300), at: new Date() } } },
    { returnDocument: 'after', session }
  );
  if (!updated) throw httpError(409, 'მოთხოვნის სტატუსი უკვე შეიცვალა', { code: 'RETURN_STATUS_CONFLICT' });
  await summarizeOrder(updated.order, session);
  if (EVENTS[to]) await emit(EVENTS[to], { key: `return/${id}/${to}`, order: updated.order, returnRequest: updated._id, user: updated.user }, session);
  return updated;
};
const inOne = async (run) => {
  const result = await inTransaction(run);
  kick();
  return result;
};

/** თანამშრომლის გადაწყვეტილება: under_review, approved, rejected, awaiting_goods, received, completed; cancelled — კლიენტმა საქონელი აღარ გამოგზავნა */
const changeReturnStatus = (id, { status, currentStatus, reason }, actor) => {
  if (['inspected', 'refund_pending'].includes(status)) throw httpError(400, 'ეს ეტაპი ცალკე მოქმედებით სრულდება', { code: 'INVALID_RETURN_TRANSITION' });
  if (['rejected', 'cancelled'].includes(status) && text(reason).length < 3) throw httpError(400, 'მიუთითეთ მიზეზი', { code: 'REASON_REQUIRED' });
  return inOne(async (session) => {
    if (status === 'completed') {
      const request = await ReturnRequest.findById(id).session(session).lean();
      const refunds = await Refund.find({ returnRequest: id }).select('status').session(session).lean();
      if (refunds.some((r) => ['pending', 'processing'].includes(r.status))) throw httpError(409, 'თანხის დაბრუნება ჯერ არ დასრულებულა', { code: 'REFUND_PENDING' });
      // უარი თანხის დაბრუნებაზე ან გაცვლაზე აშკარა გადაწყვეტილებაა და ახსნას საჭიროებს
      if (!refunds.some((r) => r.status === 'completed') && !request?.exchange && text(reason).length < 3) throw httpError(400, 'თანხა არ დაბრუნებულა - მიუთითეთ დასრულების მიზეზი', { code: 'REASON_REQUIRED' });
    }
    return move(id, status, actor, { reason, expected: currentStatus }, session);
  });
};
const cancelReturn = (id, userId) => inOne(async (session) => {
  if (!isId(String(id)) || !(await ReturnRequest.exists({ _id: id, user: userId }).session(session))) throw httpError(404, 'მოთხოვნა ვერ მოიძებნა');
  return move(id, 'cancelled', { type: 'customer' }, { from: CUSTOMER_CANCELLABLE }, session);
});
/** ბოლო თანხის დაბრუნების შემდეგ (services/refunds.js) — იმავე ტრანზაქციაში */
const completeReturn = async (id, session) => {
  const request = await ReturnRequest.findById(id).select('status').session(session).lean();
  if (request?.status === 'refund_pending') await move(id, 'completed', { type: 'system' }, {}, session);
};

/** საქონლის შეფასება: თითო ხაზს თავისი გადაწყვეტილება აქვს. მარაგი მხოლოდ აქ ბრუნდება. body: { items: [{ line, disposition, note? }] } */
const inspectReturn = (id, body, actor, { canRestock }) => inOne(async (session) => {
  const request = await ReturnRequest.findById(id).session(session);
  if (!request) throw httpError(404, 'მოთხოვნა ვერ მოიძებნა');
  const decisions = new Map((Array.isArray(body.items) ? body.items : []).map((i) => [Number(i?.line), i]));
  const items = request.toObject().items.map((i) => {
    const decision = decisions.get(i.line);
    if (!DISPOSITIONS.includes(decision?.disposition)) throw httpError(400, `${i.name}: მიუთითეთ საქონლის მდგომარეობა`, { code: 'DISPOSITION_REQUIRED', line: i.line });
    if (decision.disposition === 'sellable' && !canRestock) throw httpError(403, 'მარაგში დაბრუნებას ცალკე უფლება სჭირდება', { code: 'FORBIDDEN' });
    return { ...i, disposition: decision.disposition, inspectionNote: text(decision.note, 300), ...(decision.disposition === 'sellable' ? { restockedAt: new Date() } : {}) };
  });
  const updated = await move(id, 'inspected', actor, { from: ['received'], set: { items } }, session);
  const missing = [];
  for (const i of items) {
    if (i.disposition === 'none') continue;
    const done = await restockReturned({ productId: i.product, variantId: i.variantId, quantity: i.quantity, sellable: i.disposition === 'sellable' }, { source: 'order', reason: `დაბრუნება ${request.number}`, staff: actor.staff, staffName: actor.name, order: request.order, orderNumber: request.orderNumber, idempotencyKey: `return:${request._id}:${i.line}` }, session);
    if (!done) missing.push(i.sku || i.name);
  }
  return { request: updated, untracked: missing }; // რაოდენობა არ აღირიცხება ან პროდუქტი წაშლილია — მარაგი უცვლელია
});

const addReturnNote = async (id, { text: value, visibility }, actor) => {
  const note = text(value, 1000);
  if (!note) throw httpError(400, 'შეიყვანეთ შენიშვნა');
  if (!['internal', 'customer'].includes(visibility)) throw httpError(400, 'მიუთითეთ, ვინ ხედავს შენიშვნას');
  const updated = isId(String(id)) ? await ReturnRequest.findOneAndUpdate({ _id: id, 'notes.99': { $exists: false } }, { $push: { notes: { text: note, visibility, staff: actor.staff, staffName: actor.name, at: new Date() } } }, { returnDocument: 'after' }) : null;
  if (!updated) throw httpError(404, 'მოთხოვნა ვერ მოიძებნა');
  return updated;
};

// ---------------------------------------------------------------- გაცვლა

/** ჩანაცვლების გათვლა: მიმდინარე ფასი, დაბრუნებულის ღირებულება და სხვაობა. მიწოდება უფასოა */
const quoteExchange = async (id, body) => {
  const request = isId(String(id)) ? await ReturnRequest.findById(id) : null;
  if (!request) throw httpError(404, 'მოთხოვნა ვერ მოიძებნა');
  if (request.type !== 'exchange') throw httpError(409, 'მოთხოვნა გაცვლაზე არ არის', { code: 'NOT_EXCHANGE' });
  if (request.status !== 'inspected' || request.exchange) throw httpError(409, 'გაცვლა საქონლის შემოწმების შემდეგ, ერთხელ სრულდება', { code: 'EXCHANGE_NOT_AVAILABLE' });
  if (!normalizeLines(body.items).length) throw httpError(400, 'აირჩიეთ ჩანაცვლების პროდუქტი', { code: 'EXCHANGE_ITEMS_REQUIRED' });
  const quote = await quoteCart({ items: body.items, automatic: false });
  const creditMinor = request.items.reduce((s, i) => s + i.valueMinor, 0);
  const totalMinor = toMinor(quote.itemsTotal);
  return { request, quote, creditMinor, totalMinor, differenceMinor: totalMinor - creditMinor };
};

/** body: { items, paymentMethod?: სხვაობის გადახდა, bank?, idempotencyKey } */
const createExchange = async (id, body, actor) => {
  const { request, quote, creditMinor, totalMinor, differenceMinor } = await quoteExchange(id, body);
  const problem = quote.lines.find((l) => l.issue);
  if (problem) throw httpError(409, `${problem.name || 'პროდუქტი'}: ${problem.issue.message}`, { code: 'CART_CHANGED' });
  if (body.expectedDifference !== undefined && toMinor(body.expectedDifference) !== differenceMinor) throw httpError(409, 'ფასი შეიცვალა - გადაამოწმეთ სხვაობა', { code: 'PRICE_CHANGED', difference: fromMinor(differenceMinor) });
  const original = await Order.findById(request.order);
  const payable = Math.max(0, differenceMinor);
  const used = Math.min(creditMinor, totalMinor); // დანარჩენი კლიენტს თანხით უბრუნდება
  let payment = { method: 'exchange', status: 'paid', paidAt: new Date(), label: 'გაცვლა', labelEn: 'Exchange' };
  if (payable) {
    const { method, error } = await checkMethod(body.paymentMethod, { amount: fromMinor(payable), bank: body.bank ?? null });
    if (error) throw httpError(400, error.message, { fields: { [error.field]: error.message } });
    payment = { method: method.code, status: method.code === 'cod' ? 'pay_on_delivery' : 'pending', label: method.name, labelEn: method.nameEn, instructions: method.instructions || undefined, instructionsEn: method.instructionsEn || undefined, ...(method.code === 'card' ? { provider: body.bank } : {}) };
  }
  const { cost, baseCost, discount, freeReason, ...sameDelivery } = original.toObject().delivery || {};
  const draft = {
    user: request.user, language: original.language, items: quote.lines.map(itemOf), itemsTotal: quote.itemsTotal, discounts: { exchange: fromMinor(used) }, totalPrice: fromMinor(payable),
    customerInfo: original.toObject().customerInfo, delivery: { ...sameDelivery, cost: 0, baseCost: 0, discount: 0 }, fulfillment: { status: 'not_started', at: new Date() }, payment,
    statusHistory: [{ status: 'pending', actor: 'admin', admin: actor.staff, adminName: actor.name, reason: `გაცვლა ${request.number}` }],
    returnPolicy: original.toObject().returnPolicy, stockReserved: true, inventory: { state: 'reserved', at: new Date() },
    exchangeOf: { order: original._id, orderNumber: original.orderNumber, returnRequest: request._id, returnNumber: request.number },
  };
  const { order } = await insertOrder(draft, {
    after: async (replacement, session) => {
      await ensureTransaction(original, session);
      // კრედიტი რეალურად გადახდილი თანხიდან: იმავე თანხის ერთდროულად დაბრუნება და გაცვლა შეუძლებელია
      const sources = await PaymentTransaction.find({ order: original._id, status: { $in: ledger.RECEIVED } }).session(session).lean();
      const source = sources.find((t) => ledger.refundable(t) >= used);
      const credited = source && (await PaymentTransaction.findOneAndUpdate({ _id: source._id, $expr: { $gte: [{ $subtract: ['$paidMinor', { $add: ['$refundedMinor', '$refundPendingMinor', '$creditedMinor'] }] }, used] } }, { $inc: { creditedMinor: used } }, { session }));
      if (!credited) throw httpError(409, 'გადახდილი თანხის ნაშთი გაცვლისთვის საკმარისი არ არის', { code: 'CREDIT_EXCEEDS' });
      await ledger.createTransaction(replacement, { kind: 'exchange_credit', method: 'exchange', provider: undefined, status: 'paid', expectedMinor: used, paidMinor: used, paidAt: new Date(), creditSource: source._id, source: 'exchange' }, session);
      if (payable && payment.method !== 'card') await ledger.createTransaction(replacement, { source: 'exchange' }, session);
      const exchange = { order: replacement._id, orderNumber: replacement.orderNumber, differenceMinor, creditMinor: used };
      const claimed = await ReturnRequest.findOneAndUpdate({ _id: request._id, status: 'inspected', exchange: { $exists: false } }, { $set: { exchange } }, { session });
      if (!claimed) throw httpError(409, 'გაცვლა უკვე შექმნილია', { code: 'EXCHANGE_NOT_AVAILABLE' });
      // კლიენტს თანხა ეკუთვნის — მოთხოვნა თანხის დაბრუნებამდე ღია რჩება
      if (differenceMinor >= 0) await move(request._id, 'completed', { type: 'admin', ...actor }, { reason: `ჩანაცვლება ${replacement.orderNumber}` }, session);
      await emit('exchange.created', { key: `exchange/${request._id}`, order: replacement._id, returnRequest: request._id, user: request.user }, session);
    },
  });
  if (!payable || payment.method === 'cod') await applyConfirmedOrderEffects(order);
  kick();
  reportLowStock(order).catch((err) => console.error('[inventory] low stock report failed:', err.message));
  return order;
};

/** ჩანაცვლების შეკვეთა გაუქმდა: გამოყენებული კრედიტი თავდაპირველ გადახდას უბრუნდება და თანხის დაბრუნება ისევ შესაძლებელია */
const releaseExchangeCredit = async (order, session) => {
  const credits = await PaymentTransaction.find({ order: order._id, kind: 'exchange_credit', status: 'paid' }).session(session);
  for (const credit of credits) {
    if (!(await ledger.transition(credit._id, 'refunded', { source: 'exchange_cancelled', set: { refundedMinor: credit.paidMinor } }, session))) continue;
    await PaymentTransaction.updateOne({ _id: credit.creditSource }, { $inc: { creditedMinor: -credit.paidMinor } }, { session });
  }
};

const returnReasons = () => ReturnReason.find({ isActive: true }).sort('order name').select('name nameEn requiresComment').lean();
/** კლიენტისთვის: შიდა შენიშვნა, თანამშრომელი და შემოწმების ჩანაწერი არ ჩანს */
const customerReturn = (request) => {
  const r = request.toObject ? request.toObject() : request;
  return {
    _id: r._id, number: r.number, order: r.order, orderNumber: r.orderNumber, type: r.type, status: r.status, reason: { name: r.reason?.name, nameEn: r.reason?.nameEn }, comment: r.comment, images: r.images, createdAt: r.createdAt,
    items: r.items.map(({ line, name, nameEn, variantLabel, variantLabelEn, image, quantity, valueMinor }) => ({ line, name, nameEn, variantLabel, variantLabelEn, image, quantity, value: fromMinor(valueMinor) })),
    statusHistory: r.statusHistory.map(({ status, at, reason }) => ({ status, at, ...(status === 'rejected' ? { reason } : {}) })),
    notes: r.notes.filter((n) => n.visibility === 'customer').map(({ text: value, at }) => ({ text: value, at })),
    exchange: r.exchange ? { order: r.exchange.order, orderNumber: r.exchange.orderNumber, difference: fromMinor(r.exchange.differenceMinor) } : null,
    canCancel: CUSTOMER_CANCELLABLE.includes(r.status),
  };
};

module.exports = { eligibility, customerReturnState, createReturn, changeReturnStatus, cancelReturn, completeReturn, inspectReturn, addReturnNote, quoteExchange, createExchange, releaseExchangeCredit, returnReasons, customerReturn };
