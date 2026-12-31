/* მომხმარებლის მონაცემები: სურვილები, კალათის სინქრონიზაცია, მისამართები, ბოლოს ნანახი. ყველა — მხოლოდ საკუთარი */
const asyncHandler = require('express-async-handler');
const User = require('../models/User');
const Wishlist = require('../models/Wishlist');
const Product = require('../models/Product');
const Notification = require('../models/Notification');
const Order = require('../models/Order');
const ReturnRequest = require('../models/ReturnRequest');
const { readAddress } = require('../services/checkout');
const delivery = require('../services/delivery');
const emailChange = require('../services/emailChange');
const { loadAccessibleOrder, customerOrder } = require('../services/orderAccess');
const { normalizeLines, quoteCart } = require('../services/pricing');
const { MINE } = require('./orderController');
const { sessionUser } = require('./authController');
const { productsByIds } = require('./productController');
const { httpError, isId, text } = require('../utils/helpers');
const { fromMinor, toMinor } = require('../utils/money');
const { PHONE_RE } = require('../utils/phone');

const MAX_WISHLIST = 200;
const MAX_VIEWED = 20;
const MAX_ADDRESSES = 10;

const idArray = (v, max) => [...new Set((Array.isArray(v) ? v : []).map(String).filter(isId))].slice(0, max);

// ---- სურვილების სია
const wishlistIds = async (userId) => ((await Wishlist.findOne({ user: userId }).lean())?.products || []).map(String);

// @route GET /api/wishlist-list — პროდუქტები მიმდინარე ფასითა და მარაგით; მოხსნილი: unavailable: true
const getWishlist = asyncHandler(async (req, res) => {
  const ids = await wishlistIds(req.user._id);
  res.json({ ids, products: await productsByIds(ids, { includeHidden: true }) });
});

// @route POST /api/wishlist-add  body: { ids: [] } — ერთი ან რამდენიმე (სტუმრის სიის გაერთიანება შესვლისას)
const addToWishlist = asyncHandler(async (req, res) => {
  const requested = idArray(req.body.ids, MAX_WISHLIST);
  const existing = (await Product.find({ _id: { $in: requested } }).select('_id').lean()).map((p) => p._id);
  await Wishlist.updateOne({ user: req.user._id }, { $addToSet: { products: { $each: existing } } }, { upsert: true });
  res.json({ ids: await wishlistIds(req.user._id) });
});

// @route DELETE /api/wishlist-remove/:id
const removeFromWishlist = asyncHandler(async (req, res) => {
  if (isId(req.params.id)) await Wishlist.updateOne({ user: req.user._id }, { $pull: { products: req.params.id } });
  res.json({ ids: await wishlistIds(req.user._id) });
});

// ---- კალათა (ანგარიშზე შენახული ასლი)
const cartResponse = (user) => ({ items: user.cart.map((l) => ({ productId: l.productId, variantId: l.variantId, quantity: l.quantity })) });

/** დრო მხოლოდ რეალურ ცვლილებაზე ახლდება: გვერდის გახსნა მიტოვებულ კალათას აქტიურად არ აქცევს */
const signature = (cart) => cart.map((l) => `${l.productId}:${l.variantId || ''}:${l.quantity}`).sort().join('|');
const cartChange = (user, cart) => (signature(user.cart) === signature(cart) && user.cartUpdatedAt ? {} : { cartUpdatedAt: new Date() });

// @route PUT /api/cart-save  body: { items }
const saveCart = asyncHandler(async (req, res) => {
  const cart = normalizeLines(req.body.items);
  const user = await User.findByIdAndUpdate(req.user._id, { $set: { cart, ...cartChange(req.user, cart) } }, { returnDocument: 'after' });
  res.json(cartResponse(user));
});

// @route POST /api/cart-merge  body: { items } — შესვლისას.
// წესი: გაერთიანება; ერთი და იგივე პროდუქტი/ვარიანტი ორივეგან → უფრო დიდი რაოდენობა (არა ჯამი,
// რომ ხელახალი შესვლა რაოდენობას არ აორმაგებდეს).
const mergeCart = asyncHandler(async (req, res) => {
  const map = new Map();
  [...normalizeLines(req.user.cart.map((l) => ({ productId: String(l.productId), variantId: l.variantId && String(l.variantId), quantity: l.quantity }))), ...normalizeLines(req.body.items)].forEach((l) => {
    const key = `${l.productId}:${l.variantId || ''}`;
    map.set(key, { ...l, quantity: Math.max(l.quantity, map.get(key)?.quantity || 0) });
  });
  const cart = [...map.values()].slice(0, 60);
  const user = await User.findByIdAndUpdate(req.user._id, { $set: { cart, ...cartChange(req.user, cart) } }, { returnDocument: 'after' });
  res.json(cartResponse(user));
});

// ---- ბოლოს ნანახი
// @route POST /api/viewed-sync  body: { ids } — უახლესი პირველი; აბრუნებს გაერთიანებულ სიას
const syncViewed = asyncHandler(async (req, res) => {
  const merged = idArray([...idArray(req.body.ids, MAX_VIEWED), ...req.user.recentlyViewed], MAX_VIEWED);
  await User.updateOne({ _id: req.user._id }, { $set: { recentlyViewed: merged } });
  res.json({ ids: merged });
});

// ---- მისამართები
/** იგივე წესები, რაც შეკვეთას (services/checkout.js); სახელები ენის მიხედვით შეკვეთისას ხელახლა აიღება */
const addressInput = async (body) => {
  const { errors, address } = readAddress(await delivery.loadConfig(), body);
  const phone = text(body.phone, 30);
  if (phone && !PHONE_RE.test(phone)) errors.phone = 'შეიყვანეთ სწორი ტელეფონის ნომერი';
  if (Object.keys(errors).length) throw httpError(400, Object.values(errors)[0], { fields: errors });
  const { country = '', region = '', city, street, building, apartment, floor, details, postalCode, locationId } = address;
  return {
    label: text(body.label, 40), firstName: text(body.firstName, 100), lastName: text(body.lastName, 100), phone, instructions: text(body.instructions, 500), isDefault: body.isDefault === true,
    country, region, city, street, building, apartment, floor, details, postalCode, locationId,
  };
};
const saveAddresses = async (user, current) => {
  if (current?.isDefault) user.addresses.forEach((a) => { if (a !== current) a.isDefault = false; });
  if (user.addresses.length && !user.addresses.some((a) => a.isDefault)) user.addresses[0].isDefault = true;
  await user.save();
  return user.addresses;
};

const getAddresses = asyncHandler(async (req, res) => res.json(req.user.addresses));
const createAddress = asyncHandler(async (req, res) => {
  if (req.user.addresses.length >= MAX_ADDRESSES) throw httpError(400, `შეგიძლიათ შეინახოთ მაქსიმუმ ${MAX_ADDRESSES} მისამართი`);
  req.user.addresses.push(await addressInput(req.body));
  res.status(201).json(await saveAddresses(req.user, req.user.addresses.at(-1)));
});
const updateAddress = asyncHandler(async (req, res) => {
  const address = req.user.addresses.id(req.params.id);
  if (!address) throw httpError(404, 'მისამართი ვერ მოიძებნა');
  address.set(await addressInput(req.body));
  res.json(await saveAddresses(req.user, address));
});
const deleteAddress = asyncHandler(async (req, res) => {
  const address = req.user.addresses.id(req.params.id);
  if (!address) throw httpError(404, 'მისამართი ვერ მოიძებნა');
  address.deleteOne();
  res.json(await saveAddresses(req.user));
});

// ---- მიმოხილვა და განმეორებითი შეკვეთა
// @route GET /api/account-overview
const getOverview = asyncHandler(async (req, res) => {
  const mine = { user: req.user._id, ...MINE };
  const active = { ...mine, status: { $nin: ['completed', 'cancelled'] } };
  const [recent, orderCount, activeCount, returns, unread, wishlist] = await Promise.all([
    Order.find(mine).sort('-createdAt').limit(3),
    Order.countDocuments(mine),
    Order.countDocuments(active),
    ReturnRequest.find({ user: req.user._id, status: { $nin: ['completed', 'rejected', 'cancelled'] } }).sort('-createdAt').limit(3).select('number status orderNumber type createdAt').lean(),
    Notification.countDocuments({ audience: 'customer', user: req.user._id, readAt: null }),
    wishlistIds(req.user._id),
  ]);
  res.json({ recentOrders: recent.map(customerOrder), orderCount, activeOrders: activeCount, activeReturns: returns, unreadNotifications: unread, wishlistCount: wishlist.length });
});
/**
 * @route GET /api/order-reorder/:id — ძველი შეკვეთის ნივთები დღევანდელი ფასითა და მარაგით. კალათას არ ცვლის: კლიენტი ხედავს, რა შეიცვალა
 * და რა აღარ იყიდება. პასუხი: { items: [{ productId, variantId, quantity }], changed: [...], unavailable: [...] }
 */
const getReorder = asyncHandler(async (req, res) => {
  const order = await loadAccessibleOrder(req, req.params.id);
  const brief = (i) => ({ name: i.name, nameEn: i.nameEn, variantLabel: i.variantLabel, variantLabelEn: i.variantLabelEn });
  const wanted = normalizeLines(order.items.map((i) => ({ productId: String(i.product), variantId: i.variantId && String(i.variantId), quantity: i.quantity })));
  const { lines } = await quoteCart({ items: wanted, customer: { userId: req.user?._id } });
  const result = { items: [], changed: [], unavailable: [] };
  for (const [index, line] of wanted.entries()) {
    const now = lines[index];
    const old = order.items.find((i) => String(i.product) === line.productId && String(i.variantId || '') === String(line.variantId || ''));
    const blocked = !now || ['UNAVAILABLE', 'VARIANT_UNAVAILABLE', 'VARIANT_REQUIRED', 'OUT_OF_STOCK'].includes(now.issue?.code);
    const quantity = now?.issue ? Math.min(line.quantity, now.issue.available ?? now.available ?? 0) : line.quantity;
    if (blocked || quantity < 1) {
      result.unavailable.push({ ...brief(old), code: now?.issue?.code || 'UNAVAILABLE' });
      continue;
    }
    result.items.push({ productId: line.productId, variantId: line.variantId, quantity });
    const priceChanged = toMinor(old.price) !== toMinor(now.price);
    if (priceChanged || quantity !== line.quantity) result.changed.push({ ...brief(old), oldPrice: fromMinor(toMinor(old.price)), price: now.price, requested: line.quantity, quantity });
  }
  res.json(result);
});

// ---- ელ. ფოსტის შეცვლა
const sendEmailChange = asyncHandler(async (req, res) => {
  try {
    res.json(await emailChange.requestEmailChange(req.user, req.body));
  } catch (err) {
    if (err.details?.resendAvailableInSeconds) res.set('Retry-After', String(err.details.resendAvailableInSeconds));
    throw err;
  }
});
const verifyEmailChange = asyncHandler(async (req, res) => res.json({ user: sessionUser(await emailChange.confirmEmailChange(req.user, req.body)) }));

module.exports = { getOverview, getReorder, sendEmailChange, verifyEmailChange, getWishlist, addToWishlist, removeFromWishlist, saveCart, mergeCart, syncViewed, getAddresses, createAddress, updateAddress, deleteAddress };
