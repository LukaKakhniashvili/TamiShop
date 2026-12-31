const Notification = require('../../models/Notification');
const NotificationDelivery = require('../../models/NotificationDelivery');
const MarketingCampaign = require('../../models/MarketingCampaign');
const Product = require('../../models/Product');
const User = require('../../models/User');
const { BRAND_NAME } = require('../../constants/brand');
const { sendEmail } = require('../email/mailer');
const { noticeEmail } = require('../email/orderEmail');
const { loadCategoryTree } = require('../categoryTree');
const { isAvailable } = require('../inventory');
const { clientUrl } = require('../links');
const { effectiveTemplate, localized, render } = require('../notifications/templates');
const { getSmsProvider } = require('../sms');
const { storeConfig } = require('../storeSettings');
const { granted, unsubscribeToken } = require('./consent');

/*
 * მარკეტინგული შეტყობინება იმავე რიგით იგზავნება, რომლითაც შეკვეთისა (services/notifications/outbox.js), მაგრამ თანხმობა,
 * სიხშირე და ჩამრთველები ორჯერ მოწმდება: რიგში ჩაყენებისას და უშუალოდ გაგზავნამდე.
 */
const TOPIC = { 'cart.reminder': 'promotional', 'marketing.campaign': 'promotional', 'product.back_in_stock': 'availability', 'product.price_drop': 'priceDrop' };
const CHANNEL = { in_app: { consent: 'inApp', setting: 'inAppEnabled' }, email: { consent: 'email', setting: 'emailEnabled' }, sms: { consent: 'sms', setting: 'smsEnabled' } };
const WEEK = 7 * 24 * 60 * 60 * 1000;

/** ელ. ფოსტა და SMS გარეთ მხოლოდ მაშინ გადის, როცა პარამეტრიც ჩართულია და სერვერის გარემოც ამის ნებას იძლევა */
const externalAllowed = (settings) => settings.marketing.externalDelivery && process.env.MARKETING_DELIVERY === 'enabled';

/** null — შეიძლება გაიგზავნოს; სხვა შემთხვევაში მიზეზის კოდი */
const blockedReason = async ({ user, event, channel, settings }) => {
  const { consent, setting } = CHANNEL[channel];
  if (!user || user.isActive === false) return 'RECIPIENT_MISSING';
  if (!settings.marketing[setting] || (channel === 'in_app' && !settings.features.notifications)) return 'CHANNEL_DISABLED';
  if (!granted(user, consent) || !granted(user, TOPIC[event])) return 'NO_CONSENT';
  if (channel !== 'in_app' && !externalAllowed(settings)) return 'MARKETING_DELIVERY_DISABLED';
  if (channel === 'sms' && !getSmsProvider()) return 'SMS_NOT_CONFIGURED';
  if (channel === 'sms' && !(user.phone && user.phoneVerified)) return 'RECIPIENT_MISSING';
  const recent = await NotificationDelivery.countDocuments({ user: user._id, category: 'marketing', channel, status: { $in: ['sent', 'captured'] }, sentAt: { $gte: new Date(Date.now() - WEEK) } });
  return recent >= settings.marketing.maxPerWeek ? 'FREQUENCY_LIMIT' : null;
};

const USER_FIELDS = 'firstName email phone phoneVerified isActive marketingConsent cart';
const mask = (channel, user) => (channel === 'email' ? `${String(user.email).slice(0, 1)}***@${String(user.email).split('@')[1] || ''}` : channel === 'sms' ? `***${String(user.phone).slice(-3)}` : '');

/** @returns ჩაყენებული არხები. key ერთ მოვლენას ეკუთვნის: განმეორება მეორე შეტყობინებას არ ქმნის */
const queueMarketing = async ({ key, event, user, channels = Object.keys(CHANNEL), data = {}, campaign }) => {
  const settings = await storeConfig();
  const queued = [];
  const blocked = {};
  for (const channel of channels) {
    const reason = await blockedReason({ user, event, channel, settings });
    if (reason) {
      blocked[channel] = reason;
      continue;
    }
    const doc = { key: `${key}/${channel}`, event, channel, category: 'marketing', campaign, recipient: mask(channel, user), language: user.marketingConsent?.language === 'en' ? 'en' : 'ka', user: user._id, data, status: 'queued', attempts: 0, manualRetries: 0, orderNumber: '', returnNumber: '', error: '', templateVersion: 0, nextAttemptAt: new Date() };
    await NotificationDelivery.updateOne({ key: doc.key }, { $setOnInsert: doc }, { upsert: true });
    queued.push(channel);
  }
  return { queued, blocked };
};

const price = (n) => `${Number(n || 0).toFixed(2)} ₾`;
/** მიმდინარე მონაცემი გაგზავნის მომენტში: ფასი, მარაგი და კალათა რიგში ყოფნისას შეიძლება შეიცვალოს */
const contentOf = async (delivery, user) => {
  const { event, data } = delivery;
  if (event === 'marketing.campaign') {
    const campaign = await MarketingCampaign.findById(delivery.campaign).lean();
    if (!campaign || ['cancelled', 'paused'].includes(campaign.status)) return { skip: 'CAMPAIGN_STOPPED', hold: campaign?.status === 'paused' };
    return { template: { ...campaign, isActive: true }, values: {}, path: campaign.link || '/', link: { type: 'page', id: campaign.link || '/' } };
  }
  const template = await effectiveTemplate(event, delivery.channel);
  if (!template.isActive) return { skip: 'TEMPLATE_DISABLED' };
  if (event === 'cart.reminder') {
    const { quoteCart } = require('../pricing');
    if (!user.cart?.length) return { skip: 'NO_LONGER_RELEVANT' };
    const quote = await quoteCart({ items: user.cart.map((l) => ({ productId: String(l.productId), variantId: l.variantId && String(l.variantId), quantity: l.quantity })), customer: { userId: user._id, email: user.email } });
    if (!quote.itemsTotal) return { skip: 'NO_LONGER_RELEVANT' };
    return { template, values: { cartTotal: price(quote.subtotal) }, path: '/cart', link: { type: 'cart', id: '' } };
  }
  const product = await Product.findById(data.product).select('name nameEn slug price isActive category variants stockQuantity reservedQuantity inStock stockMode').lean();
  const item = data.variantId ? product?.variants.find((v) => String(v._id) === String(data.variantId) && v.isActive) : product;
  if (!product?.isActive || !item || (await loadCategoryTree()).isHidden(product.category)) return { skip: 'NO_LONGER_RELEVANT' };
  if (event === 'product.price_drop' && item.price > data.price) return { skip: 'NO_LONGER_RELEVANT' };
  const available = data.variantId || !product.variants?.length ? isAvailable(item) : product.variants.some((v) => v.isActive && isAvailable(v));
  if (event === 'product.back_in_stock' && !available) return { skip: 'NO_LONGER_RELEVANT' };
  return { template, values: { productName: product.name, productPrice: price(item.price) }, valuesEn: { productName: product.nameEn || product.name }, path: `/product/${product._id}`, link: { type: 'product', id: String(product._id) } };
};

/** outbox-ის გამგზავნი მარკეტინგის კატეგორიისთვის */
const sendMarketing = async (delivery) => {
  const [settings, user] = await Promise.all([storeConfig(), User.findOne({ _id: delivery.user, ...User.CUSTOMERS }).select(USER_FIELDS).lean()]);
  const reason = await blockedReason({ user, event: delivery.event, channel: delivery.channel, settings });
  if (reason) return { skip: reason };
  const content = await contentOf(delivery, user);
  if (content.skip) return content;
  const { template, link } = content;
  const valuesFor = (language) => ({ customerName: user.firstName || '', storeName: (language === 'en' && settings.general?.nameEn) || settings.general?.name || BRAND_NAME, ...content.values, ...(language === 'en' ? content.valuesEn : {}) });
  const fill = (language, field, html) => render(localized(template, language, field), valuesFor(language), { html });
  const version = template.version || 0;

  if (delivery.channel === 'in_app') {
    const plain = (v) => v.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
    const doc = { key: delivery.key, audience: 'customer', user: user._id, event: delivery.event, severity: 'info', link, readAt: null, createdAt: new Date(), title: fill('ka', 'subject'), titleEn: fill('en', 'subject'), body: plain(fill('ka', 'body')), bodyEn: plain(fill('en', 'body')) };
    await Notification.updateOne({ key: doc.key }, { $setOnInsert: doc }, { upsert: true, timestamps: false });
    return { status: 'sent', version };
  }
  const { language } = delivery;
  const url = `${clientUrl()}${content.path}`;
  if (delivery.channel === 'sms') {
    const provider = getSmsProvider();
    await provider.send({ to: user.phone, text: fill(language, 'body').replace(/<[^>]*>/g, ' ') });
    return { status: provider.isTest ? 'captured' : 'sent', version };
  }
  const unsubscribeUrl = `${clientUrl()}/unsubscribe?token=${encodeURIComponent(unsubscribeToken(user._id, 'email'))}`;
  const { storeName } = valuesFor(language);
  const email = noticeEmail({ subject: fill(language, 'subject'), bodyHtml: fill(language, 'body', true), url, language, storeName, unsubscribeUrl });
  const result = await sendEmail({ type: 'marketing', to: user.email, idempotencyKey: delivery.key, headers: { 'List-Unsubscribe': `<${unsubscribeUrl}>` }, ...email });
  return { status: result.sent ? 'sent' : result.mock ? 'captured' : null, error: result.error, version };
};

module.exports = { TOPIC, CHANNEL, USER_FIELDS, externalAllowed, blockedReason, queueMarketing, sendMarketing };
