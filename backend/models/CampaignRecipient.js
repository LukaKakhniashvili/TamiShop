const mongoose = require('mongoose');

/** კამპანიის მიმღები: ერთი კლიენტი ერთ კამპანიაში ერთხელ. გაგზავნის შედეგი notification_deliveries-შია */
const recipientSchema = new mongoose.Schema(
  {
    campaign: { type: mongoose.Schema.Types.ObjectId, ref: 'MarketingCampaign', required: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    status: { type: String, enum: ['queued', 'skipped'], required: true },
    reason: { type: String, default: '' },
    createdAt: { type: Date, default: Date.now },
  },
  { collection: 'campaign_recipients' }
);
recipientSchema.index({ campaign: 1, user: 1 }, { unique: true });
recipientSchema.index({ user: 1, createdAt: -1 });

module.exports = mongoose.model('CampaignRecipient', recipientSchema);
