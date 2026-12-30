const mongoose = require('mongoose');

const ObjectId = mongoose.Schema.Types.ObjectId;

// ...En — ინგლისური თარგმანი (constants/localization.js); ცარიელის ნაცვლად ჩანს ქართული
const en = { type: String, default: '', trim: true };
// key ფილტრის უცვლელი იდენტიფიკატორია და არ ითარგმნება; მისი სახელი Category.filterConfiguration-შია
const pairSchema = new mongoose.Schema({ key: { type: String, trim: true, lowercase: true }, value: { type: String, trim: true }, valueEn: en }, { _id: false });

/*
 * მარაგი: stockQuantity — ფაქტობრივი რაოდენობა, reservedQuantity — აქტიურ შეკვეთებზე დაჯავშნილი; ხელმისაწვდომი = სხვაობა.
 * stockQuantity: null — რაოდენობა არ აღირიცხება, მოქმედებს მხოლოდ inStock. იცვლება მხოლოდ services/inventory.js-ით.
 */
const stockFields = {
  reservedQuantity: { type: Number, default: 0, min: 0 },
  lowStockThreshold: { type: Number, default: null, min: 0 }, // null — მაღაზიის საერთო ზღვარი
  stockUpdatedAt: { type: Date, default: null },
};

// ვარიანტი: options — მაგ. [{ key: 'ფერი', value: 'შავი' }, { key: 'მეხსიერება', value: '256 GB' }]
const variantSchema = new mongoose.Schema({
  sku: { type: String, trim: true, default: '' },
  options: { type: [new mongoose.Schema({ key: { type: String, trim: true, required: true }, value: { type: String, trim: true, required: true }, keyEn: en, valueEn: en }, { _id: false })], default: [] },
  price: { type: Number, required: true, min: 0 },
  oldPrice: { type: Number, default: null },
  stockQuantity: { type: Number, default: 0, min: 0 },
  inStock: { type: Boolean, default: true }, // მხოლოდ მაშინ, როცა stockQuantity null-ია
  ...stockFields,
  images: { type: [String], default: [] },
  isActive: { type: Boolean, default: true },
});

const productSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    nameEn: en,
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    sku: { type: String, trim: true },
    brand: { type: ObjectId, ref: 'Brand', default: null },
    shortDescription: en,
    shortDescriptionEn: en,
    description: { type: String, default: '' },
    descriptionEn: { type: String, default: '' },
    // მთავარი უპირატესობები მოკლე პუნქტებად
    features: { type: [new mongoose.Schema({ text: { type: String, trim: true, required: true }, textEn: en }, { _id: false })], default: [] },
    price: { type: Number, required: true, min: 0 },
    oldPrice: { type: Number, default: null },
    onSale: { type: Boolean, default: false },
    // საჩვენებელი მახასიათებლები (თავისუფალი ტექსტი)
    specifications: {
      type: [{ key: String, value: String, keyEn: en, valueEn: en }],
      default: []
    },
    // ფილტრებისთვის ნორმალიზებული მახასიათებლები — იხ. Category.filterConfiguration
    attributes: { type: [pairSchema], default: [] },
    variants: { type: [variantSchema], default: [] },
    image: { type: String, default: '' },
    images: { type: [String], default: [] },
    // ყველაზე კონკრეტული კატეგორია (ქვეკატეგორია, თუ არსებობს)
    category: { type: ObjectId, ref: 'Category', required: true },
    // ვარიანტებიანი პროდუქტის რაოდენობები აქტიური ვარიანტების ჯამია
    stockQuantity: { type: Number, default: null, min: 0 },
    ...stockFields,
    inStock: { type: Boolean, default: true },
    isActive: { type: Boolean, default: true },
    isFeatured: { type: Boolean, default: false },
    condition: { type: String, enum: ['new', 'refurbished', 'used'], default: 'new' },
    warranty: { type: String, default: '', trim: true },
    warrantyEn: en,
    relatedProducts: { type: [{ type: ObjectId, ref: 'Product' }], default: [] },
    compatibleProducts: { type: [{ type: ObjectId, ref: 'Product' }], default: [] },
    // პოპულარობის სიგნალები: rating/reviewCount ითვლება დამტკიცებული შეფასებებიდან, salesCount — შეკვეთებიდან
    rating: { type: Number, default: 0, min: 0, max: 5 },
    reviewCount: { type: Number, default: 0, min: 0 },
    salesCount: { type: Number, default: 0 },
    // წარმოებული ველები (services/productService.js) — ხელით არ იცვლება
    // n, x — რიცხვითი საზღვრები დიაპაზონის ფილტრისთვის
    facets: { type: [new mongoose.Schema({ k: String, v: String, vEn: String, n: Number, x: Number }, { _id: false })], default: [], select: false },
    searchText: { type: String, default: '', select: false },
    // საძიებო ტექსტი წონების მიხედვით (services/search.js); default არ აქვს — ჯერ გადაუთვლელი ჩანაწერი ასე განირჩევა
    search: { type: new mongoose.Schema({ names: [String], title: String, group: String, detail: String, body: String }, { _id: false }), default: undefined, select: false },
    translationStatus: { type: String, enum: ['full', 'partial', 'missing'] },
  },
  { timestamps: true }
);

productSchema.index({ name: 'text', description: 'text' });
productSchema.index({ isActive: 1, createdAt: -1 });
productSchema.index({ isActive: 1, category: 1, price: 1 });
productSchema.index({ isActive: 1, brand: 1 });
productSchema.index({ isActive: 1, salesCount: -1 });
productSchema.index({ 'facets.k': 1, 'facets.v': 1 });
productSchema.index({ 'variants.sku': 1 });
productSchema.index({ sku: 1 }, { unique: true, partialFilterExpression: { sku: { $type: 'string', $gt: '' } } });

module.exports = mongoose.model('Product', productSchema);
