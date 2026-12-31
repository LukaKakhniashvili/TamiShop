const mongoose = require('mongoose');

const refs = (ref) => ({ type: [{ type: mongoose.Schema.Types.ObjectId, ref }], default: [] });

/**
 * ფასდაკლების წესი. code — კლიენტი თვითონ წერს კოდს; offer — პერსონალური შეთავაზება, რომელიც ანგარიშში ჩანს.
 * ცარიელი შეზღუდვა ნიშნავს „ყველასთვის", ამიტომ ადრე შექმნილი კოდები უცვლელად მოქმედებს. ითვლის მხოლოდ services/pricing.js
 */
const promoCodeSchema = new mongoose.Schema(
  {
    code: { type: String, required: [true, 'კოდი სავალდებულოა'], unique: true, uppercase: true, trim: true, match: [/^[A-Z0-9_-]{3,30}$/, 'კოდი: 3-30 სიმბოლო (A-Z, 0-9, -, _)'] },
    description: { type: String, default: '' },
    type: { type: String, enum: ['percent', 'fixed', 'free_delivery'], required: true, default: 'percent' },
    value: {
      type: Number,
      // უფასო მიწოდების კოდს თანხა არ აქვს
      required: [function required() { return this.type !== 'free_delivery'; }, 'მიუთითეთ ფასდაკლების ოდენობა'],
      validate: [
        { validator(v) { return this.type === 'free_delivery' || v >= 0.01; }, message: 'ფასდაკლება უნდა იყოს დადებითი' },
        { validator(v) { return this.type !== 'percent' || v <= 100; }, message: 'პროცენტი არ უნდა აღემატებოდეს 100-ს' },
      ],
    },
    minOrderTotal: { type: Number, default: 0, min: 0 },
    maxDiscount: { type: Number, default: null },
    usageLimit: { type: Number, default: null }, // null — ულიმიტო
    usageLimitPerCustomer: { type: Number, default: null },
    usedCount: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
    startsAt: { type: Date, default: null },
    endsAt: { type: Date, default: null },
    kind: { type: String, enum: ['code', 'offer'], default: 'code' },
    title: { type: String, default: '', trim: true, maxlength: 120 },
    titleEn: { type: String, default: '', trim: true, maxlength: 120 },
    descriptionEn: { type: String, default: '' },
    automatic: { type: Boolean, default: false }, // კოდის გარეშე ემატება, თუ პირობები სრულდება
    // ფასდაკლება მხოლოდ ამ ნივთებზე (კატეგორია ქვეკატეგორიებით); რამდენიმე სია — ნებისმიერი დამთხვევა
    products: refs('Product'),
    categories: refs('Category'),
    brands: refs('Brand'),
    minQuantity: { type: Number, default: 0, min: 0 },
    firstOrderOnly: { type: Boolean, default: false },
    customers: refs('User'),
    segments: refs('CustomerSegment'),
    // რამდენიმე წესის ერთად მოქმედება მხოლოდ მაშინ, როცა ყველას აქვს stackable; რიგი — priority კლებადობით
    stackable: { type: Boolean, default: false },
    priority: { type: Number, default: 0, min: 0, max: 1000 },
    combineWithBundles: { type: Boolean, default: true },
  },
  { timestamps: true }
);

promoCodeSchema.index({ automatic: 1, isActive: 1 });
promoCodeSchema.index({ kind: 1, customers: 1 });

module.exports = mongoose.model('PromoCode', promoCodeSchema);
