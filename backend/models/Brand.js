const mongoose = require('mongoose');

const brandSchema = new mongoose.Schema(
  {
    name: { type: String, required: [true, 'სახელი სავალდებულოა'], unique: true, trim: true },
    nameEn: { type: String, default: '', trim: true }, // ცარიელი — სახელი ორივე ენაზე ერთია
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    logo: { type: String, default: '' }, // მხოლოდ ავტორიზებული ლოგო; ცარიელისას ჩანს სახელი
    description: { type: String, default: '' },
    descriptionEn: { type: String, default: '' },
    order: { type: Number, default: 0 },
    isFeatured: { type: Boolean, default: true },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Brand', brandSchema);
