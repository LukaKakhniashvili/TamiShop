const asyncHandler = require('express-async-handler');
const ImageModel = require('../models/Image');
const { staffName } = require('../middleware/auth');
const { storeImage, SMALL } = require('../services/imageService');
const { httpError, isId } = require('../utils/helpers');

// @route POST /api/image-upload — სხეული: ფაილის ბაიტები (Content-Type: image/*). პასუხი: { url }
const uploadImage = asyncHandler(async (req, res) => {
  if (!Buffer.isBuffer(req.body) || !req.body.length) throw httpError(400, 'სურათი არ არის მოწოდებული');
  res.status(201).json({ url: await storeImage(req.body, { originalName: req.query.name, folder: req.query.folder, uploadedBy: { staff: req.staff._id, name: staffName(req.staff) } }) });
});

// @route GET /api/image/:id?w=480 — მხოლოდ საჯარო (პირადი: returnController); შიგთავსი უცვლელია (id ↔ ფაილი), ამიტომ ქეში მუდმივია
const getImage = asyncHandler(async (req, res) => {
  const field = Number(req.query.w) > 0 && Number(req.query.w) <= SMALL ? 'small' : 'large';
  const image = isId(req.params.id) ? await ImageModel.findOne({ _id: req.params.id, visibility: { $ne: 'private' } }).select(field).lean() : null;
  if (!image) throw httpError(404, 'სურათი ვერ მოიძებნა');
  res.set('Cache-Control', 'public, max-age=31536000, immutable').type('image/webp').send(image[field].buffer);
});

module.exports = { uploadImage, getImage };
