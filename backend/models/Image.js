const mongoose = require('mongoose');

// ატვირთული სურათი — ორი ზომა WebP-ში. ემსახურება GET /api/image/:id?w=480
const imageSchema = new mongoose.Schema(
  {
    hash: { type: String, required: true, unique: true }, // ერთი და იგივე ფაილი ერთხელ ინახება
    large: { type: Buffer, required: true },
    small: { type: Buffer, required: true },
    width: Number,
    height: Number,
  },
  { timestamps: true }
);

module.exports = mongoose.model('Image', imageSchema);
