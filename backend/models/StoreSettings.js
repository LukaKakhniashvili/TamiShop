const mongoose = require('mongoose');
const { DELIVERY_METHODS } = require('../constants/checkout');
const { DEFAULT_LOW_STOCK, MAX_QUANTITY } = require('../constants/inventory');
const { ORDER_STATUSES } = require('../constants/orderStatus');
const { invalidates } = require('../utils/configCache');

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

// რა შეიძლება გამოირთოს. გამორთვა მონაცემს არ შლის; შეზღუდვას სერვერი ამოწმებს (services/features.js).
// returns ნაგულისხმევად გამორთულია: პოლიტიკა მაღაზიამ უნდა დაამტკიცოს
const FEATURES = { wishlist: true, reviews: true, promotions: true, comparison: true, pickup: true, returns: false, notifications: true };
const bool = (value) => ({ type: Boolean, default: value });
const whole = (value, min, max) => ({ type: Number, default: value, min: [min, `დასაშვებია ${min}-${max}`], max: [max, `დასაშვებია ${min}-${max}`], validate: { validator: Number.isInteger, message: 'მიუთითეთ მთელი რიცხვი' } });
const amount = { type: Number, default: 0, min: [0, 'თანხა უარყოფითი ვერ იქნება'] };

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

    // მაღაზიის ვინაობა. ცარიელი ველი — საიტის ჩაშენებული ლოგო და სახელი
    general: { name: str, nameEn: str, description: str, descriptionEn: str, logo: str, favicon: str, supportPhone: str, supportEmail: str, defaultLanguage: { type: String, enum: ['ka', 'en'], default: 'ka' } },
    commerce: {
      minOrderAmount: amount,
      maxItemQuantity: { type: Number, default: MAX_QUANTITY, min: 1, max: MAX_QUANTITY },
      checkoutNotes: bool(true),
      guestCart: bool(true),
      cashOnDelivery: bool(true),
      defaultDeliveryMethod: str,
      confirmationNote: str,
      confirmationNoteEn: str,
      // null — RESERVATION_MINUTES სერვერის გარემოდან (ნაგულისხმევად 60)
      reservationMinutes: { type: Number, default: null, min: [15, 'რეზერვის ვადა: 15-1440 წუთი'], max: [1440, 'რეზერვის ვადა: 15-1440 წუთი'] },
      transferExpiryHours: { type: Number, default: 72, min: [1, 'გადარიცხვის ვადა: 1-720 საათი'], max: [720, 'გადარიცხვის ვადა: 1-720 საათი'] },
      // რომელი შეკვეთა შეუძლია კლიენტს თვითონ გააუქმოს: unpaid — მხოლოდ გადაუხდელი ონლაინ შეკვეთა; pending — ნებისმიერი, სანამ დამუშავება დაიწყება
      customerCancellation: { type: String, enum: ['unpaid', 'pending'], default: 'unpaid' },
    },
    // სატესტო ნიმუში, არა დამტკიცებული პოლიტიკა. გამონაკლისები აქ ინახება და არა პროდუქტში: პროდუქტის ჩანაწერი უცვლელი რჩება
    returns: {
      periodDays: { type: Number, default: 14, min: [1, 'დაბრუნების ვადა: 1-365 დღე'], max: [365, 'დაბრუნების ვადა: 1-365 დღე'] },
      statuses: { type: [{ type: String, enum: ORDER_STATUSES.filter((s) => s === 'completed' || s === 'shipped') }], default: ['completed'] },
      exchanges: bool(true),
      excludedProducts: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Product' }], default: [] },
      excludedCategories: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Category' }], default: [] },
      instructions: str,
      instructionsEn: str,
    },
    features: Object.fromEntries(Object.entries(FEATURES).map(([key, value]) => [key, bool(value)])),
    // შეტყობინებების გაგზავნა და შენახვა
    communications: {
      maxAttempts: whole(5, 1, 10),
      backoffMinutes: whole(1, 1, 60),
      perMinute: whole(60, 1, 600),
      notificationRetentionDays: whole(365, 30, 1825),
    },
    crm: { inactivityDays: whole(180, 30, 1095) },
    // გარე არხებზე გაგზავნა ორმაგად იკეტება: ეს ჩამრთველი და სერვერის MARKETING_DELIVERY=enabled
    marketing: {
      externalDelivery: bool(false),
      emailEnabled: bool(true),
      smsEnabled: bool(false),
      inAppEnabled: bool(false),
      abandonedCart: bool(false),
      backInStock: bool(false),
      priceDrop: bool(false),
      abandonedAfterMinutes: whole(240, 30, 10080),
      reminderIntervalHours: whole(24, 1, 336),
      maxReminders: whole(2, 1, 5),
      priceDropPercent: whole(5, 1, 90),
      maxPerWeek: whole(3, 1, 20),
      attributionDays: whole(7, 1, 60),
      batchSize: whole(100, 10, 500),
      consentVersion: { type: String, default: '1', trim: true, maxlength: 20 },
    },
    maintenance: { enabled: bool(false), message: str, messageEn: str, startsAt: { type: Date, default: null }, endsAt: { type: Date, default: null } },
    // პარალელური რედაქტირებისგან დაცვა: ყოველი შენახვა ზრდის
    revision: { type: Number, default: 0 },
  },
  { timestamps: true }
);

// ამ ქეშების შიგთავსი პარამეტრებზეც არის დამოკიდებული
invalidates(settingsSchema, 'settings', 'delivery', 'payment-methods', 'pages', 'faq');

module.exports = mongoose.model('StoreSettings', settingsSchema);
module.exports.FEATURES = FEATURES;
module.exports.PAGES = PAGES;
