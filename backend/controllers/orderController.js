const crypto = require('crypto');
const asyncHandler = require('express-async-handler');
const Order = require('../models/Order');
const User = require('../models/User');
const { ORDER_PREFIX } = require('../constants/brand');
const {
  GEORGIAN_CITIES,
  CITY_NAMES,
  DEFAULT_DELIVERY_METHOD,
  PAYMENT_METHODS,
  isPaymentMethodEnabled,
  PAYMENT_BANKS,
  PAYMENT_STATUS_LABELS,
  CURRENCY,
} = require('../constants/checkout');
const { getProviderMode } = require('../services/payments');
const { applyConfirmedOrderEffects, cancelUnpaidOrder, orderUrl, sweepExpired } = require('../services/orderPayments');
const { orderTotals } = require('../services/orderStats');
const { quoteCart, normalizeLines } = require('../services/pricing');
const { getActiveDeliveryMethods } = require('../services/storeSettings');
const { loadAccessibleOrder, customerOrder: orderResponse } = require('../services/orderAccess');
const { ORDER_STATUSES, ORDER_STATUS_LABELS, ORDER_TRANSITIONS } = require('../constants/orderStatus');
const { reservationExpiry, reserveOrder, deductOrder, claimPromo, releaseOrderResources } = require('../services/orderInventory');
const { sendOrderStatusEmail } = require('../services/email/emailService');
const { sendCsv, csvDate, csvPhone } = require('../utils/csv');
const { assertPermission, hasPermission, staffName } = require('../middleware/auth');
const { text, httpError, escapeRegex, isId } = require('../utils/helpers');
const { PHONE_RE, hasRegisteredPhone } = require('../utils/phone');
const { inTransaction } = require('../utils/transaction');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// AR-YYMMDD-XXXXX; უნიკალურობას ინდექსი იცავს, კოლიზიისას ვცდით თავიდან
const generateOrderNumber = () => {
  const d = new Date();
  const date = `${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase().slice(0, 5);
  return `${ORDER_PREFIX}-${date}-${rand}`;
};

// @desc    შეკვეთის გაფორმების პარამეტრები: ქალაქები, მიწოდება, გადახდის მეთოდები, ბანკები
// @route   GET /api/order-checkout-options
// @access  Public
const getCheckoutOptions = asyncHandler(async (req, res) => {
  const deliveryMethods = await getActiveDeliveryMethods();
  res.json({
    cities: GEORGIAN_CITIES,
    deliveryMethods,
    defaultDeliveryMethod: deliveryMethods[0]?.id || DEFAULT_DELIVERY_METHOD,
    // enabled: false — მეთოდი ჩანს, მაგრამ დროებით მიუწვდომელია (იხ. isPaymentMethodEnabled)
    paymentMethods: Object.values(PAYMENT_METHODS).map((m) => ({ ...m, enabled: isPaymentMethodEnabled(m.id) })),
    // mode: 'live' | 'sandbox' | null (null — ბანკი ამ გარემოში მიუწვდომელია)
    banks: Object.values(PAYMENT_BANKS).map((b) => ({ ...b, mode: getProviderMode(b.id) })),
  });
});

// @desc    კალათის გადათვლა: მიმდინარე ფასები, მარაგი, კომპლექტები, პრომოკოდი, მიწოდება
// @route   POST /api/cart-quote   body: { items: [{ productId, variantId?, quantity }], promoCode?, deliveryMethod?, email? }
// @access  Public
const getCartQuote = asyncHandler(async (req, res) => {
  const { items, promoCode, deliveryMethod, email } = req.body;
  res.json(
    await quoteCart({
      items,
      promoCode: text(promoCode, 40),
      deliveryMethod: text(deliveryMethod, 40) || undefined,
      customer: { userId: req.user?._id, email: req.user?.email || text(email, 200) },
    })
  );
});

// ველების ვალიდაცია; აბრუნებს { field: message } ობიექტს
const validateCheckout = ({ items, customerInfo, deliveryMethods, deliveryMethod, paymentMethod, bank, user, termsAccepted }) => {
  const errors = {};
  const info = customerInfo || {};
  const addr = info.address || {};

  if (!Array.isArray(items) || items.length === 0) errors.items = 'კალათა ცარიელია';
  else if (normalizeLines(items).length === 0 || items.some((i) => !i?.productId || !Number.isInteger(i.quantity) || i.quantity < 1)) {
    errors.items = 'კალათის მონაცემები არასწორია';
  }
  if (!text(info.firstName)) errors.firstName = 'შეიყვანეთ სახელი';
  if (!text(info.lastName)) errors.lastName = 'შეიყვანეთ გვარი';
  // ტელეფონი მხოლოდ ანგარიშიდან აიღება — მოთხოვნაში გამოგზავნილი ნომერი არ გამოიყენება
  if (!hasRegisteredPhone(user)) errors.phone = 'შეკვეთისთვის საჭიროა დადასტურებული ტელეფონის ნომერი';
  // ელ. ფოსტა არასავალდებულოა (გამოიყენება ანგარიშის მისამართი)
  if (text(info.email) && !EMAIL_RE.test(text(info.email))) errors.email = 'შეიყვანეთ სწორი ელ. ფოსტა';
  if (!CITY_NAMES.has(text(addr.city))) errors.city = 'აირჩიეთ ქალაქი სიიდან';
  if (text(addr.street).length < 5) errors.street = 'მიუთითეთ სრული მისამართი (ქუჩა, სახლი, ბინა)';
  if (text(info.recipient?.phone) && !PHONE_RE.test(text(info.recipient.phone))) errors.recipientPhone = 'შეიყვანეთ სწორი ტელეფონის ნომერი';
  if (!deliveryMethods.some((m) => m.id === deliveryMethod)) errors.deliveryMethod = 'აირჩიეთ მიწოდების მეთოდი';
  if (!Object.hasOwn(PAYMENT_METHODS, String(paymentMethod))) errors.paymentMethod = 'აირჩიეთ გადახდის მეთოდი';
  else if (!isPaymentMethodEnabled(paymentMethod)) errors.paymentMethod = 'ეს გადახდის მეთოდი დროებით მიუწვდომელია';
  else if (paymentMethod === 'card') {
    if (!Object.hasOwn(PAYMENT_BANKS, String(bank))) errors.bank = 'აირჩიეთ ბანკი';
    else if (!getProviderMode(bank)) errors.bank = 'არჩეული ბანკით გადახდა დროებით მიუწვდომელია';
  }
  if (termsAccepted !== true) errors.terms = 'საჭიროა წესებსა და პირობებზე დათანხმება';
  return errors;
};

// @desc    შეკვეთის შექმნა (checkout). მყიდველი და ტელეფონი — ავტორიზებული ანგარიშიდან
// @route   POST /api/order-create
// @access  Private
// body: { items: [{ productId, variantId?, quantity }],
//         customerInfo: { firstName, lastName, email, address: { city, street, details?, postalCode? }, recipient?: { name, phone }, instructions? },
//         deliveryMethod, paymentMethod: 'card' | 'cod', bank?: 'BOG' | 'TBC', promoCode?, termsAccepted: true,
//         expectedTotal?: number — თუ სერვერის ჯამი განსხვავდება, 409 PRICE_CHANGED + ახალი quote,
//         idempotencyKey?: string (UUID) }
// ბარათით: იქმნება მოლოდინში მყოფი შეკვეთა; გადახდა — POST /api/payment-init/:orderId
const createOrder = asyncHandler(async (req, res) => {
  const { items, customerInfo, paymentMethod, bank, termsAccepted, expectedTotal } = req.body;
  const deliveryMethods = await getActiveDeliveryMethods();
  const deliveryMethod = req.body.deliveryMethod || deliveryMethods[0]?.id;
  const userId = req.user._id;

  const errors = validateCheckout({ items, customerInfo, deliveryMethods, deliveryMethod, paymentMethod, bank, user: req.user, termsAccepted });
  if (Object.keys(errors).length) {
    return res.status(400).json({ message: Object.values(errors)[0], fields: errors, ...(errors.phone ? { code: 'PHONE_VERIFICATION_REQUIRED' } : {}) });
  }

  const idempotencyKey = /^[\w-]{16,64}$/.test(String(req.body.idempotencyKey || '')) ? String(req.body.idempotencyKey) : undefined;
  const findDuplicate = async () => {
    const existing = idempotencyKey ? await Order.findOne({ idempotencyKey }) : null;
    return existing && String(existing.user) === String(userId) ? existing : null;
  };
  const duplicate = await findDuplicate();
  if (duplicate) return res.json(orderResponse(duplicate));

  await sweepExpired(); // ვადაგასული რეზერვი სხვა მყიდველს არ უნდა უშლიდეს
  // ფასები, მარაგი და ფასდაკლებები მხოლოდ ბაზიდან (არასდროს ვენდობით frontend-ს)
  const email = text(customerInfo.email, 200).toLowerCase() || req.user.email;
  const promoCode = text(req.body.promoCode, 40);
  const quote = await quoteCart({ items, promoCode, deliveryMethod, customer: { userId, email } });

  const problem = quote.lines.find((l) => l.issue);
  if (problem) throw httpError(409, `${problem.name ? `${problem.name}: ` : ''}${problem.issue.message}`, { code: 'CART_CHANGED', quote });
  if (promoCode && !quote.promo?.valid) throw httpError(409, quote.promo?.message || 'პრომოკოდი არასწორია', { code: 'PROMO_INVALID', quote });
  if (typeof expectedTotal === 'number' && Math.abs(expectedTotal - quote.total) >= 0.01) {
    throw httpError(409, 'ფასი შეიცვალა - გადაამოწმეთ შეკვეთა და დაადასტურეთ თავიდან', { code: 'PRICE_CHANGED', quote });
  }

  const { delivery } = quote;
  const address = customerInfo.address;
  const draft = {
    user: userId,
    idempotencyKey,
    items: quote.lines.map((l) => ({
      product: l.productId,
      variantId: l.variantId,
      variantLabel: l.variantLabel,
      sku: l.sku,
      name: l.name,
      nameEn: l.nameEn,
      variantLabelEn: l.variantLabelEn,
      slug: l.slug,
      // ძველი base64 სურათი შეკვეთაში არ კოპირდება
      image: l.image.startsWith('data:') ? '' : l.image,
      price: l.price,
      oldPrice: l.oldPrice,
      quantity: l.quantity,
      stockTracked: l.stockTracked,
    })),
    itemsTotal: quote.itemsTotal,
    discounts: { bundle: quote.bundleDiscount, promo: quote.promoDiscount, promoCode: quote.promo?.valid ? quote.promo.code : undefined },
    totalPrice: quote.total,
    customerInfo: {
      firstName: text(customerInfo.firstName, 100),
      lastName: text(customerInfo.lastName, 100),
      // ასლი შეკვეთის მომენტში: ნომრის შემდგომი შეცვლა ძველ შეკვეთას არ ეხება
      phone: text(req.user.phone, 30),
      email,
      address: { city: text(address.city), street: text(address.street, 300), details: text(address.details, 300), postalCode: text(address.postalCode, 20) },
      recipient: { name: text(customerInfo.recipient?.name, 200), phone: text(customerInfo.recipient?.phone, 30) },
      instructions: text(customerInfo.instructions, 500),
    },
    delivery: { method: delivery.id, label: delivery.label, labelEn: delivery.labelEn, cost: delivery.cost, estimate: delivery.estimate, estimateEn: delivery.estimateEn },
    payment: {
      method: paymentMethod,
      // კურიერთან გადახდა — მიტანისას; ბარათი — მოლოდინში, სანამ ბანკი არ დაადასტურებს
      status: paymentMethod === 'cod' ? 'pay_on_delivery' : 'pending',
      ...(paymentMethod === 'card' ? { provider: bank } : {}),
    },
    statusHistory: [{ status: 'pending', actor: 'customer' }],
    termsAcceptedAt: new Date(),
    stockReserved: true,
    inventory: { state: 'reserved', at: new Date() },
    ...(paymentMethod === 'card' ? { reservationExpiresAt: reservationExpiry() } : {}),
  };

  // რეზერვი, პრომოკოდი და შეკვეთა ერთად ინახება ან არცერთი: ერთი ნივთის უკმარისობა დანარჩენს დაჯავშნილს არ ტოვებს
  let order;
  for (let attempt = 0; !order; attempt++) {
    try {
      order = await inTransaction(async (session) => {
        const created = new Order({ ...draft, orderNumber: generateOrderNumber() });
        await reserveOrder(created, session);
        await claimPromo(created.discounts.promoCode, session);
        await created.save({ session });
        return created;
      });
    } catch (err) {
      if (err.code !== 11000) throw err;
      // ერთდროული ორმაგი გაგზავნა — ვაბრუნებთ პირველს; შეკვეთის ნომრის დამთხვევისას ვცდით ახლით
      const first = await findDuplicate();
      if (first) return res.json(orderResponse(first));
      if (attempt >= 4) throw err;
    }
  }

  // ბარათით: შეკვეთა რჩება მოლოდინში. გადახდის სესია იქმნება POST /api/payment-init/:orderId-ით
  if (paymentMethod === 'cod') await applyConfirmedOrderEffects(order);

  res.status(201).json(orderResponse(order));
});

// @desc    ერთი შეკვეთა — მფლობელისთვის (ანგარიში ან სტუმრის X-Order-Token)
// @route   GET /api/order-details/:id
const getOrderDetails = asyncHandler(async (req, res) => {
  res.json(orderResponse(await loadAccessibleOrder(req, req.params.id)));
});

// @desc    გადაუხდელი (checkout-ის დროს შექმნილი) ბარათის შეკვეთის გაუქმება მომხმარებლის მიერ.
//          გადახდილი ან უკვე დადასტურებული შეკვეთის გაუქმება აქედან შეუძლებელია.
// @route   POST /api/orders/:id/cancel   body: { reason?: 'cart_changed' | 'customer_cancelled' }
// @access  მფლობელი (ანგარიში ან სტუმრის ტოკენი)
const cancelMyOrder = asyncHandler(async (req, res) => {
  const order = await loadAccessibleOrder(req, req.params.id);
  if (order.payment?.method !== 'card') {
    res.status(409);
    throw new Error('ეს შეკვეთა უკვე დადასტურებულია და აქედან ვერ გაუქმდება');
  }
  if (order.status === 'cancelled') return res.json({ cancelled: true, order: orderResponse(order) });

  const reason = req.body?.reason === 'cart_changed' ? 'კალათა შეიცვალა - შეიქმნა ახალი შეკვეთა' : 'მომხმარებელმა გააუქმა';
  const result = await cancelUnpaidOrder(order, reason);
  if (result.alreadyPaid) {
    return res.status(409).json({ message: 'შეკვეთა უკვე გადახდილია', status: 'paid', order: orderResponse(result.order) });
  }
  res.json({ cancelled: true, order: orderResponse(result.order) });
});

// @desc    ჩემი შეკვეთების სია — მხოლოდ დადასტურებული (ბარათით გადაუხდელი მცდელობების გარეშე)
// @route   GET /api/orders/mine
// @access  Private
const getMyOrders = asyncHandler(async (req, res) => {
  const orders = await Order.find({
    user: req.user._id,
    $or: [{ 'payment.method': { $ne: 'card' } }, { 'payment.status': 'paid' }],
  }).sort('-createdAt');
  res.json(orders.map(orderResponse));
});

// ადმინის ფილტრები -> MongoDB query. ყველა ფილტრი ერთად მუშაობს (AND).
const buildAdminOrderFilter = (q) => {
  const filter = {};
  const and = [];

  // შეკვეთის ნომერი: "AR-261001-89A95", "ar 261001 89a95", "89A95" ან ძველი ფორმატი "#A1B2C3" (ID-ის ბოლო 6 სიმბოლო)
  const raw = String(q.orderNumber || '').trim().toUpperCase().replace(/^#/, '');
  if (raw) {
    const normalized = raw.replace(/[\s_]+/g, '-');
    const or = [{ orderNumber: { $regex: escapeRegex(normalized), $options: 'i' } }];
    if (/^[0-9A-F]{4,24}$/.test(raw)) {
      or.push({ $expr: { $regexMatch: { input: { $toString: '$_id' }, regex: `${raw.toLowerCase()}$` } } });
    }
    and.push({ $or: or });
  }
  if (q.phone) {
    // ციფრებს შორის გამყოფს მნიშვნელობა არ აქვს: "599 12 34 56" პოულობს "+995599123456"-ს და პირიქით
    const digits = String(q.phone).replace(/[^\d+]/g, '');
    if (digits) filter['customerInfo.phone'] = { $regex: [...digits].map(escapeRegex).join('[\\s-]*') };
  }
  // კლიენტი: ყველა სიტყვა უნდა იყოს სახელში, გვარში ან ელ. ფოსტაში
  text(q.customer, 100).split(/\s+/).filter(Boolean).slice(0, 5).forEach((word) => {
    const re = { $regex: escapeRegex(word), $options: 'i' };
    and.push({ $or: ['firstName', 'lastName', 'email'].map((f) => ({ [`customerInfo.${f}`]: re })) });
  });
  if (q.status) filter.status = String(q.status);
  if (q.paymentMethod) filter['payment.method'] = String(q.paymentMethod);
  if (q.paymentStatus) filter['payment.status'] = String(q.paymentStatus);
  if (q.minPrice || q.maxPrice) {
    filter.totalPrice = {};
    if (q.minPrice !== undefined && q.minPrice !== '') filter.totalPrice.$gte = Number(q.minPrice);
    if (q.maxPrice !== undefined && q.maxPrice !== '') filter.totalPrice.$lte = Number(q.maxPrice);
  }
  if (q.from || q.to) {
    filter.createdAt = {};
    if (q.from) filter.createdAt.$gte = new Date(`${q.from}T00:00:00.000+04:00`);
    if (q.to) filter.createdAt.$lte = new Date(`${q.to}T23:59:59.999+04:00`);
  }
  if (and.length) filter.$and = and;
  return filter;
};

// @desc    შეკვეთების სია (ადმინი) — ფილტრაცია და გვერდები სერვერზე
// @route   GET /api/order-list?orderNumber=&customer=&phone=&status=&paymentMethod=&paymentStatus=&minPrice=&maxPrice=&from=YYYY-MM-DD&to=YYYY-MM-DD&page=1&limit=20
// @access  Private/Admin
// პასუხი: { orders, total, page, pages, stats: { total, pending, revenue } }
const getOrders = asyncHandler(async (req, res) => {
  const filter = buildAdminOrderFilter(req.query);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
  const page = Math.max(1, Number(req.query.page) || 1);

  const [orders, total, stats] = await Promise.all([
    Order.find(filter)
      .populate('user', 'firstName lastName email')
      .sort('-createdAt')
      .skip((page - 1) * limit)
      .limit(limit),
    Order.countDocuments(filter),
    orderTotals(), // ფილტრის გარეშე
  ]);

  res.json({ orders, total, page, pages: Math.max(1, Math.ceil(total / limit)), stats });
});

// სტატუსის წერილი — თუ მომხმარებელს შეტყობინებები გამორთული არ აქვს
const notifyStatusChange = async (order) => {
  if (order.status === 'pending') return;
  const user = order.user ? await User.findById(order.user).select('email notificationPreferences').lean() : null;
  if (user?.notificationPreferences?.orderUpdates === false) return;
  const to = order.customerInfo?.email || user?.email;
  if (to) await sendOrderStatusEmail({ to, order, orderUrl: orderUrl(order) });
};

// შეკვეთა ადმინისთვის: სრული ინფორმაცია, ისტორია და ამ სტატუსიდან დაშვებული მოქმედებები
// ამ ეტაპებიდან საქონელი უკვე გასულია საწყობიდან
const AFTER_DISPATCH = ['shipped', 'completed'];
/** თითო სტატუსს თავისი უფლება აქვს; გაუქმება დამოუკიდებელია */
const statusPermission = (status) => (status === 'cancelled' ? 'orders.cancel' : `orders.status.${status}`);
/** allowedTransitions: რა არის შესაძლებელი და რისი უფლება აქვს ამ თანამშრომელს */
const adminOrder = async (req, order) => {
  await order.populate('user', 'firstName lastName email');
  const { idempotencyKey, salesCounted, stockReserved, __v, ...rest } = order.toObject();
  return { ...rest, allowedTransitions: (ORDER_TRANSITIONS[order.status] || []).filter((s) => hasPermission(req, statusPermission(s))) };
};
const findOrder = async (id) => {
  const order = isId(id) ? await Order.findById(id) : null;
  if (!order) throw httpError(404, 'შეკვეთა ვერ მოიძებნა');
  return order;
};

// @desc    ერთი შეკვეთის სრული დეტალები (ადმინი)
// @route   GET /api/order-admin-details/:id
// @access  orders.details.view
const getOrderAdminDetails = asyncHandler(async (req, res) => res.json(await adminOrder(req, await findOrder(req.params.id))));

// @desc    შეკვეთის სტატუსის განახლება — მხოლოდ ORDER_TRANSITIONS-ით დაშვებული გადასვლა
// @route   PUT /api/order-status-update/:id   body: { status, currentStatus? }
//          currentStatus — რას ხედავს ადმინი; თუ ამასობაში შეიცვალა — 409
//          stockReturned — გაგზავნილის გაუქმებისას: საქონელი ფაქტობრივად დაბრუნდა საწყობში
// @access  orders.status.<სტატუსი>; გაუქმება — orders.cancel
const updateOrderStatus = asyncHandler(async (req, res) => {
  const { status, currentStatus, stockReturned } = req.body;
  if (!ORDER_STATUSES.includes(status)) throw httpError(400, 'არასწორი სტატუსი');
  if (status !== 'pending') assertPermission(req, statusPermission(status)); // მოლოდინში დაბრუნება არავის შეუძლია — ქვემოთ უარყოფილია
  const order = await findOrder(req.params.id);
  const previous = order.status;
  const conflict = () => httpError(409, 'შეკვეთის სტატუსი უკვე შეიცვალა. განაახლეთ მონაცემები და სცადეთ თავიდან.', { code: 'ORDER_STATUS_CONFLICT' });

  if (previous === 'cancelled') throw httpError(409, 'შეკვეთა გაუქმებულია და მისი სტატუსი აღარ იცვლება', { code: 'ORDER_CANCELLED' });
  if (currentStatus !== undefined && currentStatus !== previous) throw conflict();
  if (!ORDER_TRANSITIONS[previous].includes(status)) {
    throw httpError(409, `სტატუსის ცვლილება დაუშვებელია: ${ORDER_STATUS_LABELS[previous]} → ${ORDER_STATUS_LABELS[status]}`, { code: 'INVALID_STATUS_TRANSITION' });
  }

  // კურიერთან გადახდა ითვლება გადახდილად, როცა შეკვეთა ჩაბარდა; სხვა შემთხვევაში გადახდის სტატუსი დამოუკიდებელია
  const delivered = status === 'completed' && order.payment?.method === 'cod' && order.payment.status === 'pay_on_delivery';
  // ატომურად: სტატუსი იცვლება მხოლოდ მაშინ, თუ ბაზაში ჯერ კიდევ previous-ია — პარალელური მოთხოვნებიდან ერთი სრულდება
  // მარაგი, პრომოკოდი და გაყიდვების მთვლელი იმავე ტრანზაქციაში იცვლება. გადახდის სტატუსს გაუქმება არ ცვლის
  const returned = !AFTER_DISPATCH.includes(previous) || stockReturned === true;
  const actor = { source: 'order', staff: req.staff._id, staffName: staffName(req.staff) };
  const updated = await inTransaction(async (session) => {
    const changed = await Order.findOneAndUpdate(
      { _id: order._id, status: previous },
      { $set: { status, ...(delivered ? { 'payment.status': 'paid', 'payment.paidAt': new Date() } : {}) }, $push: { statusHistory: { from: previous, status, actor: 'admin', admin: req.staff._id, adminName: staffName(req.staff) } } },
      { returnDocument: 'after', session }
    );
    if (!changed) throw conflict();
    if (status === 'cancelled') await releaseOrderResources(order._id, { ...actor, returned }, session);
    else await deductOrder(order._id, { ...actor, reason: ORDER_STATUS_LABELS[status] }, session); // უკვე ჩამოწერილს არაფერი ემატება
    return changed;
  });
  notifyStatusChange(updated).catch((err) => console.error('[email] order status failed:', err.message));
  const withoutReturn = status === 'cancelled' && !returned ? ' (საქონელი არ დაბრუნებულა)' : '';
  res.locals.audit = { details: `${ORDER_STATUS_LABELS[previous]} → ${ORDER_STATUS_LABELS[status]}${withoutReturn}` };
  res.json(await adminOrder(req, await findOrder(req.params.id)));
});

const money = (n) => Number((n || 0).toFixed(2));
const discountTotal = (o) => money((o.discounts?.bundle || 0) + (o.discounts?.promo || 0));
const ORDER_COLUMNS = [
  ['შეკვეთის ID', (o) => String(o._id)],
  ['შეკვეთის ნომერი', (o) => o.orderNumber || `#${String(o._id).slice(-6).toUpperCase()}`],
  ['შექმნის თარიღი', (o) => csvDate(o.createdAt)],
  ['სახელი', (o) => o.customerInfo.firstName],
  ['გვარი', (o) => o.customerInfo.lastName],
  ['ელ. ფოსტა', (o) => o.customerInfo.email || o.user?.email],
  ['ტელეფონი', (o) => csvPhone(o.customerInfo.phone)],
  ['ქალაქი', (o) => o.customerInfo.address?.city],
  ['მისამართი', (o) => [o.customerInfo.address?.street, o.customerInfo.address?.details, o.customerInfo.address?.postalCode].filter(Boolean).join(', ')],
  ['პროდუქტები', (o) => o.items.map((i) => `${i.name}${i.variantLabel ? ` (${i.variantLabel})` : ''}${i.sku ? ` [${i.sku}]` : ''} × ${i.quantity} - ${money(i.price * i.quantity)} ₾`).join('; ')],
  ['ნივთების რაოდენობა', (o) => o.items.reduce((s, i) => s + i.quantity, 0)],
  ['ქვეჯამი', (o) => money(o.itemsTotal ?? o.items.reduce((s, i) => s + i.price * i.quantity, 0))],
  ['ფასდაკლება', discountTotal],
  ['მიწოდების საფასური', (o) => money(o.delivery?.cost)],
  ['სულ', (o) => money(o.totalPrice)],
  ['ვალუტა', () => CURRENCY],
  ['გადახდის მეთოდი', (o) => PAYMENT_METHODS[o.payment?.method]?.label],
  ['გადახდის სტატუსი', (o) => PAYMENT_STATUS_LABELS[o.payment?.status] || o.payment?.status],
  ['შეკვეთის სტატუსი', (o) => ORDER_STATUS_LABELS[o.status] || o.status],
  ['ბოლო განახლება', (o) => csvDate(o.updatedAt)],
];

// @desc    შეკვეთების ექსპორტი CSV-ში: ყველა გაფილტრული შეკვეთა, გვერდების გარეშე
// @route   GET /api/order-export   (იგივე ფილტრები, რაც order-list)
// @access  orders.export
const exportOrders = asyncHandler(async (req, res) => {
  const cursor = Order.find(buildAdminOrderFilter(req.query)).populate('user', 'email').sort('-createdAt').lean().cursor();
  await sendCsv(res, { name: 'arigato_orders', columns: ORDER_COLUMNS, cursor });
});

module.exports = { getCheckoutOptions, getCartQuote, getOrderDetails, createOrder, cancelMyOrder, getMyOrders, getOrders, getOrderAdminDetails, updateOrderStatus, exportOrders };
