const mongoose = require('mongoose');
const { invalidates } = require('../utils/configCache');

const TYPES = ['country', 'region', 'city', 'area'];
/** ვინ შეიძლება იყოს მშობელი */
const PARENT_TYPES = { country: [], region: ['country'], city: ['region', 'country'], area: ['city'] };

// მიწოდების ლოკაციები: ქვეყანა → რეგიონი → ქალაქი → უბანი/მუნიციპალიტეტი. code უცვლელია — მასზე მიგრაცია და ტესტები ეყრდნობა
const locationSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, match: [/^[a-z0-9-]{2,60}$/, 'კოდი: 2-60 სიმბოლო (a-z, 0-9, -)'] },
    type: { type: String, enum: TYPES, required: [true, 'აირჩიეთ ტიპი'] },
    name: { type: String, required: [true, 'სახელი სავალდებულოა'], trim: true, maxlength: 100 },
    nameEn: { type: String, default: '', trim: true, maxlength: 100 },
    parent: { type: mongoose.Schema.Types.ObjectId, ref: 'Location', default: null },
    order: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
    deliveryAvailable: { type: Boolean, default: true },
  },
  { timestamps: true, collection: 'delivery_locations' }
);
locationSchema.index({ parent: 1, name: 1 }, { unique: true });
invalidates(locationSchema, 'delivery');

module.exports = mongoose.model('Location', locationSchema);
module.exports.TYPES = TYPES;
module.exports.PARENT_TYPES = PARENT_TYPES;
