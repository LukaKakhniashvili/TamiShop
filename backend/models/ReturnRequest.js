const mongoose = require('mongoose');
const { RETURN_STATUSES, DISPOSITIONS } = require('../constants/returns');

const staffRef = { type: mongoose.Schema.Types.ObjectId, ref: 'StaffUser' };

const itemSchema = new mongoose.Schema(
  {
    line: { type: Number, required: true }, // შეკვეთის ხაზის ნომერი
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product' },
    variantId: { type: mongoose.Schema.Types.ObjectId, default: null },
    name: String,
    nameEn: String,
    variantLabel: String,
    variantLabelEn: String,
    sku: String,
    image: String,
    quantity: { type: Number, required: true, min: 1 },
    valueMinor: { type: Number, required: true }, // ამ რაოდენობის ღირებულება შეკვეთის ფასდაკლებების გათვალისწინებით
    disposition: { type: String, enum: DISPOSITIONS },
    inspectionNote: { type: String, maxlength: 300 },
    restockedAt: Date,
  },
  { _id: false }
);

const returnRequestSchema = new mongoose.Schema(
  {
    number: { type: String, required: true, unique: true },
    idempotencyKey: { type: String, unique: true, sparse: true },
    order: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true, index: true },
    orderNumber: String,
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, enum: ['refund', 'exchange'], required: true },
    items: { type: [itemSchema], required: true },
    reason: { id: { type: mongoose.Schema.Types.ObjectId, ref: 'ReturnReason' }, name: String, nameEn: String },
    comment: { type: String, default: '', maxlength: 1000 },
    images: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Image' }], default: [] }, // მხოლოდ private სურათები
    status: { type: String, enum: RETURN_STATUSES, default: 'requested' },
    statusHistory: { type: [new mongoose.Schema({ from: String, status: String, at: { type: Date, default: Date.now }, actor: { type: String, enum: ['customer', 'admin', 'system'] }, staff: staffRef, staffName: String, reason: String }, { _id: false })], default: [] },
    notes: { type: [new mongoose.Schema({ text: String, visibility: { type: String, enum: ['internal', 'customer'] }, staff: staffRef, staffName: String, at: { type: Date, default: Date.now } })], default: [] },
    policy: { type: mongoose.Schema.Types.Mixed }, // წესი მოთხოვნის მომენტში
    // გაცვლა: ჩანაცვლების შეკვეთა და ფასთა სხვაობა (დადებითი — კლიენტი იხდის, უარყოფითი — კლიენტს უბრუნდება)
    exchange: { type: new mongoose.Schema({ order: { type: mongoose.Schema.Types.ObjectId, ref: 'Order' }, orderNumber: String, differenceMinor: Number, creditMinor: Number }, { _id: false }), default: undefined },
  },
  { timestamps: true, collection: 'return_requests' }
);
returnRequestSchema.index({ user: 1, createdAt: -1 });
returnRequestSchema.index({ status: 1, createdAt: -1 });

module.exports = mongoose.model('ReturnRequest', returnRequestSchema);
