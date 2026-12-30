const crypto = require('crypto');
const sharp = require('sharp');
const Image = require('../models/Image');
const { defaultStorage } = require('./mediaStorage');
const { httpError, text } = require('../utils/helpers');

const LARGE = 1600;
const SMALL = 480;
const MAX_PIXELS = 50_000_000;
const MAX_SIDE = 12_000;
const MIN_SIDE = 16;
const MAX_ORIGINAL = 10 * 1024 * 1024; // MongoDB დოკუმენტის ლიმიტი 16 MB-ია
const FORMATS = { jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', heif: 'image/avif', avif: 'image/avif' };

/** ფორმატი ფაილის შიგთავსიდან დგინდება, არა სახელიდან ან ჰედერიდან. SVG და სხვა ვექტორული ფორმატები უარყოფილია */
const processImage = async (buffer) => {
  if (!Buffer.isBuffer(buffer) || !buffer.length) throw httpError(400, 'სურათი არ არის მოწოდებული');
  let meta;
  try {
    meta = await sharp(buffer, { limitInputPixels: MAX_PIXELS }).metadata();
  } catch {
    throw httpError(400, 'ფაილი არ არის სურათი', { code: 'IMAGE_INVALID' });
  }
  if (!Object.hasOwn(FORMATS, meta.format)) throw httpError(400, 'მხარდაჭერილია JPG, PNG, WebP, GIF, AVIF', { code: 'IMAGE_FORMAT' });
  if (Math.max(meta.width, meta.height) > MAX_SIDE) throw httpError(400, `სურათის მაქსიმალური ზომაა ${MAX_SIDE}×${MAX_SIDE} პიქსელი`, { code: 'IMAGE_DIMENSIONS' });
  if (Math.min(meta.width, meta.height) < MIN_SIDE) throw httpError(400, `სურათის მინიმალური ზომაა ${MIN_SIDE}×${MIN_SIDE} პიქსელი`, { code: 'IMAGE_DIMENSIONS' });
  // sharp შედეგში EXIF-ს (ლოკაცია, მოწყობილობა) არ გადაიტანს
  const resize = (size, quality) => sharp(buffer, { limitInputPixels: MAX_PIXELS }).rotate().resize(size, size, { fit: 'inside', withoutEnlargement: true }).webp({ quality }).toBuffer();
  try {
    const [large, small] = await Promise.all([resize(LARGE, 84), resize(SMALL, 78)]);
    return { large, small, meta: { width: meta.width, height: meta.height, mimeType: FORMATS[meta.format], size: buffer.length } };
  } catch {
    throw httpError(400, 'სურათი დაზიანებულია', { code: 'IMAGE_INVALID' });
  }
};
/** მხოლოდ საჩვენებელი სახელი: ბილიკი და მართვის სიმბოლოები იშლება */
const safeName = (name) => text(String(name || '').split(/[\\/]/).pop().replace(/[\u0000-\u001f<>:"|?*]/g, ''), 200);

/** საჯარო სურათი. fields: { originalName, folder, uploadedBy }. აბრუნებს { image, created } */
const storePublicImage = async (buffer, { originalName, folder, uploadedBy } = {}) => {
  const hash = crypto.createHash('sha256').update(buffer).digest('hex');
  const find = () => Image.findOne({ hash, visibility: { $ne: 'private' } }).select('-large -small');
  const existing = await find();
  if (existing) {
    if (existing.status === 'archived') await Image.updateOne({ _id: existing._id }, { $set: { status: 'active' } }); // ხელახლა ატვირთული ისევ საჭიროა
    return { image: existing, created: false };
  }
  const { large, small, meta } = await processImage(buffer);
  try {
    const image = await defaultStorage.save({ large, small, original: buffer.length <= MAX_ORIGINAL ? { data: buffer, mimeType: meta.mimeType } : null, meta: { ...meta, hash, originalName: safeName(originalName), folder: text(folder, 60), uploadedBy } });
    return { image, created: true };
  } catch (err) {
    if (err.code === 11000) return { image: await find(), created: false }; // ერთი ფაილი ერთდროულად ორჯერ
    throw err;
  }
};
const urlOf = (image) => `/api/image/${image._id}`;
const storeImage = async (buffer, options) => urlOf((await storePublicImage(buffer, options)).image);
/** data:image/...;base64 → შენახული სურათი */
const storeDataUrl = (dataUrl) => storeImage(Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64'));

// ---- პირადი სურათები (დაბრუნების მოთხოვნა)
const UNCLAIMED_MS = 24 * 60 * 60 * 1000;
const MAX_UNCLAIMED = 10;
/** ორიგინალი არ ინახება: მასში შეიძლება ადგილმდებარეობა ეწეროს */
const storePrivateImage = async (buffer, owner) => {
  if ((await Image.countDocuments({ owner, returnRequest: null })) >= MAX_UNCLAIMED) throw httpError(429, 'ძალიან ბევრი სურათია ატვირთული. სცადეთ მოგვიანებით.');
  const { large, small, meta } = await processImage(buffer);
  return defaultStorage.save({ large, small, original: null, meta: { ...meta, hash: `private:${crypto.randomUUID()}`, visibility: 'private', owner, expiresAt: new Date(Date.now() + UNCLAIMED_MS) } });
};
/** მოთხოვნაზე მიმაგრება: მხოლოდ საკუთარი და ჯერ გამოუყენებელი */
const claimPrivateImages = async (ids, owner, returnRequest, session) => {
  const result = await Image.updateMany({ _id: { $in: ids }, owner, visibility: 'private', returnRequest: null }, { $set: { returnRequest }, $unset: { expiresAt: 1 } }, { session });
  if (result.modifiedCount !== ids.length) throw httpError(400, 'სურათი ვერ მოიძებნა - ატვირთეთ თავიდან', { fields: { images: 'სურათი ვერ მოიძებნა - ატვირთეთ თავიდან' } });
};

module.exports = { storePublicImage, storeImage, storeDataUrl, storePrivateImage, claimPrivateImages, urlOf, SMALL };
