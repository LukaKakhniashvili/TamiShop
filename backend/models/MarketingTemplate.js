const mongoose = require('mongoose');

/** კამპანიის ტექსტის ნიმუში. კამპანია მის ასლს იყენებს: შაბლონის შეცვლა უკვე შექმნილ კამპანიას არ ცვლის */
const templateSchema = new mongoose.Schema(
  {
    name: { type: String, required: [true, 'დასახელება სავალდებულოა'], trim: true, maxlength: 100, unique: true },
    channel: { type: String, enum: ['in_app', 'email', 'sms'], default: 'in_app' },
    subject: { type: String, default: '', trim: true, maxlength: 200 },
    subjectEn: { type: String, default: '', trim: true, maxlength: 200 },
    body: { type: String, default: '', maxlength: 10000 },
    bodyEn: { type: String, default: '', maxlength: 10000 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true, collection: 'marketing_templates' }
);

module.exports = mongoose.model('MarketingTemplate', templateSchema);
