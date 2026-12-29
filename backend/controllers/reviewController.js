const asyncHandler = require('express-async-handler');
const Review = require('../models/Review');
const Product = require('../models/Product');
const Order = require('../models/Order');
const { assertPermission } = require('../middleware/auth');
const { averageRating } = require('../services/productService');
const { httpError, isId, text, toId } = require('../utils/helpers');

const requireId = (id) => {
  if (!isId(id)) throw httpError(404, 'ვერ მოიძებნა');
  return id;
};

/** rating/reviewCount პროდუქტზე — მხოლოდ დამტკიცებული შეფასებებიდან */
const recalcRating = async (productId) => {
  const [row] = await Review.aggregate([
    { $match: { product: toId(productId), status: 'approved' } },
    { $group: { _id: null, sum: { $sum: '$rating' }, count: { $sum: 1 } } },
  ]);
  await Product.updateOne({ _id: productId }, { $set: { rating: averageRating(row?.sum, row?.count), reviewCount: row?.count || 0 } }, { timestamps: false });
};

// @route GET /api/review-list/:productId?page=1 — დამტკიცებული + განაწილება + საკუთარი (ნებისმიერი სტატუსით)
const getReviews = asyncHandler(async (req, res) => {
  const product = toId(requireId(req.params.productId));
  const limit = 10;
  const page = Math.max(1, Number(req.query.page) || 1);
  const filter = { product, status: 'approved' };
  const [reviews, rows, mine] = await Promise.all([
    Review.find(filter).sort('-createdAt').skip((page - 1) * limit).limit(limit).select('displayName rating text isVerifiedPurchase createdAt').lean(),
    Review.aggregate([{ $match: filter }, { $group: { _id: '$rating', count: { $sum: 1 } } }]),
    req.user ? Review.findOne({ product, user: req.user._id }).select('rating text status displayName').lean() : null,
  ]);
  const distribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  rows.forEach((r) => (distribution[r._id] = r.count));
  const total = rows.reduce((s, r) => s + r.count, 0);
  res.json({ reviews, total, page, pages: Math.max(1, Math.ceil(total / limit)), average: averageRating(rows.reduce((s, r) => s + r._id * r.count, 0), total), distribution, mine });
});

// @route POST /api/review-create/:productId  body: { rating, text, displayName? } — ხელახლა გაგზავნა ანაცვლებს და თავიდან გადის მოდერაციას
const createReview = asyncHandler(async (req, res) => {
  const productId = requireId(req.params.productId);
  if (!(await Product.exists({ _id: productId, isActive: true }))) throw httpError(404, 'პროდუქტი ვერ მოიძებნა');
  const rating = Number(req.body.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw httpError(400, 'აირჩიეთ შეფასება 1-დან 5-მდე');

  const isVerifiedPurchase = Boolean(await Order.exists({ user: req.user._id, status: 'completed', 'items.product': productId }));
  const review = await Review.findOneAndUpdate(
    { product: productId, user: req.user._id },
    {
      $set: {
        rating,
        text: text(req.body.text, 2000),
        displayName: text(req.body.displayName, 60) || req.user.firstName || 'მომხმარებელი',
        isVerifiedPurchase,
        status: 'pending',
      },
    },
    { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true }
  );
  await recalcRating(productId);
  res.status(201).json({ rating: review.rating, text: review.text, status: review.status, displayName: review.displayName });
});

// ---- ადმინი
const listAll = asyncHandler(async (req, res) => {
  const filter = ['pending', 'approved', 'rejected'].includes(req.query.status) ? { status: req.query.status } : {};
  const limit = 20;
  const page = Math.max(1, Number(req.query.page) || 1);
  const [items, total, pending] = await Promise.all([
    Review.find(filter).sort('-createdAt').skip((page - 1) * limit).limit(limit).populate('product', 'name slug image').populate('user', 'firstName lastName email').lean(),
    Review.countDocuments(filter),
    Review.countDocuments({ status: 'pending' }),
  ]);
  res.json({ items, total, page, pages: Math.max(1, Math.ceil(total / limit)), pending });
});

// მოსამოწმებელში დაბრუნება შეიძლება გამოქვეყნებულის მოხსნაც იყოს და უარყოფილის აღდგენაც — ორივე უფლება სჭირდება
const MODERATION = { approved: ['reviews.approve'], rejected: ['reviews.reject'], pending: ['reviews.approve', 'reviews.reject'] };
const moderate = asyncHandler(async (req, res) => {
  if (!Object.hasOwn(MODERATION, req.body.status)) throw httpError(400, 'არასწორი სტატუსი');
  assertPermission(req, ...MODERATION[req.body.status]);
  const review = await Review.findByIdAndUpdate(requireId(req.params.id), { status: req.body.status }, { returnDocument: 'after' });
  if (!review) throw httpError(404, 'შეფასება ვერ მოიძებნა');
  await recalcRating(review.product);
  res.json(review);
});

const remove = asyncHandler(async (req, res) => {
  const review = await Review.findByIdAndDelete(requireId(req.params.id));
  if (!review) throw httpError(404, 'შეფასება ვერ მოიძებნა');
  await recalcRating(review.product);
  res.json({ message: 'შეფასება წაიშალა' });
});

module.exports = { getReviews, createReview, listAll, moderate, remove };
