const mongoose = require('mongoose');

/** კლიენტის ჭდე. კლიენტზე ინახება User.crm.tags-ში; კლიენტს არასდროს უჩანს */
const tagSchema = new mongoose.Schema(
  {
    name: { type: String, required: [true, 'დასახელება სავალდებულოა'], trim: true, maxlength: 60, unique: true },
    nameEn: { type: String, default: '', trim: true, maxlength: 60 },
    description: { type: String, default: '', trim: true, maxlength: 300 },
    color: { type: String, enum: ['gray', 'orange', 'green', 'blue', 'purple', 'red'], default: 'gray' },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true, collection: 'customer_tags' }
);

module.exports = mongoose.model('CustomerTag', tagSchema);
