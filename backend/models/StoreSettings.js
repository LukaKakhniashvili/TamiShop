const mongoose = require('mongoose');
const { DELIVERY_METHODS } = require('../constants/checkout');

const str = { type: String, default: '', trim: true };

const deliveryMethodSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, match: /^[a-z0-9_-]{2,30}$/ },
    label: { type: String, required: true, trim: true },
    cost: { type: Number, default: 0, min: 0 },
    freeFrom: { type: Number, default: null }, // ამ თანხიდან უფასოა
    minDays: { type: Number, default: 1, min: 0 },
    maxDays: { type: Number, default: 1, min: 0 },
    estimate: str,
    coverage: str,
    isActive: { type: Boolean, default: true },
  },
  { _id: false }
);

/*
 * მაღაზიის ინფორმაცია — ერთი დოკუმენტი (key: 'store'). ცარიელი ველი საიტზე არ ჩანს:
 * საკონტაქტო მონაცემები და პოლიტიკა მხოლოდ ადმინისტრატორმა უნდა შეავსოს.
 */
const settingsSchema = new mongoose.Schema(
  {
    key: { type: String, default: 'store', unique: true },
    contact: { phone: str, email: str, address: str, workingHours: str, mapUrl: str },
    social: { facebook: str, instagram: str, tiktok: str, youtube: str, linkedin: str },
    topBarText: str,
    // HTML (სანიტიზებული)
    pages: { about: str, delivery: str, payment: str, returns: str, warranty: str, privacy: str, terms: str },
    faq: { type: [new mongoose.Schema({ question: str, answer: str }, { _id: false })], default: [] },
    deliveryMethods: { type: [deliveryMethodSchema], default: () => Object.values(DELIVERY_METHODS) },
  },
  { timestamps: true }
);

module.exports = mongoose.model('StoreSettings', settingsSchema);
