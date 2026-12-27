const mongoose = require('mongoose');

/*
 * კატეგორიის ფილტრი: key — პროდუქტის attributes[].key, label — სახელი მაღაზიაში.
 * ქვეკატეგორია მშობლის ფილტრებსაც იყენებს (services/categoryTree.js).
 */
const filterSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, trim: true, lowercase: true, match: [/^[^\s.$]+$/, 'ფილტრის გასაღები არასწორია'] },
    label: { type: String, required: true, trim: true },
    unit: { type: String, default: '', trim: true },
  },
  { _id: false }
);

const categorySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, unique: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    // null — მთავარი კატეგორია
    parentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Category', default: null, index: true },
    description: { type: String, default: '' },
    image: { type: String, default: '' },
    icon: { type: String, default: '' }, // frontend Icon-ის სახელი
    order: { type: Number, default: 0 },
    isFeatured: { type: Boolean, default: false },
    filterConfiguration: { type: [filterSchema], default: [] },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Category', categorySchema);
