const mongoose = require('mongoose');

const returnReasonSchema = new mongoose.Schema(
  {
    name: { type: String, required: [true, 'სახელი სავალდებულოა'], trim: true, maxlength: 150 },
    nameEn: { type: String, default: '', trim: true, maxlength: 150 },
    requiresComment: { type: Boolean, default: false },
    order: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true, collection: 'return_reasons' }
);

module.exports = mongoose.model('ReturnReason', returnReasonSchema);
