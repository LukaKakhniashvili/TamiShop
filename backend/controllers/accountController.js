/* მომხმარებლის მონაცემები: სურვილები, კალათის სინქრონიზაცია, მისამართები, ბოლოს ნანახი. ყველა — მხოლოდ საკუთარი */
const asyncHandler = require('express-async-handler');
const User = require('../models/User');
const Wishlist = require('../models/Wishlist');
const Product = require('../models/Product');
const { CITY_NAMES } = require('../constants/checkout');
const { normalizeLines } = require('../services/pricing');
const { productsByIds } = require('./productController');
const { httpError, isId, text } = require('../utils/helpers');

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

// @route PUT /api/cart-save  body: { items }
const saveCart = asyncHandler(async (req, res) => {
  const cart = normalizeLines(req.body.items);
  const user = await User.findByIdAndUpdate(req.user._id, { $set: { cart } }, { returnDocument: 'after' });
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
  const user = await User.findByIdAndUpdate(req.user._id, { $set: { cart: [...map.values()].slice(0, 60) } }, { returnDocument: 'after' });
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
const addressInput = (body) => {
  const address = {
    label: text(body.label, 40),
    firstName: text(body.firstName, 100),
    lastName: text(body.lastName, 100),
    phone: text(body.phone, 30),
    city: text(body.city, 100),
    street: text(body.street, 300),
    details: text(body.details, 300),
    postalCode: text(body.postalCode, 20),
    isDefault: body.isDefault === true,
  };
  if (!CITY_NAMES.has(address.city)) throw httpError(400, 'აირჩიეთ ქალაქი სიიდან', { fields: { city: 'აირჩიეთ ქალაქი სიიდან' } });
  if (address.street.length < 5) throw httpError(400, 'მიუთითეთ სრული მისამართი', { fields: { street: 'მიუთითეთ სრული მისამართი' } });
  return address;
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
  req.user.addresses.push(addressInput(req.body));
  res.status(201).json(await saveAddresses(req.user, req.user.addresses.at(-1)));
});
const updateAddress = asyncHandler(async (req, res) => {
  const address = req.user.addresses.id(req.params.id);
  if (!address) throw httpError(404, 'მისამართი ვერ მოიძებნა');
  address.set(addressInput(req.body));
  res.json(await saveAddresses(req.user, address));
});
const deleteAddress = asyncHandler(async (req, res) => {
  const address = req.user.addresses.id(req.params.id);
  if (!address) throw httpError(404, 'მისამართი ვერ მოიძებნა');
  address.deleteOne();
  res.json(await saveAddresses(req.user));
});

module.exports = { getWishlist, addToWishlist, removeFromWishlist, saveCart, mergeCart, syncViewed, getAddresses, createAddress, updateAddress, deleteAddress };
