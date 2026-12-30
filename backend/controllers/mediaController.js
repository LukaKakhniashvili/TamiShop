/* მედიის ბიბლიოთეკა: მხოლოდ საჯარო სურათები. დაბრუნების მოთხოვნის ფოტოები აქ არ ჩანს */
const asyncHandler = require('express-async-handler');
const Image = require('../models/Image');
const { staffName } = require('../middleware/auth');
const { storePublicImage, urlOf } = require('../services/imageService');
const { storageOf } = require('../services/mediaStorage');
const { mediaUsage } = require('../services/mediaUsage');
const { auditDiff } = require('../utils/auditDiff');
const { escapeRegex, httpError, isId, text } = require('../utils/helpers');

const PUBLIC = { visibility: { $ne: 'private' } };
const view = (image) => {
  const { hash, large, small, owner, returnRequest, expiresAt, visibility, __v, ...rest } = image.toObject ? image.toObject() : image;
  return { ...rest, status: rest.status || 'active', provider: rest.provider || 'mongodb', url: urlOf(image) };
};
const load = async (id) => {
  const image = isId(id) ? await Image.findOne({ _id: id, ...PUBLIC }).select('-large -small') : null;
  if (!image) throw httpError(404, 'სურათი ვერ მოიძებნა');
  return image;
};
const SORTS = { newest: '-createdAt', oldest: 'createdAt', name: 'originalName', largest: '-size' };
// @route GET /api/media-list?search=&type=&folder=&status=active|archived&from=&to=&sort=&page=&limit=
const listMedia = asyncHandler(async (req, res) => {
  const { search, type, folder, status, from, to, sort } = req.query;
  const limit = Math.min(60, Math.max(1, Number(req.query.limit) || 24));
  const page = Math.max(1, Number(req.query.page) || 1);
  const re = search && { $regex: escapeRegex(text(search, 100)), $options: 'i' };
  const filter = {
    ...PUBLIC, status: status === 'archived' ? 'archived' : { $ne: 'archived' },
    ...(re ? { $or: ['originalName', 'alt', 'altEn'].map((f) => ({ [f]: re })) } : {}), ...(type ? { mimeType: String(type) } : {}), ...(folder ? { folder: String(folder) } : {}),
    ...(from || to ? { createdAt: { ...(from ? { $gte: new Date(`${text(from, 10)}T00:00:00.000+04:00`) } : {}), ...(to ? { $lte: new Date(`${text(to, 10)}T23:59:59.999+04:00`) } : {}) } } : {}),
  };
  const [items, total, folders] = await Promise.all([
    Image.find(filter).select('-large -small').sort(`${SORTS[sort] || SORTS.newest} _id`).skip((page - 1) * limit).limit(limit).lean(),
    Image.countDocuments(filter),
    Image.distinct('folder', PUBLIC),
  ]);
  res.json({ items: items.map(view), total, page, pages: Math.max(1, Math.ceil(total / limit)), folders: folders.filter(Boolean).sort() });
});
const getMedia = asyncHandler(async (req, res) => {
  const image = await load(req.params.id);
  res.json({ ...view(image), usage: await mediaUsage(image._id) });
});
// @route POST /api/media-upload?name=&folder= — სხეული: ერთი ფაილის ბაიტები; რამდენიმე ფაილი — რამდენიმე მოთხოვნა
const uploadMedia = asyncHandler(async (req, res) => {
  const { image, created } = await storePublicImage(req.body, { originalName: req.query.name, folder: req.query.folder, uploadedBy: { staff: req.staff._id, name: staffName(req.staff) } });
  res.locals.audit = { target: String(image._id), details: `${created ? 'ატვირთვა' : 'უკვე არსებობდა'}: ${image.originalName || image._id}` };
  res.status(created ? 201 : 200).json({ ...view(await load(String(image._id))), created });
});
// @route PUT /api/media-update/:id  body: { alt, altEn, folder, originalName }
const updateMedia = asyncHandler(async (req, res) => {
  const image = await load(req.params.id);
  const before = image.toObject();
  for (const [field, max] of [['alt', 300], ['altEn', 300], ['folder', 60], ['originalName', 200]]) if (req.body[field] !== undefined) image[field] = text(req.body[field], max);
  await image.save({ validateModifiedOnly: true });
  res.locals.audit = { details: image.originalName, ...auditDiff(before, image.toObject(), ['alt', 'altEn', 'folder', 'originalName']) };
  res.json(view(image));
});
// @route PUT /api/media-status-update/:id  body: { archived } — არქივში მყოფი არჩევისას არ ჩანს, არსებული ბმულები მუშაობს
const updateMediaStatus = asyncHandler(async (req, res) => {
  const image = await load(req.params.id);
  await Image.updateOne({ _id: image._id }, { $set: { status: req.body.archived === true ? 'archived' : 'active' } });
  res.locals.audit = { details: `${image.originalName}: ${req.body.archived === true ? 'არქივში' : 'აღდგა'}` };
  res.json(view(await load(req.params.id)));
});
const deleteMedia = asyncHandler(async (req, res) => {
  const image = await load(req.params.id);
  const usage = await mediaUsage(image._id);
  if (usage.length) throw httpError(409, 'სურათი გამოიყენება - წაშლის ნაცვლად გადაიტანეთ არქივში', { code: 'MEDIA_IN_USE', usage });
  await storageOf(image).remove(image._id);
  res.locals.audit = { details: image.originalName || String(image._id) };
  res.json({ message: 'წაიშალა' });
});

module.exports = { listMedia, getMedia, uploadMedia, updateMedia, updateMediaStatus, deleteMedia };
