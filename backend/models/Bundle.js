const mongoose = require('mongoose');

// „ხშირად ყიდულობენ ერთად": ფასდაკლება მოქმედებს, როცა კალათაში ყველა პროდუქტია (services/pricing.js)
const bundleSchema = new mongoose.Schema(
  {
    title: { type: String, required: [true, 'სათაური სავალდებულოა'], trim: true },
    titleEn: { type: String, default: '', trim: true },
    products: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Product' }],
      validate: { validator: (v) => v.length >= 2 && new Set(v.map(String)).size === v.length, message: 'აირჩიეთ მინიმუმ 2 განსხვავებული პროდუქტი' },
    },
    discountPercent: { type: Number, default: 0, min: 0, max: 90 },
    isActive: { type: Boolean, default: true },
    startsAt: { type: Date, default: null },
    endsAt: { type: Date, default: null },
  },
  { timestamps: true }
);
bundleSchema.index({ products: 1 });

module.exports = mongoose.model('Bundle', bundleSchema);
