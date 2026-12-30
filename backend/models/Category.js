const mongoose = require('mongoose');

/*
 * კატეგორიის ფილტრი: key — პროდუქტის attributes[].key, label — სახელი მაღაზიაში.
 * ქვეკატეგორია მშობლის ფილტრებსაც იყენებს (services/categoryTree.js).
 */
const filterSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, trim: true, lowercase: true, match: [/^[^\s.$]+$/, 'ფილტრის გასაღები არასწორია'] },
    label: { type: String, required: true, trim: true },
    labelEn: { type: String, default: '', trim: true },
    unit: { type: String, default: '', trim: true },
  },
  { _id: false }
);

const categorySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    nameEn: { type: String, default: '', trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    // null — მთავარი კატეგორია
    parentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Category', default: null, index: true },
    description: { type: String, default: '' },
    descriptionEn: { type: String, default: '' },
    image: { type: String, default: '' },
    icon: { type: String, default: '' }, // frontend Icon-ის სახელი
    // ნავიგაცია: catalog — „კატალოგის" მენიუ, home — მთავარი გვერდის ბარათები. აქტიურობისგან დამოუკიდებელია (services/categoryTree.js)
    showInCatalog: { type: Boolean, default: true },
    order: { type: Number, default: 0 },
    isFeatured: { type: Boolean, default: false }, // მთავარ გვერდზე
    homeOrder: { type: Number, default: null }, // null — ადგილი ჯერ არ მიენიჭა
    filterConfiguration: { type: [filterSchema], default: [] },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

// სახელი უნიკალურია ერთი მშობლის ფარგლებში: „შარვლები" მამაკაცის სამოსშიც არის და ქალისაშიც
categorySchema.index({ parentId: 1, name: 1 }, { unique: true });

module.exports = mongoose.model('Category', categorySchema);
