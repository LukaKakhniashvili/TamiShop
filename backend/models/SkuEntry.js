const mongoose = require('mongoose');

/**
 * SKU-ების საერთო რეესტრი: _id თვითონ SKU-ა, ამიტომ ერთი და იგივე კოდი ორ პროდუქტს ან ვარიანტს ბაზის დონეზე ვერ ექნება —
 * ვარიანტების მასივზე უნიკალური ინდექსი ერთი დოკუმენტის შიგნით გამეორებას ვერ დაიჭერდა.
 * მოხსნილი ან წაშლილი პროდუქტის კოდი რჩება (retired) და სხვა პროდუქტს აღარ მიენიჭება.
 */
const skuEntrySchema = new mongoose.Schema(
  {
    _id: { type: String },
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true, index: true },
    variant: { type: mongoose.Schema.Types.ObjectId, default: null }, // null — თვითონ პროდუქტის კოდი
    status: { type: String, enum: ['active', 'retired'], default: 'active' },
  },
  { timestamps: true, collection: 'sku_registry' }
);

module.exports = mongoose.model('SkuEntry', skuEntrySchema);
