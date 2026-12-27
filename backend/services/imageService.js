const crypto = require('crypto');
const sharp = require('sharp');
const ImageModel = require('../models/Image');
const { httpError } = require('../utils/helpers');

const LARGE = 1600;
const SMALL = 480;

/** Buffer → ოპტიმიზებული WebP ორ ზომაში. აბრუნებს შიდა მისამართს: /api/image/<id> */
const storeImage = async (buffer) => {
  const hash = crypto.createHash('sha256').update(buffer).digest('hex');
  const existing = await ImageModel.findOne({ hash }).select('_id').lean();
  if (existing) return `/api/image/${existing._id}`;

  let meta;
  try {
    meta = await sharp(buffer, { limitInputPixels: 50_000_000 }).metadata();
  } catch {
    throw httpError(400, 'ფაილი არ არის სურათი');
  }
  if (!['jpeg', 'png', 'webp', 'gif', 'heif', 'avif'].includes(meta.format)) throw httpError(400, 'მხარდაჭერილია JPG, PNG, WebP, GIF, AVIF');
  const resize = (size, quality) =>
    sharp(buffer, { limitInputPixels: 50_000_000 }).rotate().resize(size, size, { fit: 'inside', withoutEnlargement: true }).webp({ quality }).toBuffer();
  const [large, small] = await Promise.all([resize(LARGE, 84), resize(SMALL, 78)]);
  const doc = await ImageModel.create({ hash, large, small, width: meta.width, height: meta.height });
  return `/api/image/${doc._id}`;
};

/** data:image/...;base64 → შენახული სურათი */
const storeDataUrl = (dataUrl) => storeImage(Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64'));

module.exports = { storeImage, storeDataUrl, SMALL };
