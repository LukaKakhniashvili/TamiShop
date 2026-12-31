const mongoose = require('mongoose');

/** სეგმენტი. dynamic — წესებით, ყოველ გამოყენებაზე თავიდან ითვლება (services/crm/segments.js); manual — ხელით შერჩეული სია */
const segmentSchema = new mongoose.Schema(
  {
    key: { type: String }, // საწყისი სეგმენტი; განმეორებითი ჩასმისგან იცავს
    name: { type: String, required: [true, 'დასახელება სავალდებულოა'], trim: true, maxlength: 80, unique: true },
    nameEn: { type: String, default: '', trim: true, maxlength: 80 },
    description: { type: String, default: '', trim: true, maxlength: 300 },
    descriptionEn: { type: String, default: '', trim: true, maxlength: 300 },
    kind: { type: String, enum: ['dynamic', 'manual'], default: 'dynamic' },
    match: { type: String, enum: ['all', 'any'], default: 'all' },
    rules: { type: [new mongoose.Schema({ field: { type: String, required: true }, op: { type: String, required: true }, value: mongoose.Schema.Types.Mixed }, { _id: false })], default: [] },
    members: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }], default: [] },
    isActive: { type: Boolean, default: true },
    count: { type: Number, default: null }, // ბოლო გადათვლის შედეგი, მხოლოდ საჩვენებლად
    countedAt: { type: Date, default: null },
    revision: { type: Number, default: 0 },
  },
  { timestamps: true, collection: 'customer_segments' }
);
segmentSchema.index({ key: 1 }, { unique: true, partialFilterExpression: { key: { $type: 'string' } } });

module.exports = mongoose.model('CustomerSegment', segmentSchema);
