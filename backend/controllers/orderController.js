const asyncHandler = require('express-async-handler');
const Order = require('../models/Order');
const { DEFAULT_DELIVERY_METHOD } = require('../constants/checkout');
const checkout = require('../services/checkout');
const delivery = require('../services/delivery');
const { RECEIVED } = require('../services/ledger');
const { orderPdf, sendPdf } = require('../services/orderDocuments');
const { cancelUnpaidOrder } = require('../services/orderPayments');
const { publicPageList } = require('../services/pages');
const { checkoutMethods } = require('../services/paymentMethods');
const { quoteCart } = require('../services/pricing');
const { customerReturnState } = require('../services/returns');
const { storeConfig } = require('../services/storeSettings');
const { loadAccessibleOrder, customerOrder: orderResponse } = require('../services/orderAccess');
const { text, httpError } = require('../utils/helpers');

const languageOf = (value) => (value === 'en' ? 'en' : 'ka');

// @desc    გაფორმების პარამეტრები: ადგილები, მიწოდება, გატანის წერტილები, გადახდის მეთოდები, ბანკები
// @route   GET /api/order-checkout-options
// @access  Public
const getCheckoutOptions = asyncHandler(async (req, res) => {
  const [config, settings, payment, pages] = await Promise.all([delivery.loadConfig(), storeConfig(), checkoutMethods(), publicPageList()]);
  const tree = delivery.destinationTree(config);
  const { minOrderAmount, maxItemQuantity, checkoutNotes, guestCart, confirmationNote, confirmationNoteEn } = settings.commerce;
  const deliveryMethods = delivery.resolveOptions(config, { destination: null, pickupEnabled: settings.features.pickup }).map(({ available, reason, cost, discount, freeReason, ...m }) => ({ ...m, cost: m.baseCost }));
  res.json({
    ...tree,
    deliveryMethods,
    defaultDeliveryMethod: config.defaultMethod || deliveryMethods[0]?.id || DEFAULT_DELIVERY_METHOD,
    pickupLocations: settings.features.pickup ? config.pickups.map((p) => delivery.pickupView(config, p)) : [],
    // enabled: false — მეთოდი ჩანს, მაგრამ დროებით მიუწვდომელია. banks[].mode: 'live' | 'sandbox' | null
    ...payment,
    rules: { minOrderAmount, maxItemQuantity, checkoutNotes, guestCart, confirmationNote, confirmationNoteEn },
    acknowledgements: pages.filter((p) => p.checkoutAcknowledgement).map(({ slug, title, titleEn }) => ({ slug, title, titleEn })),
  });
});

// @desc    კალათის გადათვლა: მიმდინარე ფასები, მარაგი, კომპლექტები, პრომოკოდი, მიწოდება არჩეულ მისამართზე
// @route   POST /api/cart-quote   body: { items: [{ productId, variantId?, quantity }], promoCode?, deliveryMethod?, destination?: { locationId?, city? }, pickupLocationId?, email? }
// @access  Public
const getCartQuote = asyncHandler(async (req, res) => {
  const { items, promoCode, deliveryMethod, destination, pickupLocationId, email } = req.body;
  if (!req.user && (await storeConfig()).commerce.guestCart === false) throw httpError(401, 'კალათის გამოსაყენებლად შედით ანგარიშში', { code: 'LOGIN_REQUIRED' });
  res.json(
    await quoteCart({
      items,
      promoCode: text(promoCode, 40),
      deliveryMethod: text(deliveryMethod, 40) || undefined,
      destination: { locationId: text(destination?.locationId, 40), city: text(destination?.city, 100) },
      pickupLocationId: text(pickupLocationId, 40),
      customer: { userId: req.user?._id, email: req.user?.email || text(email, 200) },
    })
  );
});

// @desc    შეკვეთის შექმნა. მყიდველი და ტელეფონი — ავტორიზებული ანგარიშიდან
// @route   POST /api/order-create
// body: { items: [{ productId, variantId?, quantity }],
//         customerInfo: { firstName, lastName, email, address?: { locationId | city, street, building?, apartment?, floor?, details?, postalCode? }, recipient?: { name, phone }, instructions? },
//         deliveryMethod, pickupLocationId?, paymentMethod: 'card' | 'cod' | 'bank_transfer', bank?: 'BOG' | 'TBC', promoCode?, termsAccepted: true, language?: 'ka' | 'en',
//         expectedTotal?: number — თუ სერვერის ჯამი განსხვავდება, 409 PRICE_CHANGED + ახალი quote,
//         idempotencyKey?: string (UUID) }
// ბარათით: იქმნება მოლოდინში მყოფი შეკვეთა; გადახდა — POST /api/payment-init/:orderId
const createOrder = asyncHandler(async (req, res) => {
  const { invalid, order, created } = await checkout.createOrder(req.user, req.body, languageOf(req.body.language));
  if (invalid) return res.status(400).json({ message: Object.values(invalid)[0], fields: invalid, ...(invalid.phone ? { code: 'PHONE_VERIFICATION_REQUIRED' } : {}) });
  res.status(created ? 201 : 200).json(orderResponse(order));
});

/** კლიენტის გაუქმება: ონლაინ გადაუხდელი — ყოველთვის; დანარჩენი — მხოლოდ დამუშავებამდე და თუ პარამეტრი უშვებს */
const canCancel = async (order) => {
  if (order.status !== 'pending' || RECEIVED.includes(order.payment?.status) || order.exchangeOf?.returnNumber) return false;
  return ['card', 'bank_transfer'].includes(order.payment?.method) || (await storeConfig()).commerce.customerCancellation === 'pending';
};
/** შეკვეთა და ის, რაც კლიენტს ახლა შეუძლია */
const withActions = async (order) => ({
  ...orderResponse(order),
  actions: {
    cancel: await canCancel(order),
    pay: order.payment?.method === 'card' && order.status === 'pending' && !RECEIVED.includes(order.payment.status) && Boolean(order.user),
    ...(order.user ? await customerReturnState(order) : { return: false }),
  },
});

// @desc    ერთი შეკვეთა — მფლობელისთვის (ანგარიში ან სტუმრის X-Order-Token)
// @route   GET /api/order-details/:id
const getOrderDetails = asyncHandler(async (req, res) => res.json(await withActions(await loadAccessibleOrder(req, req.params.id))));

// @desc    გადაუხდელი ან დაუმუშავებელი შეკვეთის გაუქმება მომხმარებლის მიერ
// @route   POST /api/order-cancel/:id   body: { reason?: 'cart_changed' | 'customer_cancelled' }
// @access  მფლობელი (ანგარიში ან სტუმრის ტოკენი)
const cancelMyOrder = asyncHandler(async (req, res) => {
  const order = await loadAccessibleOrder(req, req.params.id);
  if (order.status === 'cancelled') return res.json({ cancelled: true, order: orderResponse(order) });
  if (RECEIVED.includes(order.payment?.status)) return res.status(409).json({ message: 'შეკვეთა უკვე გადახდილია', status: 'paid', order: orderResponse(order) });
  if (!(await canCancel(order))) throw httpError(409, 'ეს შეკვეთა უკვე დადასტურებულია და აქედან ვერ გაუქმდება', { code: 'CANCELLATION_NOT_ALLOWED' });

  const reason = req.body?.reason === 'cart_changed' ? 'კალათა შეიცვალა - შეიქმნა ახალი შეკვეთა' : 'მომხმარებელმა გააუქმა';
  const result = await cancelUnpaidOrder(order, reason);
  if (result.alreadyPaid) return res.status(409).json({ message: 'შეკვეთა უკვე გადახდილია', status: 'paid', order: orderResponse(result.order) });
  if (result.order.status !== 'cancelled') throw httpError(409, 'შეკვეთის დამუშავება უკვე დაიწყო', { code: 'ORDER_STATUS_CONFLICT' });
  res.json({ cancelled: true, order: orderResponse(result.order) });
});

/** ბარათით გადაუხდელი მცდელობა შეკვეთად არ ითვლება */
const MINE = { $or: [{ 'payment.method': { $ne: 'card' } }, { 'payment.status': { $in: RECEIVED } }, { 'exchangeOf.returnNumber': { $exists: true } }] };
// @desc    ჩემი შეკვეთები: status — active | completed | cancelled; გვერდების გარეშე მოთხოვნა ბოლო 100-ს აბრუნებს მასივად (ძველი ფორმატი)
// @route   GET /api/order-my-list?page=&limit=&status=
const getMyOrders = asyncHandler(async (req, res) => {
  const { status } = req.query;
  const filter = { user: req.user._id, ...MINE, ...(status === 'active' ? { status: { $nin: ['completed', 'cancelled'] } } : ['completed', 'cancelled'].includes(status) ? { status } : {}) };
  if (req.query.page === undefined) return res.json((await Order.find(filter).sort('-createdAt').limit(100)).map(orderResponse));
  const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 10));
  const page = Math.max(1, Number(req.query.page) || 1);
  const [orders, total] = await Promise.all([Order.find(filter).sort('-createdAt').skip((page - 1) * limit).limit(limit), Order.countDocuments(filter)]);
  res.json({ orders: orders.map(orderResponse), total, page, pages: Math.max(1, Math.ceil(total / limit)) });
});

// @route   GET /api/order-document/:id?lang=ka|en — შეკვეთის ამონაწერი PDF-ში
const getMyOrderDocument = asyncHandler(async (req, res) => sendPdf(res, await loadAccessibleOrder(req, req.params.id), languageOf(req.query.lang), orderPdf));

module.exports = { getCheckoutOptions, getCartQuote, getOrderDetails, createOrder, cancelMyOrder, getMyOrders, getMyOrderDocument, MINE };
