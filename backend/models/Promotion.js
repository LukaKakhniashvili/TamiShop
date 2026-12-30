const mongoose = require('mongoose');

/*
 * კამპანია — დროში შეზღუდული პროდუქტების კრებული (flash deals, სეზონური აქცია).
 * ფასს არ ცვლის: ფასდაკლება ყოველთვის პროდუქტის price/oldPrice-შია.
 */
const promotionSchema = new mongoose.Schema(
  {
    title: { type: String, required: [true, 'სათაური სავალდებულოა'], trim: true },
    titleEn: { type: String, default: '', trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    type: { type: String, enum: ['flash', 'seasonal'], default: 'seasonal' },
    description: { type: String, default: '' },
    descriptionEn: { type: String, default: '' },
    image: { type: String, default: '' },
    products: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Product' }], default: [] },
    order: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
    startsAt: { type: Date, default: null },
    endsAt: { type: Date, default: null },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Promotion', promotionSchema);
