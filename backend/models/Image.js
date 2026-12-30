const mongoose = require('mongoose');

/*
 * ატვირთული სურათი: ორი ზომა WebP-ში, მეტამონაცემები და ხილვადობა. public ემსახურება GET /api/image/:id; private (დაბრუნების ფოტო)
 * მხოლოდ მფლობელს ან უფლების მქონე თანამშრომელს (services/imageService.js). ორიგინალი ცალკე კოლექციაშია და საჯაროდ არ გაიცემა.
 */
const imageSchema = new mongoose.Schema(
  {
    hash: { type: String, required: true, unique: true }, // ერთი და იგივე საჯარო ფაილი ერთხელ ინახება; პირადი ყოველთვის ცალკეა
    large: { type: Buffer, required: true },
    small: { type: Buffer, required: true },
    width: Number,
    height: Number,
    originalName: { type: String, default: '', maxlength: 200 },
    mimeType: { type: String, default: '' }, // ორიგინალის
    size: { type: Number, default: 0 },
    alt: { type: String, default: '', trim: true, maxlength: 300 },
    altEn: { type: String, default: '', trim: true, maxlength: 300 },
    folder: { type: String, default: '', trim: true, maxlength: 60 },
    uploadedBy: { staff: { type: mongoose.Schema.Types.ObjectId, ref: 'StaffUser' }, name: String },
    provider: { type: String, enum: ['mongodb'], default: 'mongodb' },
    visibility: { type: String, enum: ['public', 'private'], default: 'public' },
    status: { type: String, enum: ['active', 'archived'], default: 'active' }, // archived არჩევისას არ ჩანს; არსებული ბმულები მუშაობს
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    returnRequest: { type: mongoose.Schema.Types.ObjectId, ref: 'ReturnRequest' },
    // მოთხოვნაზე მიუმაგრებელი პირადი სურათი ავტომატურად იშლება
    expiresAt: { type: Date },
  },
  { timestamps: true }
);
imageSchema.index({ visibility: 1, status: 1, createdAt: -1 });
imageSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const originalSchema = new mongoose.Schema({ _id: { type: mongoose.Schema.Types.ObjectId }, data: { type: Buffer, required: true }, mimeType: String }, { timestamps: { createdAt: true, updatedAt: false }, collection: 'image_originals' });

module.exports = mongoose.model('Image', imageSchema);
module.exports.ImageOriginal = mongoose.model('ImageOriginal', originalSchema);
