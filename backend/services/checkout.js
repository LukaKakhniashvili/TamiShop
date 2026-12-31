const Order = require('../models/Order');
const Product = require('../models/Product');
const { ORDER_PREFIX } = require('../constants/brand');
const { MANUAL_PAYMENT_METHODS } = require('../constants/checkout');
const delivery = require('./delivery');
const ledger = require('./ledger');
const { thresholdOf, stockStatus } = require('./inventory');
const { kick, notify } = require('./notifications/outbox');
const { applyConfirmedOrderEffects, emitConfirmed, reservationDeadline, sweepExpired } = require('./orderPayments');
const { reserveOrder, claimPromos } = require('./orderInventory');
const { acknowledgements } = require('./pages');
const { checkMethod } = require('./paymentMethods');
const { quoteCart, normalizeLines } = require('./pricing');
const { storeConfig } = require('./storeSettings');
const { httpError, text } = require('../utils/helpers');
const { documentNumber } = require('../utils/numbers');
const { PHONE_RE, hasRegisteredPhone } = require('../utils/phone');
const { inTransaction } = require('../utils/transaction');

/*
 * შეკვეთის გაფორმება. კლიენტის მოთხოვნიდან მიიღება მხოლოდ არჩევანი (პროდუქტი, მისამართი, მეთოდები); ფასი, მარაგი, ტარიფი და
 * ფასდაკლება სერვერზე თავიდან ითვლება. რეზერვი, პრომოკოდი, შეკვეთა და ტრანზაქცია ერთად ინახება ან არცერთი.
 */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ADDRESS_LIMITS = { building: 40, apartment: 40, floor: 20, details: 300, postalCode: 20 };

const destinationOf = (address) => ({ locationId: text(address?.locationId, 40), city: text(address?.city, 100) });

/** მისამართის ველები ერთი წესით: შეკვეთაც და შენახული მისამართიც. აბრუნებს { errors, address } */
const readAddress = (config, input) => {
  const errors = {};
  const destination = delivery.findDestination(config, destinationOf(input));
  if (!destination) errors.city = 'აირჩიეთ ქალაქი სიიდან';
  const street = text(input?.street, 300);
  const building = text(input?.building, 40);
  if (street.length < (building ? 2 : 5)) errors.street = 'მიუთითეთ სრული მისამართი (ქუჩა, სახლი, ბინა)';
  const rest = Object.fromEntries(Object.entries(ADDRESS_LIMITS).map(([k, max]) => [k, text(input?.[k], max)]));
  return { errors, destination, address: destination ? { ...delivery.addressSnapshot(config, destination), street, ...rest } : null };
};

const validate = ({ body, user, config, method, checkout }) => {
  const { items, customerInfo: info = {}, termsAccepted } = body;
  const errors = {};
  if (!Array.isArray(items) || items.length === 0) errors.items = 'კალათა ცარიელია';
  else if (normalizeLines(items).length === 0 || items.some((i) => !i?.productId || !Number.isInteger(i.quantity) || i.quantity < 1)) errors.items = 'კალათის მონაცემები არასწორია';
  if (!text(info?.firstName)) errors.firstName = 'შეიყვანეთ სახელი';
  if (!text(info?.lastName)) errors.lastName = 'შეიყვანეთ გვარი';
  // ტელეფონი მხოლოდ ანგარიშიდან აიღება — მოთხოვნაში გამოგზავნილი ნომერი არ გამოიყენება
  if (!hasRegisteredPhone(user)) errors.phone = 'შეკვეთისთვის საჭიროა დადასტურებული ტელეფონის ნომერი';
  // ელ. ფოსტა არასავალდებულოა (გამოიყენება ანგარიშის მისამართი)
  if (text(info?.email) && !EMAIL_RE.test(text(info.email))) errors.email = 'შეიყვანეთ სწორი ელ. ფოსტა';
  if (!method) errors.deliveryMethod = 'აირჩიეთ მიწოდების მეთოდი';
  const place = method?.type === 'pickup' ? null : readAddress(config, info?.address);
  Object.assign(errors, place?.errors);
  if (method?.type === 'pickup' && !config.pickups.some((p) => String(p._id) === String(body.pickupLocationId || ''))) errors.pickupLocation = 'აირჩიეთ გატანის წერტილი';
  if (text(info?.recipient?.phone) && !PHONE_RE.test(text(info.recipient.phone))) errors.recipientPhone = 'შეიყვანეთ სწორი ტელეფონის ნომერი';
  if (checkout.error) errors[checkout.error.field] = checkout.error.message;
  if (termsAccepted !== true) errors.terms = 'საჭიროა წესებსა და პირობებზე დათანხმება';
  return { errors, place };
};

const itemOf = (l) => ({
  product: l.productId,
  variantId: l.variantId,
  variantLabel: l.variantLabel,
  variantLabelEn: l.variantLabelEn,
  sku: l.sku,
  name: l.name,
  nameEn: l.nameEn,
  slug: l.slug,
  image: l.image.startsWith('data:') ? '' : l.image, // ძველი base64 სურათი შეკვეთაში არ კოპირდება
  price: l.price,
  oldPrice: l.oldPrice,
  quantity: l.quantity,
  stockTracked: l.stockTracked,
  category: l.category || undefined,
  brand: l.brand || undefined,
  ...(l.discount !== undefined ? { discount: l.discount } : {}),
});
const deliverySnapshot = (d, pickup) => ({
  method: d.id, type: d.type, label: d.label, labelEn: d.labelEn, cost: d.cost, baseCost: d.baseCost, discount: d.discount, freeReason: d.freeReason || undefined, estimate: d.estimate, estimateEn: d.estimateEn,
  minTime: d.minTime ?? undefined, maxTime: d.maxTime ?? undefined, timeUnit: d.timeUnit, instructions: d.instructions, instructionsEn: d.instructionsEn, ...(pickup ? { pickup } : {}),
});

/** კალათის პრობლემა → 409 ახალი quote-ით, რომ მყიდველმა ცვლილება ნახოს და თვითონ დაადასტუროს */
const assertQuote = (quote, { promoCode, expectedTotal }) => {
  const problem = quote.lines.find((l) => l.issue);
  if (problem) throw httpError(409, `${problem.name ? `${problem.name}: ` : ''}${problem.issue.message}`, { code: 'CART_CHANGED', quote });
  if (promoCode && !quote.promo?.valid) throw httpError(409, quote.promo?.message || 'პრომოკოდი არასწორია', { code: 'PROMO_INVALID', quote });
  if (quote.orderIssue) throw httpError(409, `${quote.orderIssue.message} (${quote.orderIssue.amount} ₾)`, { code: quote.orderIssue.code, quote });
  if (!quote.delivery) throw httpError(409, quote.deliveryIssue?.message || 'მიწოდების მეთოდი მიუწვდომელია', { code: 'DELIVERY_UNAVAILABLE', quote });
  if (typeof expectedTotal === 'number' && Math.abs(expectedTotal - quote.total) >= 0.005) throw httpError(409, 'ფასი შეიცვალა - გადაამოწმეთ შეკვეთა და დაადასტურეთ თავიდან', { code: 'PRICE_CHANGED', quote });
};

/**
 * შეკვეთის ჩაწერა ტრანზაქციაში. ნომრის დამთხვევისას ახლით ცდის. after(order, session) — დამატებითი ჩანაწერები იმავე ტრანზაქციაში.
 * onDuplicate — idempotencyKey უკვე გამოყენებულია (ორმაგი გაგზავნა)
 */
const insertOrder = async (draft, { after, onDuplicate = async () => null } = {}) => {
  for (let attempt = 0; ; attempt++) {
    try {
      const order = await inTransaction(async (session) => {
        const created = new Order({ ...draft, orderNumber: documentNumber(ORDER_PREFIX, 5) });
        await reserveOrder(created, session);
        await claimPromos(created, session);
        await created.save({ session });
        await after?.(created, session);
        return created;
      });
      return { order, created: true };
    } catch (err) {
      if (err.code !== 11000) throw err;
      const first = await onDuplicate();
      if (first) return { order: first, created: false };
      if (attempt >= 4) throw err;
    }
  }
};

/** რეზერვის შემდეგ ზღვარს მიღწეული ერთეულები — თანამშრომლის შეტყობინება, დღეში ერთხელ თითოზე */
const reportLowStock = async (order) => {
  const tracked = order.items.filter((i) => i.stockTracked);
  if (!tracked.length) return;
  const [products, { lowStockThreshold }] = await Promise.all([Product.find({ _id: { $in: tracked.map((i) => i.product) } }).select('variants stockQuantity reservedQuantity lowStockThreshold').lean(), storeConfig()]);
  const day = new Date().toISOString().slice(0, 10);
  for (const line of tracked) {
    const product = products.find((p) => String(p._id) === String(line.product));
    const item = line.variantId ? product?.variants.find((v) => String(v._id) === String(line.variantId)) : product;
    if (!item || !['low_stock', 'out_of_stock'].includes(stockStatus(item, thresholdOf(item, product, lowStockThreshold)))) continue;
    await notify('staff.low_stock', { key: `low-stock/${line.product}/${line.variantId || ''}/${day}`, data: { sku: line.sku || line.name, link: { type: 'inventory', id: String(line.product) } } });
  }
};

/** @returns {{ order, created } | { invalid: { field: message } }} */
const createOrder = async (user, body, language) => {
  const [config, settings] = await Promise.all([delivery.loadConfig(), storeConfig()]);
  const deliveryMethod = text(body.deliveryMethod, 40) || config.defaultMethod || config.methods[0]?.code;
  const method = config.methods.find((m) => m.code === deliveryMethod);
  const paymentCheck = { delivery: method && { id: method.code, paymentMethods: method.paymentMethods }, bank: body.bank ?? null };
  const { errors, place } = validate({ body, user, config, method, checkout: await checkMethod(body.paymentMethod, paymentCheck) });
  if (Object.keys(errors).length) return { invalid: errors };

  const idempotencyKey = /^[\w-]{16,64}$/.test(String(body.idempotencyKey || '')) ? String(body.idempotencyKey) : undefined;
  const findDuplicate = async () => {
    const existing = idempotencyKey ? await Order.findOne({ idempotencyKey }) : null;
    return existing && String(existing.user) === String(user._id) ? existing : null;
  };
  const duplicate = await findDuplicate();
  if (duplicate) return { order: duplicate, created: false };

  await sweepExpired(); // ვადაგასული რეზერვი სხვა მყიდველს არ უნდა უშლიდეს
  const { customerInfo } = body;
  const email = text(customerInfo.email, 200).toLowerCase() || user.email;
  const promoCode = text(body.promoCode, 40);
  const quote = await quoteCart({
    items: body.items, promoCode, deliveryMethod, pickupLocationId: text(body.pickupLocationId, 40), customer: { userId: user._id, email },
    ...(place ? { destination: { locationId: String(place.destination._id) } } : {}),
  });
  assertQuote(quote, { promoCode, expectedTotal: body.expectedTotal });

  // ლიმიტები საბოლოო თანხით
  const { method: payment, error } = await checkMethod(body.paymentMethod, { ...paymentCheck, amount: quote.total });
  if (error) return { invalid: { [error.field]: error.message } };
  const manual = MANUAL_PAYMENT_METHODS.includes(payment.code);
  const cod = payment.code === 'cod';
  const snapshot = deliverySnapshot(quote.delivery, quote.pickup);
  const draft = {
    user: user._id,
    idempotencyKey,
    language,
    items: quote.lines.map(itemOf),
    itemsTotal: quote.itemsTotal,
    discounts: { bundle: quote.bundleDiscount, promo: quote.promoDiscount, promoCode: quote.promo?.valid ? quote.promo.code : undefined, ...(quote.promotions.length ? { promotions: quote.promotions } : {}) },
    totalPrice: quote.total,
    customerInfo: {
      firstName: text(customerInfo.firstName, 100),
      lastName: text(customerInfo.lastName, 100),
      phone: text(user.phone, 30), // ასლი შეკვეთის მომენტში: ნომრის შემდგომი შეცვლა ძველ შეკვეთას არ ეხება
      email,
      address: place ? place.address : { city: quote.pickup.city, cityEn: quote.pickup.cityEn },
      recipient: { name: text(customerInfo.recipient?.name, 200), phone: text(customerInfo.recipient?.phone, 30) },
      instructions: settings.commerce.checkoutNotes ? text(customerInfo.instructions, 500) : '',
    },
    delivery: snapshot,
    fulfillment: { status: 'not_started', at: new Date() },
    payment: {
      method: payment.code,
      label: payment.name, labelEn: payment.nameEn, instructions: payment.instructions || undefined, instructionsEn: payment.instructionsEn || undefined,
      // კურიერთან გადახდა — მიტანისას; დანარჩენი — მოლოდინში, სანამ ბანკი ან თანამშრომელი არ დაადასტურებს
      status: cod ? 'pay_on_delivery' : 'pending',
      ...(payment.code === 'card' ? { provider: body.bank } : {}),
    },
    statusHistory: [{ status: 'pending', actor: 'customer' }],
    termsAcceptedAt: new Date(),
    acknowledgements: await acknowledgements(language),
    returnPolicy: { enabled: settings.features.returns, periodDays: settings.returns.periodDays, statuses: settings.returns.statuses, exchanges: settings.returns.exchanges },
    stockReserved: true,
    inventory: { state: 'reserved', at: new Date() },
    ...(cod ? {} : { reservationExpiresAt: await reservationDeadline(payment.code) }),
  };

  const result = await insertOrder(draft, {
    onDuplicate: findDuplicate,
    after: async (order, session) => {
      if (!manual) return; // ბარათი: ტრანზაქცია ბანკის სესიასთან ერთად იქმნება (POST /api/payment-init/:orderId)
      await ledger.createTransaction(order, {}, session);
      await emitConfirmed(order, session);
    },
  });
  if (result.created) {
    if (cod) await applyConfirmedOrderEffects(result.order);
    kick();
    reportLowStock(result.order).catch((err) => console.error('[inventory] low stock report failed:', err.message));
  }
  return result;
};

module.exports = { createOrder, insertOrder, readAddress, itemOf, deliverySnapshot, assertQuote, reportLowStock };
