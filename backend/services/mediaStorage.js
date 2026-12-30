const Image = require('../models/Image');
const { ImageOriginal } = Image;

/*
 * სად ინახება სურათის ბაიტები. ერთადერთი განხორციელებული საცავია MongoDB. სხვა საცავი იმავე სამ ფუნქციას ახორციელებს და Image.provider-ით
 * ირჩევა; მისამართი /api/image/<id> უცვლელი რჩება (docs/technical — „მედიის გადატანა").
 */
const mongodb = {
  /** meta — Image-ის ველები; original: { data, mimeType } ან null */
  save: async ({ large, small, meta, original }) => {
    const image = await Image.create({ ...meta, large, small, provider: 'mongodb' });
    if (original) await ImageOriginal.create({ _id: image._id, ...original }).catch((err) => console.error('[media] original not stored:', err.message));
    return image;
  },
  /** size: 'large' | 'small' | 'original' → { data: Buffer, mimeType } | null */
  read: async (id, size) => {
    if (size === 'original') {
      const original = await ImageOriginal.findById(id).lean();
      return original && { data: original.data.buffer, mimeType: original.mimeType };
    }
    const image = await Image.findById(id).select(size).lean();
    return image && { data: image[size].buffer, mimeType: 'image/webp' };
  },
  remove: async (id) => {
    await ImageOriginal.deleteOne({ _id: id });
    await Image.deleteOne({ _id: id });
  },
};
const STORAGES = { mongodb };
const storageOf = (image) => STORAGES[image?.provider || 'mongodb'];

module.exports = { storageOf, defaultStorage: mongodb };
