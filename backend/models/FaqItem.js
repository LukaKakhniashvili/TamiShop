const mongoose = require('mongoose');
const { invalidates } = require('../utils/configCache');

const faqItemSchema = new mongoose.Schema(
  {
    question: { type: String, required: [true, 'კითხვა სავალდებულოა'], trim: true, maxlength: 300 },
    questionEn: { type: String, default: '', trim: true, maxlength: 300 },
    answer: { type: String, required: [true, 'პასუხი სავალდებულოა'], trim: true, maxlength: 3000 },
    answerEn: { type: String, default: '', trim: true, maxlength: 3000 },
    category: { type: String, default: '', trim: true, maxlength: 80 },
    categoryEn: { type: String, default: '', trim: true, maxlength: 80 },
    order: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true, collection: 'faq_items' }
);
invalidates(faqItemSchema, 'faq');

module.exports = mongoose.model('FaqItem', faqItemSchema);
