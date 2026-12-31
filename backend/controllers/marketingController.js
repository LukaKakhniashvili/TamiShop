/* მარკეტინგი: კლიენტის თანხმობა, შეთავაზებები და შეხსენებები; პანელში — კამპანიები, შაბლონები და შედეგები */
const crypto = require('crypto');
const asyncHandler = require('express-async-handler');
const Brand = require('../models/Brand');
const CampaignRecipient = require('../models/CampaignRecipient');
const CartRecovery = require('../models/CartRecovery');
const Category = require('../models/Category');
const CustomerSegment = require('../models/CustomerSegment');
const MarketingCampaign = require('../models/MarketingCampaign');
const MarketingTemplate = require('../models/MarketingTemplate');
const NotificationDelivery = require('../models/NotificationDelivery');
const Order = require('../models/Order');
const Product = require('../models/Product');
const ProductAlert = require('../models/ProductAlert');
const PromoCode = require('../models/PromoCode');
const User = require('../models/User');
const { hasPermission, staffName } = require('../middleware/auth');
const { SOLD } = require('../services/analytics/definitions');
const { parseRange, within } = require('../services/analytics/range');
const { matchesAny } = require('../services/crm/segments');
const alerts = require('../services/marketing/alerts');
const campaigns = require('../services/marketing/campaigns');
const consent = require('../services/marketing/consent');
const { externalAllowed } = require('../services/marketing/messages');
const { customerOrders, usedCode } = require('../services/pricing');
const { activeNow, isActiveNow } = require('../services/schedule');
const { storeConfig } = require('../services/storeSettings');
const { sendCsv, csvDate } = require('../utils/csv');
const { sendXlsx } = require('../utils/xlsxResponse');
const { auditDiff } = require('../utils/auditDiff');
const { cleanHtml } = require('../utils/sanitize');
const { httpError, isId, text } = require('../utils/helpers');

const languageOf = (v) => (v === 'en' ? 'en' : 'ka');
const paging = (q, limit = 20) => ({ limit: Math.min(100, Math.max(1, Number(q.limit) || limit)), page: Math.max(1, Number(q.page) || 1) });
const pages = (total, limit) => Math.max(1, Math.ceil(total / limit));

// ---------------------------------------------------------------- კლიენტი: მხოლოდ საკუთარი
const consentView = (user) => ({ consent: consent.viewConsent(user), channels: consent.CHANNELS, topics: consent.TOPICS });
const getConsent = asyncHandler(async (req, res) => res.json(consentView(req.user)));
const saveConsent = asyncHandler(async (req, res) => {
  const { consent: next } = await consent.updateConsent(req.user._id, req.body.changes, { source: 'account', language: languageOf(req.body.language) });
  res.json({ consent: next, channels: consent.CHANNELS, topics: consent.TOPICS });
});
const unsubscribe = asyncHandler(async (req, res) => res.json({ channel: await consent.unsubscribe(req.body.token) }));

const OFFER_VIEW = 'code title titleEn description descriptionEn type value minOrderTotal minQuantity maxDiscount startsAt endsAt automatic products categories brands usageLimitPerCustomer usageLimit usedCount segments customers firstOrderOnly';
/** პერსონალური შეთავაზებები: მხოლოდ ის, რაც ამ კლიენტს პირადად ან სეგმენტით ეკუთვნის. სხვა კლიენტები და სეგმენტები პასუხში არ ჩანს */
const listOffers = asyncHandler(async (req, res) => {
  if (!(await storeConfig()).features.promotions) return res.json({ items: [] });
  const all = await PromoCode.find({ kind: 'offer', ...activeNow(), $or: [{ customers: req.user._id }, { 'segments.0': { $exists: true } }] }).select(OFFER_VIEW).sort('-priority endsAt').limit(50).lean();
  const items = [];
  for (const { customers, segments, usageLimit, usedCount, usageLimitPerCustomer, firstOrderOnly, products, categories, brands, ...offer } of all) {
    const mine = customers.some((c) => String(c) === String(req.user._id)) || (await matchesAny(segments, req.user._id));
    if (!mine || (usageLimit !== null && usedCount >= usageLimit)) continue;
    const orders = customerOrders({ userId: req.user._id, email: req.user.email });
    if (usageLimitPerCustomer && (await Order.countDocuments({ $and: [usedCode(offer.code), orders] })) >= usageLimitPerCustomer) continue;
    if (firstOrderOnly && (await Order.exists(orders))) continue;
    const [p, c, b] = await Promise.all([Product.find({ _id: { $in: products || [] }, isActive: true }).select('name nameEn slug').limit(20).lean(), Category.find({ _id: { $in: categories || [] }, isActive: true }).select('name nameEn slug').lean(), Brand.find({ _id: { $in: brands || [] }, isActive: true }).select('name slug').lean()]);
    items.push({ ...offer, firstOrderOnly, products: p, categories: c, brands: b });
  }
  return res.json({ items });
});

const listAlerts = asyncHandler(async (req, res) => res.json({ items: await alerts.listAlerts(req.user._id) }));
const createAlert = asyncHandler(async (req, res) => {
  const { _id, kind, variantId, product } = await alerts.createAlert(req.user, req.body, languageOf(req.body.language));
  res.status(201).json({ _id, kind, variantId, product });
});
const deleteAlert = asyncHandler(async (req, res) => {
  await alerts.cancelAlert(req.user._id, req.params.id);
  res.json({ items: await alerts.listAlerts(req.user._id) });
});

// ---------------------------------------------------------------- პანელი: მიმოხილვა
const getOverview = asyncHandler(async (req, res) => {
  const { marketing } = await storeConfig();
  const [byConsent, active, carts, activeAlerts, offers] = await Promise.all([
    User.aggregate([{ $match: User.CUSTOMERS }, { $group: { _id: null, total: { $sum: 1 }, ...Object.fromEntries(consent.KEYS.map((k) => [k, { $sum: { $cond: [{ $eq: [`$marketingConsent.${k}.granted`, true] }, 1, 0] } }])) } }]),
    MarketingCampaign.aggregate([{ $match: { archivedAt: null } }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
    CartRecovery.aggregate([{ $group: { _id: '$status', n: { $sum: 1 }, value: { $sum: '$value' }, recovered: { $sum: '$recoveredValue' } } }]),
    ProductAlert.aggregate([{ $match: { status: 'active' } }, { $group: { _id: '$kind', n: { $sum: 1 } } }]),
    PromoCode.countDocuments({ kind: 'offer', ...activeNow() }),
  ]);
  const { _id, ...consents } = byConsent[0] || { total: 0 };
  const map = (rows) => Object.fromEntries(rows.map(({ _id: k, ...v }) => [k, v]));
  res.json({ consents, campaigns: map(active), carts: map(carts), alerts: map(activeAlerts), offers, delivery: { external: externalAllowed({ marketing }), setting: marketing.externalDelivery, server: process.env.MARKETING_DELIVERY === 'enabled', inApp: marketing.inAppEnabled, email: marketing.emailEnabled, sms: marketing.smsEnabled }, automations: { abandonedCart: marketing.abandonedCart, backInStock: marketing.backInStock, priceDrop: marketing.priceDrop } });
});

// ---------------------------------------------------------------- პერსონალური შეთავაზება (PromoCode, kind: offer)
const refs = (v) => [...new Set((Array.isArray(v) ? v : []).map((x) => String(x?._id || x)).filter(isId))].slice(0, 500);
const number = (v) => (v === '' || v === null || v === undefined ? null : Number(v));
const RULE_FIELDS = ['title', 'titleEn', 'description', 'descriptionEn', 'type', 'value', 'minOrderTotal', 'maxDiscount', 'usageLimit', 'usageLimitPerCustomer', 'isActive', 'startsAt', 'endsAt', 'automatic', 'products', 'categories', 'brands', 'minQuantity', 'firstOrderOnly', 'customers', 'segments', 'stackable', 'priority', 'combineWithBundles'];
const RULE_CLEAN = {
  ...Object.fromEntries(['automatic', 'firstOrderOnly', 'stackable'].map((f) => [f, (v) => v === true || v === 'true'])), combineWithBundles: (v) => v !== false && v !== 'false',
  ...Object.fromEntries(['products', 'categories', 'brands', 'customers', 'segments'].map((f) => [f, refs])),
  ...Object.fromEntries(['maxDiscount', 'usageLimit', 'usageLimitPerCustomer'].map((f) => [f, number])), ...Object.fromEntries(['minOrderTotal', 'minQuantity', 'priority', 'value'].map((f) => [f, (v) => number(v) ?? 0])),
};
/** კოდისა და შეთავაზების საერთო შემოწმება */
const validateRule = async (doc) => {
  for (const f of ['usageLimit', 'usageLimitPerCustomer']) if (doc[f] !== null && doc[f] !== undefined && (!Number.isInteger(doc[f]) || doc[f] < 1)) throw httpError(400, 'ლიმიტი დადებითი მთელი რიცხვი უნდა იყოს', { fields: { [f]: 'ლიმიტი დადებითი მთელი რიცხვი უნდა იყოს' } });
  if (doc.maxDiscount !== null && doc.maxDiscount !== undefined && !(doc.maxDiscount > 0)) throw httpError(400, 'მაქსიმალური ფასდაკლება დადებითი უნდა იყოს', { fields: { maxDiscount: 'მაქსიმალური ფასდაკლება დადებითი უნდა იყოს' } });
  if ((doc.kind === 'offer' || doc.automatic) && !doc.title) throw httpError(400, 'მიუთითეთ დასახელება, რომელსაც კლიენტი ნახავს', { fields: { title: 'სავალდებულოა' } });
  for (const [field, Model] of [['products', Product], ['categories', Category], ['brands', Brand], ['customers', User], ['segments', CustomerSegment]]) {
    if (doc[field]?.length && (await Model.countDocuments({ _id: { $in: doc[field] } })) !== doc[field].length) throw httpError(400, 'არჩეული ჩანაწერი ვერ მოიძებნა', { fields: { [field]: 'არჩეული ჩანაწერი ვერ მოიძებნა' } });
  }
};
const loadOffer = async (id) => {
  const offer = isId(id) ? await PromoCode.findOne({ _id: id, kind: 'offer' }) : null;
  if (!offer) throw httpError(404, 'შეთავაზება ვერ მოიძებნა');
  return offer;
};
const offerInput = (body) => Object.fromEntries(RULE_FIELDS.filter((f) => body[f] !== undefined).map((f) => [f, RULE_CLEAN[f] ? RULE_CLEAN[f](body[f]) : body[f] === '' && ['startsAt', 'endsAt'].includes(f) ? null : body[f]]));
const checkOffer = async (offer) => {
  if (!offer.customers.length && !offer.segments.length) throw httpError(400, 'აირჩიეთ კლიენტი ან სეგმენტი', { fields: { segments: 'აირჩიეთ კლიენტი ან სეგმენტი' } });
  if (offer.startsAt && offer.endsAt && offer.startsAt >= offer.endsAt) throw httpError(400, 'დასრულების თარიღი უნდა იყოს დაწყების შემდეგ');
  await validateRule(offer);
};
const listOffersAdmin = asyncHandler(async (req, res) => {
  const { limit, page } = paging(req.query);
  const filter = { kind: 'offer', ...(isId(String(req.query.customer || '')) ? { customers: req.query.customer } : {}) };
  const [items, total] = await Promise.all([PromoCode.find(filter).sort('-createdAt').skip((page - 1) * limit).limit(limit).populate('segments', 'name nameEn').populate('products', 'name nameEn image').lean(), PromoCode.countDocuments(filter)]);
  const usage = await campaigns.promoUsage(items.map((i) => i.code));
  const people = hasPermission(req, 'customers.view') ? new Map((await User.find({ _id: { $in: items.flatMap((i) => i.customers.slice(0, 200)) } }).select('firstName lastName email').lean()).map((u) => [String(u._id), u])) : null;
  res.json({ items: items.map((i) => ({ ...i, active: isActiveNow(i), customers: i.customers.map((c) => people?.get(String(c)) || { _id: c }), usage: usage.get(i.code) || { orders: 0, customers: 0, discount: 0, value: 0 } })), total, page, pages: pages(total, limit) });
});
const createOffer = asyncHandler(async (req, res) => {
  const offer = new PromoCode({ ...offerInput(req.body), kind: 'offer', code: `OF-${crypto.randomBytes(6).toString('hex').toUpperCase()}` });
  await offer.validate();
  await checkOffer(offer);
  await offer.save();
  res.locals.audit = { target: offer._id, details: offer.title };
  res.status(201).json(offer);
});
const updateOffer = asyncHandler(async (req, res) => {
  const offer = await loadOffer(req.params.id);
  const previous = offer.toObject();
  offer.set(offerInput(req.body));
  await offer.validate();
  await checkOffer(offer);
  await offer.save();
  const summary = (o) => ({ ...o, customers: o.customers.length });
  res.locals.audit = { details: offer.title, ...auditDiff(summary(previous), summary(offer.toObject()), RULE_FIELDS) };
  res.json(offer);
});
const deleteOffer = asyncHandler(async (req, res) => {
  const offer = await loadOffer(req.params.id);
  if (await Order.exists(usedCode(offer.code))) throw httpError(409, 'შეთავაზება უკვე გამოყენებულია - წაშლის ნაცვლად გამორთეთ', { code: 'OFFER_USED' });
  await offer.deleteOne();
  res.locals.audit = { details: offer.title };
  res.json({ message: 'წაიშალა' });
});

// ---------------------------------------------------------------- შაბლონები
const contentInput = (body, channel) => ({ subject: text(body.subject, 200), subjectEn: text(body.subjectEn, 200), ...Object.fromEntries(['body', 'bodyEn'].map((f) => [f, channel === 'email' ? cleanHtml(String(body[f] ?? '').slice(0, 10000)) : text(body[f], channel === 'sms' ? 300 : 1000)])) });
const channelInput = (v) => (['in_app', 'email', 'sms'].includes(v) ? v : 'in_app');
const templateInput = (body) => { const channel = channelInput(body.channel); return { name: text(body.name, 100), channel, isActive: body.isActive !== false, ...contentInput(body, channel) }; };
const loadTemplate = async (id) => {
  const template = isId(id) ? await MarketingTemplate.findById(id) : null;
  if (!template) throw httpError(404, 'შაბლონი ვერ მოიძებნა');
  return template;
};
const listTemplates = asyncHandler(async (req, res) => res.json({ items: await MarketingTemplate.find().sort('name').lean() }));
const createTemplate = asyncHandler(async (req, res) => {
  const template = await MarketingTemplate.create(templateInput(req.body));
  res.locals.audit = { target: template._id, details: template.name };
  res.status(201).json(template);
});
const updateTemplate = asyncHandler(async (req, res) => {
  const template = await loadTemplate(req.params.id);
  const previous = template.toObject();
  template.set(templateInput(req.body));
  await template.save();
  res.locals.audit = { details: template.name, ...auditDiff(previous, template.toObject(), ['name', 'channel', 'subject', 'subjectEn', 'body', 'bodyEn', 'isActive']) };
  res.json(template);
});
const deleteTemplate = asyncHandler(async (req, res) => {
  const template = await loadTemplate(req.params.id);
  await template.deleteOne();
  res.locals.audit = { details: template.name };
  res.json({ message: 'წაიშალა' });
});

// ---------------------------------------------------------------- კამპანიები
const loadCampaign = async (id) => {
  const campaign = isId(id) ? await MarketingCampaign.findById(id) : null;
  if (!campaign) throw httpError(404, 'კამპანია ვერ მოიძებნა');
  return campaign;
};
const conflict = () => httpError(409, 'კამპანიის სტატუსი ამასობაში შეიცვალა. განაახლეთ გვერდი.', { code: 'CAMPAIGN_CONFLICT' });
/** მხოლოდ მაღაზიის შიდა გზა: გარე ბმული კამპანიაში ვერ ჩაიწერება */
const internalLink = (v) => {
  const link = text(v, 300);
  if (link && !/^\/(?!\/)[^\s\\]*$/.test(link)) throw httpError(400, 'მიუთითეთ მაღაზიის შიდა მისამართი, მაგ. /shop', { fields: { link: 'მიუთითეთ მაღაზიის შიდა მისამართი, მაგ. /shop' } });
  return link;
};
const CAMPAIGN_FIELDS = ['name', 'description', 'channel', 'audience', 'segment', 'subject', 'subjectEn', 'body', 'bodyEn', 'link', 'promoCode'];
const campaignInput = async (body) => {
  const channel = channelInput(body.channel);
  const template = isId(String(body.template || '')) ? body.template : null;
  const segment = body.audience === 'segment' && isId(String(body.segment || '')) ? body.segment : null;
  const promoCode = isId(String(body.promoCode || '')) ? body.promoCode : null;
  if (body.audience === 'segment' && !(segment && (await CustomerSegment.exists({ _id: segment })))) throw httpError(400, 'აირჩიეთ სეგმენტი', { fields: { segment: 'აირჩიეთ სეგმენტი' } });
  if (promoCode && !(await PromoCode.exists({ _id: promoCode }))) throw httpError(400, 'არჩეული ჩანაწერი ვერ მოიძებნა', { fields: { promoCode: 'არჩეული ჩანაწერი ვერ მოიძებნა' } });
  return { name: text(body.name, 120), description: text(body.description, 500), channel, audience: segment ? 'segment' : 'consented', segment, template, promoCode, link: internalLink(body.link), ...contentInput(body, channel) };
};
const listCampaigns = asyncHandler(async (req, res) => {
  const { limit, page } = paging(req.query);
  const filter = { archivedAt: req.query.archived === 'true' ? { $ne: null } : null, ...(MarketingCampaign.CAMPAIGN_STATUSES.includes(req.query.status) ? { status: req.query.status } : {}) };
  const [items, total] = await Promise.all([MarketingCampaign.find(filter).select('-body -bodyEn -history').sort('-createdAt').skip((page - 1) * limit).limit(limit).populate('segment', 'name nameEn').lean(), MarketingCampaign.countDocuments(filter)]);
  const sent = new Map((await NotificationDelivery.aggregate([{ $match: { campaign: { $in: items.map((i) => i._id) }, status: { $in: ['sent', 'captured'] } } }, { $group: { _id: '$campaign', n: { $sum: 1 } } }])).map((s) => [String(s._id), s.n]));
  res.json({ items: items.map((i) => ({ ...i, accepted: sent.get(String(i._id)) || 0 })), total, page, pages: pages(total, limit) });
});
const getCampaign = asyncHandler(async (req, res) => {
  const campaign = await loadCampaign(req.params.id);
  const [stats, segment] = await Promise.all([campaigns.campaignStats(campaign), campaign.segment ? CustomerSegment.findById(campaign.segment).select('name nameEn').lean() : null]);
  res.json({ ...campaign.toObject(), segmentName: segment, stats });
});
const createCampaign = asyncHandler(async (req, res) => {
  const campaign = await MarketingCampaign.create({ ...(await campaignInput(req.body)), createdBy: { staff: req.staff._id, name: staffName(req.staff) }, history: [{ status: 'draft', name: staffName(req.staff) }] });
  res.locals.audit = { target: campaign._id, details: campaign.name };
  res.status(201).json(campaign);
});
/** დაწყებული კამპანიის ტექსტი და აუდიტორია აღარ იცვლება */
const updateCampaign = asyncHandler(async (req, res) => {
  const before = (await loadCampaign(req.params.id)).toObject();
  const next = await campaignInput(req.body);
  if (!next.name) throw httpError(400, 'დასახელება სავალდებულოა', { fields: { name: 'დასახელება სავალდებულოა' } });
  const saved = await MarketingCampaign.findOneAndUpdate({ _id: before._id, status: 'draft', revision: Number(req.body.revision) || 0 }, { $set: next, $inc: { revision: 1 } }, { returnDocument: 'after', runValidators: true }).lean();
  if (!saved) throw conflict();
  res.locals.audit = { details: saved.name, ...auditDiff(before, saved, CAMPAIGN_FIELDS) };
  res.json(saved);
});
const previewCampaign = asyncHandler(async (req, res) => {
  res.locals.audit = false;
  res.json(await campaigns.previewAudience(await loadCampaign(req.params.id)));
});
const audienceOk = async (campaign, expected) => {
  if (!campaign.body || (campaign.channel !== 'sms' && !campaign.subject)) throw httpError(400, 'ქართული სათაური და ტექსტი სავალდებულოა', { code: 'TEMPLATE_EMPTY' });
  const preview = await campaigns.previewAudience(campaign);
  if (preview.issue) throw httpError(409, 'ამ არხით მარკეტინგული გაგზავნა გამორთულია', { code: preview.issue });
  if (!preview.eligible) throw httpError(409, 'თანხმობის მქონე მიმღები ვერ მოიძებნა', { code: 'AUDIENCE_EMPTY' });
  if (Number(expected) !== preview.eligible) throw httpError(409, 'მიმღებების რაოდენობა შეიცვალა - გადახედეთ თავიდან', { code: 'PREVIEW_CHANGED', ...preview });
  return preview;
};
/** @param {string[]} from საიდან @param {string} to სად */
const step = (from, to, prepare = async () => ({})) => asyncHandler(async (req, res) => {
  const campaign = await loadCampaign(req.params.id);
  if (!from.includes(campaign.status)) throw conflict();
  const target = typeof to === 'function' ? to(campaign) : to;
  const saved = await campaigns.move(campaign._id, from, target, staffName(req.staff), await prepare(campaign, req));
  if (!saved) throw conflict();
  if (target === 'cancelled') await campaigns.stopDeliveries(campaign._id);
  if (target === 'processing') campaigns.dispatch().catch((err) => console.error('[marketing]', err.message));
  res.locals.audit = { details: campaign.name, previous: campaign.status, next: target };
  res.json(saved);
});
// body: { expected } — გადახედვაში ნანახი მიმღებების რაოდენობა
const sendCampaign = step(['draft'], 'processing', async (campaign, req) => ({ eligible: (await audienceOk(campaign, req.body.expected)).eligible, startedAt: new Date() }));
const scheduleCampaign = step(['draft'], 'scheduled', async (campaign, req) => {
  const at = new Date(req.body.scheduledAt);
  if (Number.isNaN(at.getTime()) || at <= new Date()) throw httpError(400, 'მიუთითეთ მომავალი დრო', { fields: { scheduledAt: 'მიუთითეთ მომავალი დრო' } });
  return { eligible: (await audienceOk(campaign, req.body.expected)).eligible, scheduledAt: at };
});
const pauseCampaign = step(['scheduled', 'processing'], 'paused');
const resumeCampaign = step(['paused'], (c) => (c.startedAt ? 'processing' : 'scheduled'));
const cancelCampaign = step(['scheduled', 'processing', 'paused'], 'cancelled');
const archiveCampaign = asyncHandler(async (req, res) => {
  const campaign = await MarketingCampaign.findOneAndUpdate({ _id: (await loadCampaign(req.params.id))._id, status: { $in: ['draft', 'completed', 'cancelled', 'failed'] } }, { $set: { archivedAt: req.body.archived === false ? null : new Date() } }, { returnDocument: 'after' });
  if (!campaign) throw conflict();
  res.locals.audit = { details: campaign.name };
  res.json(campaign);
});
const deleteCampaign = asyncHandler(async (req, res) => {
  const campaign = await loadCampaign(req.params.id);
  if (campaign.status !== 'draft') throw httpError(409, 'იშლება მხოლოდ მონახაზი - დანარჩენი გადაიტანეთ არქივში', { code: 'CAMPAIGN_CONFLICT' });
  await MarketingCampaign.deleteOne({ _id: campaign._id, status: 'draft' });
  res.locals.audit = { details: campaign.name };
  res.json({ message: 'წაიშალა' });
});
const listRecipients = asyncHandler(async (req, res) => {
  const campaign = await loadCampaign(req.params.id);
  const { limit, page } = paging(req.query);
  const filter = { campaign: campaign._id };
  const [rows, total] = await Promise.all([CampaignRecipient.find(filter).sort('_id').skip((page - 1) * limit).limit(limit).populate('user', 'firstName lastName email').lean(), CampaignRecipient.countDocuments(filter)]);
  const results = new Map((await NotificationDelivery.find({ campaign: campaign._id, user: { $in: rows.map((r) => r.user?._id) } }).select('user status error sentAt').lean()).map((d) => [String(d.user), d]));
  res.json({ items: rows.map((r) => ({ user: r.user, status: results.get(String(r.user?._id))?.status || r.status, reason: results.get(String(r.user?._id))?.error || r.reason, sentAt: results.get(String(r.user?._id))?.sentAt || null })), total, page, pages: pages(total, limit) });
});

// ---------------------------------------------------------------- მიტოვებული კალათები და შეხსენებები
const listCarts = asyncHandler(async (req, res) => {
  const { limit, page } = paging(req.query);
  const filter = ['open', 'recovered', 'removed', 'resumed', 'expired'].includes(req.query.status) ? { status: req.query.status } : {};
  const named = hasPermission(req, 'customers.view');
  const [items, total, summary] = await Promise.all([
    CartRecovery.find(filter).sort('-createdAt').skip((page - 1) * limit).limit(limit).populate('user', named ? 'firstName lastName email marketingConsent lastActiveAt' : 'marketingConsent lastActiveAt').lean(),
    CartRecovery.countDocuments(filter),
    CartRecovery.aggregate([{ $group: { _id: '$status', count: { $sum: 1 }, value: { $sum: '$value' }, recovered: { $sum: '$recoveredValue' }, reminded: { $sum: { $cond: [{ $gt: ['$reminders', 0] }, 1, 0] } } } }]),
  ]);
  const all = summary.reduce((s, x) => s + x.count, 0);
  const recovered = summary.find((s) => s._id === 'recovered');
  res.json({ items: items.map(({ user, ...i }) => ({ ...i, customer: user ? { _id: user._id, ...(named ? { firstName: user.firstName, lastName: user.lastName, email: user.email } : {}), lastActiveAt: user.lastActiveAt || null, consent: consent.granted(user, 'promotional') } : null })), total, page, pages: pages(total, limit), summary: { total: all, open: summary.find((s) => s._id === 'open')?.count || 0, openValue: summary.find((s) => s._id === 'open')?.value || 0, recovered: recovered?.count || 0, recoveredValue: recovered?.recovered || 0, recoveredAfterReminder: recovered?.reminded || 0, rate: all ? Math.round(((recovered?.count || 0) / all) * 1000) / 10 : null } });
});
const listAlertsAdmin = asyncHandler(async (req, res) => {
  const { limit, page } = paging(req.query);
  const rows = await ProductAlert.aggregate([
    { $match: { status: { $in: ['active', 'triggered'] } } },
    { $group: { _id: { product: '$product', variantId: '$variantId', kind: '$kind' }, active: { $sum: { $cond: [{ $eq: ['$status', 'active'] }, 1, 0] } }, triggered: { $sum: { $cond: [{ $eq: ['$status', 'triggered'] }, 1, 0] } } } },
    { $sort: { active: -1, triggered: -1, _id: 1 } }, { $facet: { total: [{ $count: 'n' }], items: [{ $skip: (page - 1) * limit }, { $limit: limit }, { $lookup: { from: 'products', localField: '_id.product', foreignField: '_id', as: 'p', pipeline: [{ $project: { name: 1, nameEn: 1, sku: 1, price: 1, inStock: 1 } }] } }] } },
  ]);
  const total = rows[0].total[0]?.n || 0;
  res.json({ items: rows[0].items.map(({ _id, p, ...x }) => ({ ..._id, ...x, item: p[0] || null })), total, page, pages: pages(total, limit) });
});

// ---------------------------------------------------------------- შედეგების ანგარიში
const reportRows = async (query) => {
  const range = parseRange(query);
  const list = await MarketingCampaign.find({ startedAt: within(range) }).sort('-startedAt').limit(500).lean();
  const rows = [];
  for (const c of list) {
    const s = await campaigns.campaignStats(c);
    rows.push({ _id: c._id, name: c.name, channel: c.channel, status: c.status, startedAt: c.startedAt, eligible: s.eligible, skipped: s.skipped, accepted: s.accepted, failed: s.failed, redeemed: s.redeemed, conversions: s.conversions.customers, orders: s.conversions.orders, value: s.conversions.value });
  }
  return { range, rows };
};
const getReport = asyncHandler(async (req, res) => {
  const { range, rows } = await reportRows(req.query);
  const codes = await Order.aggregate([{ $match: { ...SOLD, createdAt: within(range), 'discounts.promo': { $gt: 0 } } }, { $group: { _id: null, orders: { $sum: 1 }, discount: { $sum: '$discounts.promo' }, value: { $sum: '$totalPrice' } } }]);
  const { orders = 0, discount = 0, value = 0 } = codes[0] || {};
  res.json({ range: range.view, items: rows, promotions: { orders, discount: Math.round(discount * 100) / 100, value: Math.round(value * 100) / 100 }, attributionDays: (await storeConfig()).marketing.attributionDays });
});
const REPORT_COLUMNS = [['კამპანია', 'Campaign', 'name'], ['არხი', 'Channel', 'channel'], ['სტატუსი', 'Status', 'status'], ['დაწყება', 'Started', (r) => csvDate(r.startedAt)], ['აუდიტორია', 'Eligible', 'eligible'], ['გამოტოვებული', 'Skipped', 'skipped'], ['მიღებული', 'Accepted', 'accepted'], ['წარუმატებელი', 'Failed', 'failed'], ['გამოყენებული კოდი', 'Redeemed', 'redeemed'], ['მყიდველები', 'Converted customers', 'conversions'], ['შეკვეთები', 'Orders', 'orders'], ['თანხა', 'Value', 'value']];
const exportReport = asyncHandler(async (req, res) => {
  const { range, rows } = await reportRows(req.query);
  const columns = REPORT_COLUMNS.map(([ka, en, get]) => [req.query.lang === 'en' ? en : ka, typeof get === 'string' ? (r) => r[get] ?? '' : get]);
  const name = `arigato_marketing_${range.view.from}_${range.view.to}`;
  res.locals.audit = { target: 'marketing', details: `${range.view.from} - ${range.view.to}` };
  if (req.query.format === 'xlsx') return sendXlsx(res, { name, columns, rows });
  let i = 0;
  return sendCsv(res, { name, columns, cursor: { next: async () => rows[i++] || null, close: async () => {} } });
});

module.exports = {
  getConsent, saveConsent, unsubscribe, listOffers, listAlerts, createAlert, deleteAlert,
  getOverview, listOffersAdmin, createOffer, updateOffer, deleteOffer, listTemplates, createTemplate, updateTemplate, deleteTemplate,
  listCampaigns, getCampaign, createCampaign, updateCampaign, previewCampaign, sendCampaign, scheduleCampaign, pauseCampaign, resumeCampaign, cancelCampaign, archiveCampaign, deleteCampaign, listRecipients,
  listCarts, listAlertsAdmin, getReport, exportReport, RULE_FIELDS, RULE_CLEAN, validateRule,
};
