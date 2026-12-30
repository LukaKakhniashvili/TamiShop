const mongoose = require('mongoose');
const { invalidates } = require('../utils/configCache');

/** ტიპი → რა პარამეტრები სჭირდება. მხოლოდ ის ტიპებია, რომლებსაც მაღაზია რეალურად აჩვენებს (frontend/src/components/home/sections.jsx) */
const SECTION_TYPES = {
  hero: { ka: 'ბანერების სლაიდერი', en: 'Hero banners', single: true },
  categories: { ka: 'პოპულარული კატეგორიები', en: 'Popular categories', single: true },
  benefits: { ka: 'მაღაზიის უპირატესობები', en: 'Store benefits', single: true },
  products: { ka: 'პროდუქტები', en: 'Products', source: true, limit: true },
  recommended: { ka: 'რეკომენდებული პროდუქტები', en: 'Recommended products', limit: true, single: true },
  recent: { ka: 'ბოლოს ნანახი', en: 'Recently viewed', single: true },
  campaigns: { ka: 'აქტიური კამპანიები', en: 'Active campaigns', campaignType: true },
  brands: { ka: 'პოპულარული ბრენდები', en: 'Featured brands', limit: true, single: true },
  image: { ka: 'სურათის ბლოკი', en: 'Promotional image block', image: true },
  info: { ka: 'საინფორმაციო ბლოკი', en: 'Informational block', content: true },
};
const PRODUCT_SOURCES = {
  featured: { ka: 'რჩეული', en: 'Featured' },
  deals: { ka: 'განსაკუთრებული შეთავაზებები', en: 'Special offers' },
  discounted: { ka: 'ფასდაკლებული', en: 'Active discounts' },
  new: { ka: 'ახალი', en: 'New products' },
  best_sellers: { ka: 'ბესტსელერები', en: 'Best sellers' },
  category: { ka: 'კატეგორია', en: 'Category' },
  brand: { ka: 'ბრენდი', en: 'Brand' },
  manual: { ka: 'ხელით არჩეული', en: 'Manual selection' },
};
const text = (maxlength) => ({ type: String, default: '', trim: true, maxlength });

const sectionSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, match: /^[a-z0-9-]{2,40}$/ }, // უცვლელი იდენტიფიკატორი
    type: { type: String, enum: Object.keys(SECTION_TYPES), required: true },
    title: text(120), titleEn: text(120), text: text(300), textEn: text(300),
    content: { type: String, default: '', maxlength: 20000 }, contentEn: { type: String, default: '', maxlength: 20000 },
    image: text(500), imageMobile: text(500), imageAlt: text(300), imageAltEn: text(300),
    link: text(500), // „ყველას ნახვა" ან სურათის ბმული
    limit: { type: Number, default: 10, min: 1, max: 20 },
    source: { kind: { type: String, enum: Object.keys(PRODUCT_SOURCES) }, products: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Product' }], default: undefined }, category: { type: mongoose.Schema.Types.ObjectId, ref: 'Category' }, brand: { type: mongoose.Schema.Types.ObjectId, ref: 'Brand' } },
    campaignType: { type: String, enum: ['', 'flash', 'seasonal'], default: '' },
    isActive: { type: Boolean, default: true },
    startsAt: { type: Date, default: null },
    endsAt: { type: Date, default: null },
  },
  { _id: false }
);

/** ერთი დოკუმენტი: draft-ს თანამშრომელი ცვლის, საიტზე მხოლოდ published ჩანს */
const homepageSchema = new mongoose.Schema(
  {
    key: { type: String, default: 'home', unique: true },
    draft: { type: [sectionSchema], default: [] },
    published: { type: [sectionSchema], default: [] },
    version: { type: Number, default: 0 },
    revision: { type: Number, default: 0 }, // პარალელური რედაქტირებისგან დაცვა
    publishedAt: Date,
    publishedBy: String,
    updatedBy: String,
    history: { type: [new mongoose.Schema({ version: Number, sections: [sectionSchema], at: Date, name: String }, { _id: false })], default: [] }, // ბოლო 10
  },
  { timestamps: true, collection: 'homepage' }
);
invalidates(homepageSchema, 'homepage');

module.exports = mongoose.model('Homepage', homepageSchema);
Object.assign(module.exports, { SECTION_TYPES, PRODUCT_SOURCES });
