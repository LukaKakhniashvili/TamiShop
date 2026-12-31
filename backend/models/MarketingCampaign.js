const mongoose = require('mongoose');

const CAMPAIGN_STATUSES = ['draft', 'scheduled', 'processing', 'completed', 'paused', 'cancelled', 'failed'];
/** მარკეტინგული გაგზავნა. აქციები (ფასდაკლების გვერდები) სხვაა: Promotion */
const campaignSchema = new mongoose.Schema(
  {
    name: { type: String, required: [true, 'დასახელება სავალდებულოა'], trim: true, maxlength: 120 },
    description: { type: String, default: '', trim: true, maxlength: 500 },
    channel: { type: String, enum: ['in_app', 'email', 'sms'], default: 'in_app' },
    audience: { type: String, enum: ['consented', 'segment'], default: 'consented' },
    segment: { type: mongoose.Schema.Types.ObjectId, ref: 'CustomerSegment', default: null },
    template: { type: mongoose.Schema.Types.ObjectId, ref: 'MarketingTemplate', default: null },
    promoCode: { type: mongoose.Schema.Types.ObjectId, ref: 'PromoCode', default: null }, // გამოყენების სტატისტიკისთვის
    subject: { type: String, default: '', trim: true, maxlength: 200 },
    subjectEn: { type: String, default: '', trim: true, maxlength: 200 },
    body: { type: String, default: '', maxlength: 10000 },
    bodyEn: { type: String, default: '', maxlength: 10000 },
    link: { type: String, default: '', maxlength: 300 }, // მხოლოდ მაღაზიის შიდა მისამართი
    status: { type: String, enum: CAMPAIGN_STATUSES, default: 'draft' },
    archivedAt: { type: Date, default: null },
    scheduledAt: { type: Date, default: null },
    startedAt: Date,
    completedAt: Date,
    cursor: { type: mongoose.Schema.Types.ObjectId, default: null }, // ბოლო დამუშავებული კლიენტი: გადატვირთვის შემდეგ აქედან გრძელდება
    eligible: { type: Number, default: 0 }, // აუდიტორია გაშვებისას
    error: { type: String, default: '' },
    history: { type: [new mongoose.Schema({ from: String, status: String, name: String, at: { type: Date, default: Date.now } }, { _id: false })], default: [] },
    revision: { type: Number, default: 0 },
    createdBy: { staff: { type: mongoose.Schema.Types.ObjectId, ref: 'StaffUser' }, name: String },
  },
  { timestamps: true, collection: 'marketing_campaigns' }
);
campaignSchema.index({ status: 1, scheduledAt: 1 });
campaignSchema.index({ archivedAt: 1, createdAt: -1 });

module.exports = mongoose.model('MarketingCampaign', campaignSchema);
module.exports.CAMPAIGN_STATUSES = CAMPAIGN_STATUSES;
