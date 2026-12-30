const mongoose = require('mongoose');
const { MOVEMENTS } = require('../constants/inventory');

const ObjectId = mongoose.Schema.Types.ObjectId;

/** მარაგის ყოველი ცვლილება. ჩანაწერი მხოლოდ ემატება (services/inventory.js) — შესწორებაც ახალი ჩანაწერია */
const movementSchema = new mongoose.Schema(
  {
    product: { type: ObjectId, ref: 'Product', required: true },
    variant: { type: ObjectId, default: null },
    // ასლი მოძრაობის მომენტში — პროდუქტის შეცვლა ან წაშლა ისტორიას არ ცვლის
    sku: { type: String, default: '' },
    name: { type: String, default: '' },
    type: { type: String, enum: Object.keys(MOVEMENTS), required: true },
    change: { type: Number, required: true }, // ფაქტობრივი რაოდენობის ცვლილება; რეზერვისას 0
    previousQuantity: { type: Number, default: null }, // null — მანამდე არ აღირიცხებოდა
    newQuantity: { type: Number, default: null },
    previousReserved: { type: Number, default: 0 },
    newReserved: { type: Number, default: 0 },
    reason: { type: String, default: '', maxlength: 200 },
    comment: { type: String, default: '', maxlength: 500 },
    order: { type: ObjectId, ref: 'Order' },
    orderNumber: { type: String },
    importBatch: { type: ObjectId, ref: 'ImportBatch' },
    staff: { type: ObjectId, ref: 'StaffUser' },
    staffName: { type: String, default: '' },
    source: { type: String, enum: ['panel', 'product_form', 'order', 'payment', 'expiry', 'import', 'rollback', 'migration'], required: true },
    // ერთი და იგივე მოქმედება მეორედ არ ჩაიწერება
    idempotencyKey: { type: String },
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: 'inventory_movements' }
);
movementSchema.index({ createdAt: -1 });
movementSchema.index({ product: 1, variant: 1, createdAt: -1 });
movementSchema.index({ order: 1 }, { sparse: true });
movementSchema.index({ importBatch: 1 }, { sparse: true });
movementSchema.index({ sku: 1, createdAt: -1 });
movementSchema.index({ idempotencyKey: 1 }, { unique: true, sparse: true });

const immutable = () => {
  throw new Error('მარაგის ისტორია უცვლელია');
};
movementSchema.pre(['updateOne', 'updateMany', 'replaceOne', 'findOneAndUpdate', 'findOneAndReplace', 'findOneAndDelete', 'deleteOne', 'deleteMany'], immutable);
movementSchema.pre(['updateOne', 'deleteOne'], { document: true, query: false }, immutable);
movementSchema.pre('save', function () {
  if (!this.isNew) immutable();
});

module.exports = mongoose.model('InventoryMovement', movementSchema);
