const mongoose = require('mongoose');

const ObjectId = mongoose.Schema.Types.ObjectId;

const pairSchema = new mongoose.Schema({ key: { type: String, trim: true, lowercase: true }, value: { type: String, trim: true } }, { _id: false });

// ვარიანტი: options — მაგ. [{ key: 'ფერი', value: 'შავი' }, { key: 'მეხსიერება', value: '256 GB' }]
const variantSchema = new mongoose.Schema({
  sku: { type: String, trim: true, default: '' },
  options: { type: [new mongoose.Schema({ key: { type: String, trim: true, required: true }, value: { type: String, trim: true, required: true } }, { _id: false })], default: [] },
  price: { type: Number, required: true, min: 0 },
  oldPrice: { type: Number, default: null },
  stockQuantity: { type: Number, default: 0, min: 0 },
  images: { type: [String], default: [] },
  isActive: { type: Boolean, default: true },
});

const productSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    sku: { type: String, trim: true },
    brand: { type: ObjectId, ref: 'Brand', default: null },
    description: { type: String, default: '' },
    price: { type: Number, required: true, min: 0 },
    oldPrice: { type: Number, default: null },
    onSale: { type: Boolean, default: false },
    // საჩვენებელი მახასიათებლები (თავისუფალი ტექსტი)
    specifications: {
      type: [{ key: String, value: String }],
      default: []
    },
    // ფილტრებისთვის ნორმალიზებული მახასიათებლები — იხ. Category.filterConfiguration
    attributes: { type: [pairSchema], default: [] },
    variants: { type: [variantSchema], default: [] },
    image: { type: String, default: '' },
    images: { type: [String], default: [] },
    // ყველაზე კონკრეტული კატეგორია (ქვეკატეგორია, თუ არსებობს)
    category: { type: ObjectId, ref: 'Category', required: true },
    // null — რაოდენობა არ აღირიცხება, მოქმედებს მხოლოდ inStock
    stockQuantity: { type: Number, default: null, min: 0 },
    inStock: { type: Boolean, default: true },
    isActive: { type: Boolean, default: true },
    isFeatured: { type: Boolean, default: false },
    condition: { type: String, enum: ['new', 'refurbished', 'used'], default: 'new' },
    warranty: { type: String, default: '', trim: true },
    relatedProducts: { type: [{ type: ObjectId, ref: 'Product' }], default: [] },
    compatibleProducts: { type: [{ type: ObjectId, ref: 'Product' }], default: [] },
    // პოპულარობის სიგნალები: rating/reviewCount ითვლება დამტკიცებული შეფასებებიდან, salesCount — შეკვეთებიდან
    rating: { type: Number, default: 0, min: 0, max: 5 },
    reviewCount: { type: Number, default: 0, min: 0 },
    salesCount: { type: Number, default: 0 },
    // წარმოებული ველები (services/productService.js) — ხელით არ იცვლება
    facets: { type: [new mongoose.Schema({ k: String, v: String }, { _id: false })], default: [], select: false },
    searchText: { type: String, default: '', select: false },
  },
  { timestamps: true }
);

productSchema.index({ name: 'text', description: 'text' });
productSchema.index({ isActive: 1, createdAt: -1 });
productSchema.index({ isActive: 1, category: 1, price: 1 });
productSchema.index({ isActive: 1, brand: 1 });
productSchema.index({ isActive: 1, salesCount: -1 });
productSchema.index({ 'facets.k': 1, 'facets.v': 1 });
productSchema.index({ sku: 1 }, { unique: true, partialFilterExpression: { sku: { $type: 'string', $gt: '' } } });

module.exports = mongoose.model('Product', productSchema);
