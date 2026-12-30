/* დაბრუნება კლიენტის მხრიდან: მხოლოდ საკუთარი შეკვეთა და მოთხოვნა */
const asyncHandler = require('express-async-handler');
const Image = require('../models/Image');
const Order = require('../models/Order');
const ReturnRequest = require('../models/ReturnRequest');
const { storePrivateImage } = require('../services/imageService');
const returns = require('../services/returns');
const { assertFeature } = require('../services/features');
const { storeConfig } = require('../services/storeSettings');
const { httpError, isId } = require('../utils/helpers');
const { fromMinor } = require('../utils/money');

// @route GET /api/return-options/:orderId — რა და როდემდე შეიძლება დაბრუნდეს, მიზეზები და ინსტრუქცია
const getOptions = asyncHandler(async (req, res) => {
  const order = isId(req.params.orderId) ? await Order.findOne({ _id: req.params.orderId, user: req.user._id }) : null;
  if (!order) throw httpError(404, 'შეკვეთა ვერ მოიძებნა');
  const [{ claimed, ...rules }, reasons, settings] = await Promise.all([returns.eligibility(order), returns.returnReasons(), storeConfig()]);
  res.json({ order: order._id, orderNumber: order.orderNumber, ...rules, reasons, instructions: settings.returns.instructions, instructionsEn: settings.returns.instructionsEn });
});
// @route POST /api/return-create/:orderId
const createReturn = asyncHandler(async (req, res) => {
  await assertFeature('returns');
  res.status(201).json(returns.customerReturn(await returns.createReturn(req.user, req.params.orderId, req.body)));
});
// @route GET /api/return-list?page=&status=open
const listReturns = asyncHandler(async (req, res) => {
  const limit = 20;
  const page = Math.max(1, Number(req.query.page) || 1);
  const filter = { user: req.user._id, ...(req.query.status === 'open' ? { status: { $nin: ['completed', 'rejected', 'cancelled'] } } : {}) };
  const [items, total] = await Promise.all([ReturnRequest.find(filter).sort('-createdAt').skip((page - 1) * limit).limit(limit).lean(), ReturnRequest.countDocuments(filter)]);
  res.json({ items: items.map(returns.customerReturn), total, page, pages: Math.max(1, Math.ceil(total / limit)) });
});
const loadOwn = async (req) => {
  const request = isId(req.params.id) ? await ReturnRequest.findOne({ _id: req.params.id, user: req.user._id }) : null;
  if (!request) throw httpError(404, 'მოთხოვნა ვერ მოიძებნა');
  return request;
};
const getReturn = asyncHandler(async (req, res) => {
  const request = await loadOwn(req);
  const refunds = await require('../models/Refund').find({ returnRequest: request._id, status: { $in: ['pending', 'processing', 'completed'] } }).select('amountMinor status completedAt').lean();
  res.json({ ...returns.customerReturn(request), refunds: refunds.map((r) => ({ amount: fromMinor(r.amountMinor), status: r.status, completedAt: r.completedAt })) });
});
const cancelReturn = asyncHandler(async (req, res) => res.json(returns.customerReturn(await returns.cancelReturn(req.params.id, req.user._id))));

// @route POST /api/return-image-upload — პირადი სურათი; საჯარო მისამართი არ აქვს
const uploadImage = asyncHandler(async (req, res) => {
  await assertFeature('returns');
  const image = await storePrivateImage(req.body, req.user._id);
  res.status(201).json({ id: image._id });
});
/** პირადი სურათის პასუხი: ქეში მხოლოდ ბრაუზერში და მოკლე დროით */
const sendPrivate = async (res, filter) => {
  const image = await Image.findOne({ ...filter, visibility: 'private' }).select('large').lean();
  if (!image) throw httpError(404, 'სურათი ვერ მოიძებნა');
  res.set('Cache-Control', 'private, max-age=300').type('image/webp').send(image.large.buffer);
};
// @route GET /api/return-image/:id — მხოლოდ მფლობელი
const getImage = asyncHandler(async (req, res) => {
  if (!isId(req.params.id)) throw httpError(404, 'სურათი ვერ მოიძებნა');
  await sendPrivate(res, { _id: req.params.id, owner: req.user._id });
});
// @route GET /api/return-admin-image/:id — returns.view; მხოლოდ მოთხოვნაზე მიმაგრებული
const getAdminImage = asyncHandler(async (req, res) => {
  if (!isId(req.params.id)) throw httpError(404, 'სურათი ვერ მოიძებნა');
  await sendPrivate(res, { _id: req.params.id, returnRequest: { $exists: true, $ne: null } });
});

module.exports = { getOptions, createReturn, listReturns, getReturn, cancelReturn, uploadImage, getImage, getAdminImage };
