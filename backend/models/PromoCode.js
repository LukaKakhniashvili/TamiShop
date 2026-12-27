const mongoose = require('mongoose');

const promoCodeSchema = new mongoose.Schema(
  {
    code: { type: String, required: [true, 'კოდი სავალდებულოა'], unique: true, uppercase: true, trim: true, match: [/^[A-Z0-9_-]{3,30}$/, 'კოდი: 3–30 სიმბოლო (A–Z, 0–9, -, _)'] },
    description: { type: String, default: '' },
    type: { type: String, enum: ['percent', 'fixed'], required: true, default: 'percent' },
    value: {
      type: Number,
      required: [true, 'მიუთითეთ ფასდაკლების ოდენობა'],
      min: [0.01, 'ფასდაკლება უნდა იყოს დადებითი'],
      validate: { validator(v) { return this.type !== 'percent' || v <= 100; }, message: 'პროცენტი არ უნდა აღემატებოდეს 100-ს' },
    },
    minOrderTotal: { type: Number, default: 0, min: 0 },
    maxDiscount: { type: Number, default: null },
    usageLimit: { type: Number, default: null }, // null — ულიმიტო
    usageLimitPerCustomer: { type: Number, default: null },
    usedCount: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
    startsAt: { type: Date, default: null },
    endsAt: { type: Date, default: null },
  },
  { timestamps: true }
);

module.exports = mongoose.model('PromoCode', promoCodeSchema);
