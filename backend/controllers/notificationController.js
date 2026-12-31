const asyncHandler = require('express-async-handler');
const Notification = require('../models/Notification');
const NotificationDelivery = require('../models/NotificationDelivery');
const NotificationTemplate = require('../models/NotificationTemplate');
const { CUSTOMER_EVENTS, STAFF_EVENTS, PROTECTED_TEMPLATES, PLACEHOLDERS, CHANNELS, eventLabel } = require('../constants/notifications');
const { staffName } = require('../middleware/auth');
const { noticeEmail } = require('../services/email/orderEmail');
const { getSmsProvider } = require('../services/sms');
const { listLegacy } = require('../services/notifications/legacy');
const { storeConfig } = require('../services/storeSettings');
const { MAX_MANUAL_RETRIES, retryDelivery } = require('../services/notifications/outbox');
const { FIELDS, cleanTemplate, effectiveTemplate, localized, render, sampleValues } = require('../services/notifications/templates');
const { clientUrl } = require('../services/links');
const { auditDiff } = require('../utils/auditDiff');
const { escapeRegex, httpError, isId, text } = require('../utils/helpers');

const paging = (q, limit = 20) => ({ limit: Math.min(100, Math.max(1, Number(q.limit) || limit)), page: Math.max(1, Number(q.page) || 1) });
const PUBLIC = 'event severity title titleEn body bodyEn link readAt createdAt';

// ---------------------------------------------------------------- კლიენტი: მხოლოდ საკუთარი
const mine = (req) => ({ audience: 'customer', user: req.user._id });
const listMine = asyncHandler(async (req, res) => {
  const { limit, page } = paging(req.query);
  // წინა ვერსიის შეტყობინებები: მხოლოდ წასაკითხად, ცალკე სიით
  if (req.query.archive === 'true') {
    const archive = await listLegacy(req.user._id, { page, limit });
    return res.json({ ...archive, unread: await Notification.countDocuments({ ...mine(req), readAt: null }), page, pages: Math.max(1, Math.ceil(archive.total / limit)) });
  }
  const filter = { ...mine(req), ...(req.query.unread === 'true' ? { readAt: null } : {}) };
  const [items, total, unread, legacy] = await Promise.all([Notification.find(filter).select(PUBLIC).sort('-createdAt').skip((page - 1) * limit).limit(limit).lean(), Notification.countDocuments(filter), Notification.countDocuments({ ...mine(req), readAt: null }), listLegacy(req.user._id, { limit: 1 })]);
  return res.json({ items, total, unread, page, pages: Math.max(1, Math.ceil(total / limit)), archived: legacy.total });
});
const countMine = asyncHandler(async (req, res) => res.json({ unread: await Notification.countDocuments({ ...mine(req), readAt: null }) }));
const readMine = asyncHandler(async (req, res) => {
  const result = isId(req.params.id) ? await Notification.updateOne({ _id: req.params.id, ...mine(req) }, { $set: { readAt: new Date() } }) : { matchedCount: 0 };
  if (!result.matchedCount) throw httpError(404, 'შეტყობინება ვერ მოიძებნა');
  res.json({ unread: await Notification.countDocuments({ ...mine(req), readAt: null }) });
});
const readAllMine = asyncHandler(async (req, res) => {
  await Notification.updateMany({ ...mine(req), readAt: null }, { $set: { readAt: new Date() } });
  res.json({ unread: 0 });
});

// ---------------------------------------------------------------- თანამშრომელი: მხოლოდ ის, რისი ნახვის უფლებაც აქვს
const STAFF_PERMISSIONS = [...new Set(Object.values(STAFF_EVENTS).map((e) => e.permission))];
const visible = (req) => ({ audience: 'staff', permission: { $in: STAFF_PERMISSIONS.filter((p) => req.access.permissions.has(p)) } });
const listStaff = asyncHandler(async (req, res) => {
  const { limit, page } = paging(req.query);
  const unreadFilter = { ...visible(req), readBy: { $ne: req.staff._id } };
  const filter = req.query.unread === 'true' ? unreadFilter : visible(req);
  const [items, total, unread] = await Promise.all([Notification.find(filter).select(`${PUBLIC} readBy`).sort('-createdAt').skip((page - 1) * limit).limit(limit).lean(), Notification.countDocuments(filter), Notification.countDocuments(unreadFilter)]);
  res.json({ items: items.map(({ readBy, readAt, ...n }) => ({ ...n, read: (readBy || []).some((id) => String(id) === String(req.staff._id)) })), total, unread, page, pages: Math.max(1, Math.ceil(total / limit)) });
});
const readStaff = asyncHandler(async (req, res) => {
  const { id } = req.body;
  if (id !== undefined && !isId(id)) throw httpError(404, 'შეტყობინება ვერ მოიძებნა');
  await Notification.updateMany({ ...visible(req), ...(id ? { _id: id } : {}) }, { $addToSet: { readBy: req.staff._id } });
  res.locals.audit = false;
  res.json({ unread: await Notification.countDocuments({ ...visible(req), readBy: { $ne: req.staff._id } }) });
});

// ---------------------------------------------------------------- შაბლონები
const listTemplates = asyncHandler(async (req, res) => {
  const stored = new Map((await NotificationTemplate.find().select('-history').lean()).map((t) => [`${t.event}/${t.channel}`, t]));
  res.json({
    channels: CHANNELS,
    smsAvailable: Boolean(getSmsProvider()),
    events: Object.entries(CUSTOMER_EVENTS).map(([event, d]) => ({
      event, ka: d.ka, en: d.en, category: d.category,
      channels: Object.keys(d.channels).map((channel) => {
        const t = stored.get(`${event}/${channel}`);
        return { channel, isActive: t ? t.isActive : true, version: t?.version || 0, updatedAt: t?.updatedAt, updatedBy: t?.updatedBy?.name };
      }),
    })),
    protected: PROTECTED_TEMPLATES,
  });
});
const keyOf = (req) => ({ event: String(req.query.event ?? req.body?.event ?? ''), channel: String(req.query.channel ?? req.body?.channel ?? '') });
const describe = (event, t) => ({ ...t, ...{ history: (t.history || []).slice().reverse() }, placeholders: CUSTOMER_EVENTS[event].placeholders.map((name) => ({ name, ...PLACEHOLDERS[name] })), eventKa: CUSTOMER_EVENTS[event].ka, eventEn: CUSTOMER_EVENTS[event].en, defaults: CUSTOMER_EVENTS[event].channels[t.channel] });
const getTemplate = asyncHandler(async (req, res) => {
  const { event, channel } = keyOf(req);
  res.json(describe(event, await effectiveTemplate(event, channel)));
});
/** version — რომელ ვერსიას ხედავდა რედაქტორი; პარალელური ცვლილება 409-ს აბრუნებს */
const saveTemplate = async (req, res, event, channel, next) => {
  const current = await effectiveTemplate(event, channel);
  const conflict = () => httpError(409, 'შაბლონი ამასობაში შეიცვალა. განაახლეთ და სცადეთ თავიდან.', { code: 'TEMPLATE_CONFLICT', version: current.version });
  if (req.body.version !== undefined && Number(req.body.version) !== current.version) throw conflict();
  const by = { staff: req.staff._id, name: staffName(req.staff) };
  const past = { version: current.version, ...Object.fromEntries(FIELDS.map((f) => [f, current[f] || ''])), isActive: current.isActive, at: new Date(), name: current.updatedBy?.name || '' };
  let saved;
  try {
    saved = await NotificationTemplate.findOneAndUpdate(
      { event, channel, ...(current.isDefault ? { version: { $exists: false } } : { version: current.version }) },
      { $set: { ...next, version: current.version + 1, updatedBy: by }, $push: { history: { $each: [past], $slice: -20 } } },
      { upsert: current.isDefault, returnDocument: 'after', runValidators: true }
    ).lean();
  } catch (err) {
    if (err.code === 11000) throw conflict();
    throw err;
  }
  if (!saved) throw conflict();
  res.locals.audit = { target: `${event}/${channel}`, details: `${CUSTOMER_EVENTS[event].ka}, ვერსია ${saved.version}`, ...auditDiff(current, saved, [...FIELDS, 'isActive']) };
  res.json(describe(event, saved));
};
// @route PUT /api/notification-template-update  body: { event, channel, subject, subjectEn, body, bodyEn, isActive, version }
const updateTemplate = asyncHandler(async (req, res) => {
  const { event, channel } = keyOf(req);
  const next = cleanTemplate(event, channel, req.body);
  await saveTemplate(req, res, event, channel, { ...next, isActive: req.body.isActive !== false });
});
const resetTemplate = asyncHandler(async (req, res) => {
  const { event, channel } = keyOf(req);
  await effectiveTemplate(event, channel); // უცნობი — 404
  await saveTemplate(req, res, event, channel, { ...CUSTOMER_EVENTS[event].channels[channel], isActive: true });
});
// @route POST /api/notification-template-preview — შეუნახავი ტექსტი ნიმუშის მონაცემებით; არაფერი იგზავნება
const previewTemplate = asyncHandler(async (req, res) => {
  const { event, channel } = keyOf(req);
  const draft = cleanTemplate(event, channel, req.body);
  const language = req.body.language === 'en' ? 'en' : 'ka';
  const values = sampleValues(language);
  const subject = render(localized(draft, language, 'subject'), values);
  const body = render(localized(draft, language, 'body'), values, { html: channel === 'email' });
  res.locals.audit = false;
  res.json({ subject, body, html: channel === 'email' ? noticeEmail({ subject, bodyHtml: body, url: clientUrl(), language, storeName: values.storeName }).html : undefined });
});

// ---------------------------------------------------------------- გაგზავნის ისტორია
const listDeliveries = asyncHandler(async (req, res) => {
  const { limit, page } = paging(req.query);
  const { status, channel, event, search, category } = req.query;
  const { maxAttempts } = (await storeConfig()).communications;
  const filter = { ...(['transactional', 'marketing'].includes(category) ? { category: category === 'marketing' ? category : { $ne: 'marketing' } } : {}), ...(status ? { status: String(status) } : {}), ...(channel ? { channel: String(channel) } : {}), ...(event ? { event: String(event) } : {}), ...(search ? { $or: ['orderNumber', 'returnNumber'].map((f) => ({ [f]: { $regex: escapeRegex(text(search, 60)), $options: 'i' } })) } : {}) };
  const [items, total] = await Promise.all([NotificationDelivery.find(filter).select('-key -data -user -lockedUntil').sort('-createdAt').skip((page - 1) * limit).limit(limit).lean(), NotificationDelivery.countDocuments(filter)]);
  res.json({ items: items.map((d) => ({ ...d, eventKa: eventLabel(d.event).ka, eventEn: eventLabel(d.event).en, canRetry: d.status === 'failed' && (d.manualRetries || 0) < MAX_MANUAL_RETRIES })), total, page, pages: Math.max(1, Math.ceil(total / limit)), maxAttempts });
});
const retry = asyncHandler(async (req, res) => {
  const updated = isId(req.params.id) ? await retryDelivery(req.params.id) : null;
  if (!updated) throw httpError(409, 'ხელახლა იგზავნება მხოლოდ წარუმატებელი შეტყობინება', { code: 'DELIVERY_NOT_FAILED' });
  res.json({ status: updated.status });
});

module.exports = { listMine, countMine, readMine, readAllMine, STAFF_PERMISSIONS, listStaff, readStaff, listTemplates, getTemplate, updateTemplate, resetTemplate, previewTemplate, listDeliveries, retry };
