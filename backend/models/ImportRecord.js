const mongoose = require('mongoose');

/** იმპორტით შეცვლილი ერთი პროდუქტი: მდგომარეობა მანამდე და ანაბეჭდი შემდეგ — უსაფრთხო გაუქმებისთვის */
const recordSchema = new mongoose.Schema(
  {
    batch: { type: mongoose.Schema.Types.ObjectId, ref: 'ImportBatch', required: true },
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    operation: { type: String, enum: ['create', 'update'], required: true },
    rows: [Number],
    name: String,
    sku: String,
    before: Object, // null — პროდუქტი იმპორტმა შექმნა
    newVariants: [mongoose.Schema.Types.ObjectId],
    fingerprint: String,
    rolledBack: { type: Boolean, default: false },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true, collection: 'import_records' }
);
recordSchema.index({ batch: 1, product: 1 }, { unique: true });
recordSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model('ImportRecord', recordSchema);
