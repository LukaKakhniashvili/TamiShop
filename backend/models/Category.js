const mongoose = require('mongoose');
const { MAX_CARD_LIMIT, TYPES } = require('../services/attributes');

const en = { type: String, default: '', trim: true };
/*
 * კატეგორიის მახასიათებელი: key — პროდუქტის attributes[].key და უცვლელი იდენტიფიკატორი, label — სახელი მაღაზიაში.
 * ქვეკატეგორია მშობლის მახასიათებლებსაც იყენებს; override: true — მემკვიდრეობით მიღებულის გადაფარვა, რომელშიც მხოლოდ შეცვლილი
 * ველებია. წესები და ძველი ჩანაწერის (მხოლოდ key, label, unit) მნიშვნელობა — services/attributes.js, ამიტომ პარამეტრებს default არ აქვს.
 */
const attributeSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, trim: true, lowercase: true, match: [/^[^\s.$]+$/, 'მახასიათებლის იდენტიფიკატორი არასწორია'] },
    override: { type: Boolean, default: undefined },
    label: { type: String, trim: true, required: [function () { return !this.override; }, 'მახასიათებლის დასახელება სავალდებულოა'] },
    labelEn: { type: String, trim: true },
    type: { type: String, enum: TYPES },
    unit: { type: String, trim: true },
    unitEn: { type: String, trim: true },
    values: { type: [new mongoose.Schema({ value: { type: String, required: true, trim: true }, valueEn: en }, { _id: false })], default: undefined },
    min: Number,
    max: Number,
    isActive: Boolean,
    required: Boolean,
    filterable: Boolean,
    searchable: Boolean,
    showInDetails: Boolean,
    showOnCard: Boolean,
    order: Number,
    filterOrder: Number,
    cardOrder: Number,
    // ტექსტი მნიშვნელობის შემდეგ პროდუქტის ბარათზე: 8 GB RAM
    cardSuffix: { type: String, trim: true },
    cardSuffixEn: { type: String, trim: true },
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
    // მახასიათებლები და ფილტრები; სახელი ისტორიულია — აქედან იკითხება ძველი ჩანაწერიც
    filterConfiguration: { type: [attributeSchema], default: [] },
    // რამდენი მახასიათებელი ჩანს პროდუქტის ბარათზე; null — მშობლის მნიშვნელობა
    cardSpecLimit: { type: Number, default: null, min: 1, max: MAX_CARD_LIMIT },
    // სინონიმები ძიებისთვის, რომლებსაც თანამშრომელი წერს: კატეგორიისა და მისი ქვეკატეგორიების პროდუქტები მათითაც იძებნება
    searchAliases: { type: [new mongoose.Schema({ text: { type: String, required: true, trim: true }, textEn: en }, { _id: false })], default: [] },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

// სახელი უნიკალურია ერთი მშობლის ფარგლებში: „შარვლები" მამაკაცის სამოსშიც არის და ქალისაშიც
categorySchema.index({ parentId: 1, name: 1 }, { unique: true });

module.exports = mongoose.model('Category', categorySchema);
