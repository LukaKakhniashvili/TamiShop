const mongoose = require('mongoose');
const { PAYMENT_METHODS } = require('../constants/checkout');
const { invalidates } = require('../utils/configCache');

const TIME_UNITS = ['hours', 'days', 'business_days'];
const text = { type: String, default: '', trim: true, maxlength: 500 };
const money = { type: Number, min: [0, 'თანხა უარყოფითი ვერ იქნება'], default: null };
const time = { type: Number, min: 0, max: 1000, default: null };

// კონკრეტული ლოკაციის ტარიფი. null — მეთოდის საერთო მნიშვნელობა
const rateSchema = new mongoose.Schema(
  {
    location: { type: mongoose.Schema.Types.ObjectId, ref: 'Location', required: [true, 'აირჩიეთ ტარიფის ლოკაცია'] },
    fee: { type: Number, required: [true, 'მიუთითეთ ტარიფი'], min: [0, 'ტარიფი უარყოფითი ვერ იქნება'] },
    freeFrom: money,
    noFree: { type: Boolean, default: false }, // უფასო მიწოდების ზღვარი ამ ლოკაციაზე არ მოქმედებს
    minTime: time,
    maxTime: time,
    isActive: { type: Boolean, default: true },
  },
  { _id: false }
);

const deliveryMethodSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, match: [/^[a-z0-9_-]{2,30}$/, 'კოდი: 2-30 სიმბოლო (a-z, 0-9, -, _)'] },
    type: { type: String, enum: ['delivery', 'pickup'], default: 'delivery' },
    name: { ...text, required: [true, 'სახელი სავალდებულოა'], maxlength: 100 },
    nameEn: { ...text, maxlength: 100 },
    description: text,
    descriptionEn: text,
    instructions: text,
    instructionsEn: text,
    fee: { type: Number, default: 0, min: [0, 'ტარიფი უარყოფითი ვერ იქნება'] },
    freeFrom: money, // ამ თანხიდან (ფასდაკლებების შემდეგ) უფასოა
    minTime: { ...time, default: 1 },
    maxTime: { ...time, default: 1 },
    timeUnit: { type: String, enum: TIME_UNITS, default: 'business_days' },
    minOrder: money,
    maxOrder: money,
    paymentMethods: { type: [{ type: String, enum: Object.keys(PAYMENT_METHODS) }], default: [] }, // ცარიელი — ყველა
    locations: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Location' }], default: [] }, // ცარიელი — ყველგან
    rates: { type: [rateSchema], default: [] },
    order: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true, collection: 'delivery_methods' }
);
invalidates(deliveryMethodSchema, 'delivery');

module.exports = mongoose.model('DeliveryMethod', deliveryMethodSchema);
module.exports.TIME_UNITS = TIME_UNITS;
