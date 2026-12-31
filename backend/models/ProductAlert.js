const mongoose = require('mongoose');

/** კლიენტის თხოვნა: შემატყობინე, როცა დაბრუნდება მარაგში ან ფასი დაიკლებს. ერთჯერადია: შესრულების შემდეგ იხურება */
const alertSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    variantId: { type: mongoose.Schema.Types.ObjectId, default: null },
    kind: { type: String, enum: ['back_in_stock', 'price_drop'], required: true },
    status: { type: String, enum: ['active', 'triggered', 'cancelled'], default: 'active' },
    basePrice: { type: Number, default: 0 }, // ფასი გამოწერისას
    triggeredPrice: Number,
    triggeredAt: Date,
    closedAt: Date,
  },
  { timestamps: true, collection: 'product_alerts' }
);
alertSchema.index({ user: 1, product: 1, variantId: 1, kind: 1 }, { unique: true, partialFilterExpression: { status: 'active' } });
alertSchema.index({ status: 1, kind: 1, product: 1 });

module.exports = mongoose.model('ProductAlert', alertSchema);
