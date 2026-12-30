const mongoose = require('mongoose');
const { DELIVERY_METHODS } = require('../constants/checkout');
const { DEFAULT_LOW_STOCK } = require('../constants/inventory');

const str = { type: String, default: '', trim: true };

const deliveryMethodSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, match: /^[a-z0-9_-]{2,30}$/ },
    label: { type: String, required: true, trim: true },
    labelEn: str,
    cost: { type: Number, default: 0, min: 0 },
    freeFrom: { type: Number, default: null }, // ამ თანხიდან უფასოა
    minDays: { type: Number, default: 1, min: 0 },
    maxDays: { type: Number, default: 1, min: 0 },
    estimate: str,
    estimateEn: str,
    coverage: str,
    coverageEn: str,
    isActive: { type: Boolean, default: true },
  },
  { _id: false }
);

const PAGES = ['about', 'delivery', 'payment', 'returns', 'warranty', 'privacy', 'terms'];

/*
 * მაღაზიის ინფორმაცია — ერთი დოკუმენტი (key: 'store'). ცარიელი ველი საიტზე არ ჩანს:
 * საკონტაქტო მონაცემები და პოლიტიკა მხოლოდ ადმინისტრატორმა უნდა შეავსოს.
 */
const settingsSchema = new mongoose.Schema(
  {
    key: { type: String, default: 'store', unique: true },
    contact: { phone: str, email: str, address: str, addressEn: str, workingHours: str, workingHoursEn: str, mapUrl: str },
    social: { facebook: str, instagram: str, tiktok: str, youtube: str, linkedin: str },
    topBarText: str,
    topBarTextEn: str,
    // HTML (სანიტიზებული)
    pages: Object.fromEntries(PAGES.flatMap((p) => [[p, str], [`${p}En`, str]])),
    faq: { type: [new mongoose.Schema({ question: str, questionEn: str, answer: str, answerEn: str }, { _id: false })], default: [] },
    deliveryMethods: { type: [deliveryMethodSchema], default: () => Object.values(DELIVERY_METHODS) },
    // დაბალი მარაგის საერთო ზღვარი; პროდუქტსა და ვარიანტს შეიძლება საკუთარი ჰქონდეს
    lowStockThreshold: { type: Number, default: DEFAULT_LOW_STOCK, min: 0 },
  },
  { timestamps: true }
);

module.exports = mongoose.model('StoreSettings', settingsSchema);
module.exports.PAGES = PAGES;
