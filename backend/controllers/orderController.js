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
} = require('../constants/checkout');
const { getProviderMode } = require('../services/payments');
const { applyConfirmedOrderEffects, cancelUnpaidOrder, orderUrl } = require('../services/orderPayments');
const { quoteCart, normalizeLines } = require('../services/pricing');
const { getActiveDeliveryMethods } = require('../services/storeSettings');
const { orderAccessToken, loadAccessibleOrder } = require('../services/orderAccess');
const {
  RESERVATION_MINUTES,
  reserveStock,
  releaseStock,
  claimPromo,
  releasePromo,
  releaseOrderResources,
  reclaimOrderResources,
  countSales,
} = require('../services/orderInventory');
const { sendOrderStatusEmail } = require('../services/email/emailService');
const { text, httpError, escapeRegex } = require('../utils/helpers');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^[+\d][\d\s-]{7,}$/;

// AR-YYMMDD-XXXXX; უნიკალურობას ინდექსი იცავს, კოლიზიისას ვცდით თავიდან
const generateOrderNumber = () => {
  const d = new Date();
  const date = `${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase().slice(0, 5);
  return `${ORDER_PREFIX}-${date}-${rand}`;
};

// შიდა ველები კლიენტს არ ეგზავნება; სტუმარი იღებს წვდომის ტოკენს
const orderResponse = (order) => {
  const { idempotencyKey, notifications, salesCounted, stockReserved, __v, ...rest } = order.toObject ? order.toObject() : order;
  return { ...rest, ...(order.user ? {} : { accessToken: orderAccessToken(order._id) }) };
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
const validateCheckout = ({ items, customerInfo, deliveryMethods, deliveryMethod, paymentMethod, bank, guest, termsAccepted }) => {
  const errors = {};
  const info = customerInfo || {};
  const addr = info.address || {};

  if (!Array.isArray(items) || items.length === 0) errors.items = 'კალათა ცარიელია';
  else if (normalizeLines(items).length === 0 || items.some((i) => !i?.productId || !Number.isInteger(i.quantity) || i.quantity < 1)) {
    errors.items = 'კალათის მონაცემები არასწორია';
  }
  if (!text(info.firstName)) errors.firstName = 'შეიყვანეთ სახელი';
  if (!text(info.lastName)) errors.lastName = 'შეიყვანეთ გვარი';
  if (!PHONE_RE.test(text(info.phone))) errors.phone = 'შეიყვანეთ სწორი ტელეფონის ნომერი';
  // ავტორიზებულისთვის ელ. ფოსტა არასავალდებულოა (გამოიყენება ანგარიშის მისამართი)
  if ((guest || text(info.email)) && !EMAIL_RE.test(text(info.email))) errors.email = 'შეიყვანეთ სწორი ელ. ფოსტა';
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

// @desc    შეკვეთის შექმნა (checkout): ავტორიზებული ან სტუმარი
// @route   POST /api/order-create
// @access  Public (ავტორიზაცია არასავალდებულოა)
// body: { items: [{ productId, variantId?, quantity }],
//         customerInfo: { firstName, lastName, phone, email, address: { city, street, details?, postalCode? }, recipient?: { name, phone }, instructions? },
//         deliveryMethod, paymentMethod: 'card' | 'cod', bank?: 'BOG' | 'TBC', promoCode?, termsAccepted: true,
//         expectedTotal?: number — თუ სერვერის ჯამი განსხვავდება, 409 PRICE_CHANGED + ახალი quote,
//         idempotencyKey?: string (UUID) }
// ბარათით: იქმნება მოლოდინში მყოფი შეკვეთა; გადახდა — POST /api/payment-init/:orderId
const createOrder = asyncHandler(async (req, res) => {
  const { items, customerInfo, paymentMethod, bank, termsAccepted, expectedTotal } = req.body;
  const deliveryMethods = await getActiveDeliveryMethods();
  const deliveryMethod = req.body.deliveryMethod || deliveryMethods[0]?.id;
  const userId = req.user?._id || null;

  const errors = validateCheckout({ items, customerInfo, deliveryMethods, deliveryMethod, paymentMethod, bank, guest: !userId, termsAccepted });
  if (Object.keys(errors).length) {
    return res.status(400).json({ message: Object.values(errors)[0], fields: errors });
  }

  const idempotencyKey = /^[\w-]{16,64}$/.test(String(req.body.idempotencyKey || '')) ? String(req.body.idempotencyKey) : undefined;
  const findDuplicate = async () => {
    const existing = idempotencyKey ? await Order.findOne({ idempotencyKey }) : null;
    return existing && String(existing.user || '') === String(userId || '') ? existing : null;
  };
  const duplicate = await findDuplicate();
  if (duplicate) return res.json(orderResponse(duplicate));

  // ფასები, მარაგი და ფასდაკლებები მხოლოდ ბაზიდან (არასდროს ვენდობით frontend-ს)
  const email = text(customerInfo.email, 200).toLowerCase() || req.user?.email || '';
  const promoCode = text(req.body.promoCode, 40);
  const quote = await quoteCart({ items, promoCode, deliveryMethod, customer: { userId, email } });

  const problem = quote.lines.find((l) => l.issue);
  if (problem) throw httpError(409, `${problem.name ? `${problem.name}: ` : ''}${problem.issue.message}`, { code: 'CART_CHANGED', quote });
  if (promoCode && !quote.promo?.valid) throw httpError(409, quote.promo?.message || 'პრომოკოდი არასწორია', { code: 'PROMO_INVALID', quote });
  if (typeof expectedTotal === 'number' && Math.abs(expectedTotal - quote.total) >= 0.01) {
    throw httpError(409, 'ფასი შეიცვალა — გადაამოწმეთ შეკვეთა და დაადასტურეთ თავიდან', { code: 'PRICE_CHANGED', quote });
  }

  const { delivery } = quote;
  const address = customerInfo.address;
  const order = new Order({
    user: userId,
    isGuest: !userId,
    idempotencyKey,
    items: quote.lines.map((l) => ({
      product: l.productId,
      variantId: l.variantId,
      variantLabel: l.variantLabel,
      sku: l.sku,
      name: l.name,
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
      phone: text(customerInfo.phone, 30),
      email,
      address: { city: text(address.city), street: text(address.street, 300), details: text(address.details, 300), postalCode: text(address.postalCode, 20) },
      recipient: { name: text(customerInfo.recipient?.name, 200), phone: text(customerInfo.recipient?.phone, 30) },
      instructions: text(customerInfo.instructions, 500),
    },
    delivery: { method: delivery.id, label: delivery.label, cost: delivery.cost, estimate: delivery.estimate },
    payment: {
      method: paymentMethod,
      // კურიერთან გადახდა — მიტანისას; ბარათი — მოლოდინში, სანამ ბანკი არ დაადასტურებს
      status: paymentMethod === 'cod' ? 'pay_on_delivery' : 'pending',
      ...(paymentMethod === 'card' ? { provider: bank } : {}),
    },
    statusHistory: [{ status: 'pending' }],
    termsAcceptedAt: new Date(),
    stockReserved: true,
    ...(paymentMethod === 'card' ? { reservationExpiresAt: new Date(Date.now() + RESERVATION_MINUTES * 60 * 1000) } : {}),
  });

  // მარაგი და პრომოკოდი იჭრება შეკვეთამდე; თუ შენახვა ვერ მოხერხდა — ბრუნდება
  const code = order.discounts.promoCode;
  await reserveStock(order.items);
  let promoClaimed = false;
  try {
    await claimPromo(code);
    promoClaimed = true;
    for (let attempt = 0; ; attempt++) {
      order.orderNumber = generateOrderNumber();
      try {
        await order.save();
        break;
      } catch (err) {
        if (err.code !== 11000 || err.keyPattern?.idempotencyKey || attempt >= 4) throw err;
      }
    }
  } catch (err) {
    await releaseStock(order.items);
    if (promoClaimed) await releasePromo(code);
    // ერთდროული ორმაგი გაგზავნა — ვაბრუნებთ პირველს
    const first = err.code === 11000 ? await findDuplicate() : null;
    if (first) return res.json(orderResponse(first));
    throw err;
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

  const reason = req.body?.reason === 'cart_changed' ? 'კალათა შეიცვალა — შეიქმნა ახალი შეკვეთა' : 'მომხმარებელმა გააუქმა';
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
  if (q.phone) filter['customerInfo.phone'] = { $regex: escapeRegex(String(q.phone).trim()) };
  if (q.status) filter.status = String(q.status);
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
// @route   GET /api/orders?orderNumber=&phone=&status=&minPrice=&maxPrice=&from=YYYY-MM-DD&to=YYYY-MM-DD&page=1&limit=20
// @access  Private/Admin
// პასუხი: { orders, total, page, pages, stats: { total, pending, revenue } }
const getOrders = asyncHandler(async (req, res) => {
  const filter = buildAdminOrderFilter(req.query);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
  const page = Math.max(1, Number(req.query.page) || 1);

  const [orders, total, statsAgg] = await Promise.all([
    Order.find(filter)
      .populate('user', 'firstName lastName email')
      .sort('-createdAt')
      .skip((page - 1) * limit)
      .limit(limit),
    Order.countDocuments(filter),
    // ზოგადი სტატისტიკა (ფილტრის გარეშე). შემოსავალში არ ითვლება გაუქმებული და ბარათით გადაუხდელი შეკვეთები.
    Order.aggregate([
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          pending: { $sum: { $cond: [{ $eq: ['$status', 'pending'] }, 1, 0] } },
          revenue: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $ne: ['$status', 'cancelled'] },
                    { $or: [{ $ne: ['$payment.method', 'card'] }, { $eq: ['$payment.status', 'paid'] }] },
                  ],
                },
                '$totalPrice',
                0,
              ],
            },
          },
        },
      },
    ]),
  ]);

  const { total: allTotal = 0, pending = 0, revenue = 0 } = statsAgg[0] || {};
  res.json({ orders, total, page, pages: Math.max(1, Math.ceil(total / limit)), stats: { total: allTotal, pending, revenue } });
});

// სტატუსის წერილი — თუ მომხმარებელს შეტყობინებები გამორთული არ აქვს
const notifyStatusChange = async (order) => {
  if (order.status === 'pending') return;
  const user = order.user ? await User.findById(order.user).select('email notificationPreferences').lean() : null;
  if (user?.notificationPreferences?.orderUpdates === false) return;
  const to = order.customerInfo?.email || user?.email;
  if (to) await sendOrderStatusEmail({ to, order, orderUrl: orderUrl(order) });
};

// @desc    შეკვეთის სტატუსის განახლება
// @route   PUT /api/orders/:id/status
// @access  Private/Admin
const updateOrderStatus = asyncHandler(async (req, res) => {
  const order = await Order.findById(req.params.id);
  if (!order) {
    res.status(404);
    throw new Error('შეკვეთა ვერ მოიძებნა');
  }
  const previous = order.status;
  const status = req.body.status || previous;
  if (!Order.schema.path('status').enumValues.includes(status)) throw httpError(400, 'არასწორი სტატუსი');

  // გაუქმებულის აღდგენა: მარაგი ხელახლა იჯავშნება (თუ აღარ არის — 409)
  if (previous === 'cancelled' && status !== 'cancelled') {
    await reclaimOrderResources(order);
    order.stockReserved = true;
    if (order.payment?.method === 'cod') {
      if (order.payment.status === 'cancelled') order.payment.status = 'pay_on_delivery';
      if (!order.salesCounted) {
        await countSales(order.items);
        order.salesCounted = true;
      }
    }
  }
  order.status = status;
  if (status !== previous) order.statusHistory.push({ status });
  // კურიერთან გადახდა ითვლება გადახდილად, როცა შეკვეთა ჩაბარდა
  if (order.status === 'completed' && order.payment?.method === 'cod' && order.payment.status === 'pay_on_delivery') {
    order.payment.status = 'paid';
    order.payment.paidAt = new Date();
  }
  const updated = await order.save();

  if (status === 'cancelled' && previous !== 'cancelled') await releaseOrderResources(order._id);
  if (status !== previous) notifyStatusChange(updated).catch((err) => console.error('[email] order status failed:', err.message));
  res.json(updated);
});

module.exports = { getCheckoutOptions, getCartQuote, getOrderDetails, createOrder, cancelMyOrder, getMyOrders, getOrders, updateOrderStatus };
