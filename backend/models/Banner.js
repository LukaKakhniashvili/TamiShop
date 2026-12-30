const mongoose = require('mongoose');

const bannerSchema = new mongoose.Schema(
  {
    title: { type: String, required: [true, 'სათაური სავალდებულოა'], trim: true },
    titleEn: { type: String, default: '', trim: true },
    subtitle: { type: String, default: '', trim: true },
    subtitleEn: { type: String, default: '', trim: true },
    imageDesktop: { type: String, default: '' },
    imageMobile: { type: String, default: '' },
    ctaText: { type: String, default: '', trim: true },
    ctaTextEn: { type: String, default: '', trim: true },
    targetUrl: { type: String, default: '', trim: true },
    order: { type: Number, default: 0 },
    // ტაიმერი ითვლის რეალურ endsAt-მდე
    showCountdown: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
    startsAt: { type: Date, default: null },
    endsAt: { type: Date, default: null },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Banner', bannerSchema);
