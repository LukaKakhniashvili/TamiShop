const mongoose = require('mongoose');

const IMPORT_STATUSES = ['processing', 'completed', 'partial', 'failed', 'interrupted', 'rolled_back'];

/** იმპორტის ისტორია: ვინ, რა ფაილი, რა შედეგით. ფაილის შიგთავსი აქ არ ინახება */
const batchSchema = new mongoose.Schema(
  {
    plan: { type: mongoose.Schema.Types.ObjectId, required: true, unique: true }, // ერთი გეგმა ერთხელ სრულდება
    status: { type: String, enum: IMPORT_STATUSES, required: true },
    mode: String,
    fileName: String,
    format: String,
    fileHash: { type: String, index: true },
    staff: { type: mongoose.Schema.Types.ObjectId, ref: 'StaffUser', required: true, index: true },
    staffName: String,
    // მოსალოდნელი (შემოწმებისას) და ფაქტობრივი შედეგი
    summary: Object,
    result: {
      created: { type: Number, default: 0 },
      updated: { type: Number, default: 0 },
      variantsCreated: { type: Number, default: 0 },
      variantsUpdated: { type: Number, default: 0 },
      unchanged: { type: Number, default: 0 },
      failed: { type: Number, default: 0 },
      stockAdjustments: { type: Number, default: 0 },
    },
    progress: { done: { type: Number, default: 0 }, total: { type: Number, default: 0 } },
    issues: { type: [Object], default: [] },
    heartbeatAt: Date,
    startedAt: Date,
    finishedAt: Date,
    rollback: { type: { at: Date, staff: mongoose.Schema.Types.ObjectId, staffName: String, products: Number }, default: undefined },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true, collection: 'import_batches' }
);
batchSchema.index({ createdAt: -1 });
batchSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = Object.assign(mongoose.model('ImportBatch', batchSchema), { IMPORT_STATUSES });
