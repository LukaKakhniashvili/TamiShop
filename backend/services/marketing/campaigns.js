const CampaignRecipient = require('../../models/CampaignRecipient');
const CustomerSegment = require('../../models/CustomerSegment');
const MarketingCampaign = require('../../models/MarketingCampaign');
const NotificationDelivery = require('../../models/NotificationDelivery');
const Order = require('../../models/Order');
const PromoCode = require('../../models/PromoCode');
const User = require('../../models/User');
const { SOLD, PAID_VALUE, round } = require('../analytics/definitions');
const { segmentStages, OPTIONS } = require('../crm/segments');
const { getSmsProvider } = require('../sms');
const { storeConfig } = require('../storeSettings');
const { log } = require('../../utils/logger');
const { httpError } = require('../../utils/helpers');
const { CHANNEL, USER_FIELDS, externalAllowed, queueMarketing } = require('./messages');

/*
 * კამპანიის გაგზავნა:
 *   draft → scheduled → processing → completed;  scheduled/processing ⇄ paused;  ნებისმიერი დაუსრულებელი → cancelled
 * აუდიტორია ნაწილ-ნაწილ მუშავდება (cursor) და თითო კლიენტი ერთხელ იწერება (campaign_recipients), ამიტომ გადატვირთვა ან
 * პარალელური გაშვება მეორე შეტყობინებას ვერ გააგზავნის. თანხმობა და ლიმიტი თითო კლიენტზე ცალკე მოწმდება.
 */
const WAITING = ['queued', 'retry', 'processing'];
const MAX_BATCHES = 5; // ერთ გაშვებაზე; დანარჩენი შემდეგ წუთს

const consentFilter = (channel) => ({ isActive: { $ne: false }, [`marketingConsent.${CHANNEL[channel].consent}.granted`]: true, 'marketingConsent.promotional.granted': true, ...(channel === 'sms' ? { phoneVerified: true } : {}) });
const loadSegment = async (campaign) => {
  if (campaign.audience !== 'segment') return null;
  const segment = await CustomerSegment.findOne({ _id: campaign.segment, isActive: true }).lean();
  if (!segment) throw httpError(409, 'სეგმენტი ვერ მოიძებნა ან გამორთულია', { code: 'SEGMENT_UNAVAILABLE' });
  return segment;
};
const audienceStages = (segment, extra) => (segment ? segmentStages(segment, extra) : [{ $match: { ...User.CUSTOMERS, ...extra } }]);
const countOf = async (stages) => (await User.aggregate([...stages, { $count: 'n' }]).option(OPTIONS))[0]?.n || 0;

/** რატომ ვერ გაიგზავნება ამ არხით საერთოდ; null — შეიძლება */
const channelIssue = async (channel) => {
  const settings = await storeConfig();
  if (!settings.marketing[CHANNEL[channel].setting] || (channel === 'in_app' && !settings.features.notifications)) return 'CHANNEL_DISABLED';
  if (channel !== 'in_app' && !externalAllowed(settings)) return 'MARKETING_DELIVERY_DISABLED';
  if (channel === 'sms' && !getSmsProvider()) return 'SMS_NOT_CONFIGURED';
  return null;
};
const previewAudience = async (campaign) => {
  const segment = await loadSegment(campaign);
  const [total, eligible, issue] = await Promise.all([countOf(await audienceStages(segment, {})), countOf(await audienceStages(segment, consentFilter(campaign.channel))), channelIssue(campaign.channel)]);
  return { total, eligible, withoutConsent: total - eligible, issue };
};

const move = (id, from, status, name, set = {}) =>
  MarketingCampaign.findOneAndUpdate({ _id: id, status: { $in: from } }, { $set: { status, ...set }, $push: { history: { from: undefined, status, name, at: new Date() } }, $inc: { revision: 1 } }, { returnDocument: 'after' });

const finishIfDone = async (campaign) => {
  if (await NotificationDelivery.exists({ campaign: campaign._id, status: { $in: WAITING } })) return false;
  return Boolean(await move(campaign._id, ['processing'], 'completed', 'system', { completedAt: new Date() }));
};

const dispatchOne = async (campaign, batchSize) => {
  const segment = await loadSegment(campaign);
  let { cursor } = campaign;
  let queued = 0;
  for (let batch = 0; batch < MAX_BATCHES; batch++) {
    const extra = { ...consentFilter(campaign.channel), ...(cursor ? { _id: { $gt: cursor } } : {}) };
    const ids = (await User.aggregate([...(await audienceStages(segment, extra)), { $sort: { _id: 1 } }, { $limit: batchSize }, { $project: { _id: 1 } }]).option(OPTIONS)).map((u) => u._id);
    if (!ids.length) return { queued, done: true };
    const users = new Map((await User.find({ _id: { $in: ids } }).select(USER_FIELDS).lean()).map((u) => [String(u._id), u]));
    for (const id of ids) {
      const result = await queueMarketing({ key: `campaign/${campaign._id}/${id}`, event: 'marketing.campaign', user: users.get(String(id)), channels: [campaign.channel], campaign: campaign._id });
      const ok = result.queued.length > 0;
      await CampaignRecipient.updateOne({ campaign: campaign._id, user: id }, { $setOnInsert: { status: ok ? 'queued' : 'skipped', reason: result.blocked[campaign.channel] || '', createdAt: new Date() } }, { upsert: true });
      if (ok) queued += 1;
    }
    cursor = ids.at(-1);
    // პაუზა ან გაუქმება მიმდინარე ნაწილის შემდეგ მოქმედებს
    const current = await MarketingCampaign.findOneAndUpdate({ _id: campaign._id, status: 'processing' }, { $set: { cursor } }).lean();
    if (!current) return { queued, done: false };
    if (ids.length < batchSize) return { queued, done: true };
  }
  return { queued, done: false };
};

const dispatch = async () => {
  const { marketing } = await storeConfig();
  const result = { started: 0, queued: 0, completed: 0, failed: 0 };
  for (const due of await MarketingCampaign.find({ status: 'scheduled', scheduledAt: { $lte: new Date() } }).select('_id').lean()) {
    if (await move(due._id, ['scheduled'], 'processing', 'system', { startedAt: new Date() })) result.started += 1;
  }
  for (const campaign of await MarketingCampaign.find({ status: 'processing' }).lean()) {
    try {
      const { queued, done } = await dispatchOne(campaign, marketing.batchSize);
      result.queued += queued;
      if (done && (await finishIfDone(campaign))) result.completed += 1;
    } catch (err) {
      const error = String(err.details?.code || err.code || err.name).slice(0, 60);
      log('error', 'campaign_failed', { campaign: String(campaign._id), error });
      await move(campaign._id, ['processing'], 'failed', 'system', { error });
      result.failed += 1;
    }
  }
  if (result.queued) require('../notifications/outbox').kick();
  return result;
};

/** გაუქმებულის რიგში დარჩენილი შეტყობინებები აღარ იგზავნება; უკვე გაგზავნილი ვერ ბრუნდება */
const stopDeliveries = (id) => NotificationDelivery.updateMany({ campaign: id, status: { $in: ['queued', 'retry'] } }, { $set: { status: 'skipped', error: 'CAMPAIGN_STOPPED' } });

/**
 * accepted — პროვაიდერმა მიიღო; მიმღებამდე მისვლა, გახსნა და დაჭერა არ იზომება და არ ჩანს.
 * conversions — მიმღების გადახდილი შეკვეთა შეტყობინებიდან attributionDays დღეში: დროითი დამთხვევაა და მიზეზს არ ადასტურებს.
 */
const campaignStats = async (campaign) => {
  const { marketing } = await storeConfig();
  const [recipients, deliveries, promo] = await Promise.all([
    CampaignRecipient.aggregate([{ $match: { campaign: campaign._id } }, { $group: { _id: { status: '$status', reason: '$reason' }, n: { $sum: 1 } } }]),
    NotificationDelivery.aggregate([{ $match: { campaign: campaign._id } }, { $group: { _id: { status: '$status', error: '$error' }, n: { $sum: 1 } } }]),
    campaign.promoCode ? PromoCode.findById(campaign.promoCode).select('code').lean() : null,
  ]);
  const count = (rows, test) => rows.filter(test).reduce((s, r) => s + r.n, 0);
  const reasons = {};
  for (const r of recipients.filter((x) => x._id.status === 'skipped')) reasons[r._id.reason] = (reasons[r._id.reason] || 0) + r.n;
  for (const r of deliveries.filter((x) => x._id.status === 'skipped')) reasons[r._id.error] = (reasons[r._id.error] || 0) + r.n;
  const attribution = campaign.startedAt
    ? await NotificationDelivery.aggregate([
        { $match: { campaign: campaign._id, status: { $in: ['sent', 'captured'] }, sentAt: { $type: 'date' } } },
        { $lookup: { from: 'orders', let: { u: '$user', at: '$sentAt' }, as: 'o', pipeline: [{ $match: { $expr: { $and: [{ $eq: ['$user', '$$u'] }, { $gte: ['$createdAt', '$$at'] }, { $lte: ['$createdAt', { $add: ['$$at', marketing.attributionDays * 24 * 60 * 60 * 1000] }] }] }, ...SOLD } }, { $project: { value: PAID_VALUE, used: promo ? { $or: [{ $eq: ['$discounts.promoCode', promo.code] }, { $in: [promo.code, { $ifNull: ['$discounts.promotions.code', []] }] }] } : { $literal: false } } }] } },
        { $match: { 'o.0': { $exists: true } } },
        { $group: { _id: null, customers: { $sum: 1 }, orders: { $sum: { $size: '$o' } }, value: { $sum: { $sum: '$o.value' } }, redeemed: { $sum: { $size: { $filter: { input: '$o', as: 'x', cond: '$$x.used' } } } } } },
        { $set: { value: round('$value') } },
      ])
    : [];
  const a = attribution[0] || {};
  return {
    eligible: recipients.reduce((s, r) => s + r.n, 0),
    skipped: Object.values(reasons).reduce((s, v) => s + v, 0), reasons,
    queued: count(deliveries, (r) => WAITING.includes(r._id.status)),
    accepted: count(deliveries, (r) => ['sent', 'captured'].includes(r._id.status)),
    captured: count(deliveries, (r) => r._id.status === 'captured'),
    failed: count(deliveries, (r) => r._id.status === 'failed'),
    redeemed: promo ? a.redeemed || 0 : null,
    conversions: { customers: a.customers || 0, orders: a.orders || 0, value: a.value || 0, days: marketing.attributionDays },
  };
};

/** შეთავაზებისა და კოდის გამოყენება: წყარო შეკვეთებია */
const promoUsage = async (codes) => {
  if (!codes.length) return new Map();
  const rows = await Order.aggregate([
    { $match: { status: { $ne: 'cancelled' }, $or: [{ 'discounts.promoCode': { $in: codes } }, { 'discounts.promotions.code': { $in: codes } }] } },
    { $project: { user: 1, sold: { $in: ['$payment.status', SOLD['payment.status'].$in] }, value: PAID_VALUE, used: { $cond: [{ $gt: [{ $size: { $ifNull: ['$discounts.promotions', []] } }, 0] }, '$discounts.promotions', [{ code: '$discounts.promoCode', amount: '$discounts.promo' }]] } } },
    { $unwind: '$used' }, { $match: { 'used.code': { $in: codes } } },
    { $group: { _id: '$used.code', orders: { $sum: 1 }, customers: { $addToSet: '$user' }, discount: { $sum: '$used.amount' }, value: { $sum: { $cond: ['$sold', '$value', 0] } } } },
    { $project: { orders: 1, customers: { $size: '$customers' }, discount: round('$discount'), value: round('$value') } },
  ]);
  return new Map(rows.map(({ _id, ...r }) => [_id, r]));
};

module.exports = { channelIssue, previewAudience, move, dispatch, stopDeliveries, campaignStats, promoUsage };
