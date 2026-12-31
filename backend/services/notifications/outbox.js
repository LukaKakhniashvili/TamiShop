const Notification = require('../../models/Notification');
const NotificationDelivery = require('../../models/NotificationDelivery');
const NotificationEvent = require('../../models/NotificationEvent');
const Order = require('../../models/Order');
const ReturnRequest = require('../../models/ReturnRequest');
const User = require('../../models/User');
const { BRAND_NAME } = require('../../constants/brand');
const { CUSTOMER_EVENTS, STAFF_EVENTS, STAFF_MIRROR, eventLabel } = require('../../constants/notifications');
const { fulfillmentOf, FULFILLMENT_LABELS, FULFILLMENT_LABELS_EN } = require('../../constants/orderStatus');
const { sendEmail } = require('../email/mailer');
const { orderEmail, noticeEmail } = require('../email/orderEmail');
const { getSmsProvider } = require('../sms');
const { storeConfig } = require('../storeSettings');
const { orderUrl, clientUrl } = require('../links');
const { effectiveTemplate, localized, render } = require('./templates');

/*
 * მოვლენა → შეტყობინებები.
 *
 *   emit(session)          მოვლენა ბაზაში, ბიზნესტრანზაქციასთან ერთად
 *   processOutbox()        მოვლენა → აპლიკაციის შეტყობინება + გასაგზავნი წერილი/SMS → გაგზავნა
 *
 * თითო ჩანაწერს ერთი დამმუშავებელი იღებს (lockedUntil). გაგზავნის შეცდომა მხოლოდ გაგზავნას ეხება და ექსპონენციალური დაყოვნებით
 * მეორდება; რაოდენობა და საწყისი დაყოვნება პარამეტრებშია (communications). პროცესი რომ გაჩერდეს, დარჩენილს შემდეგი გაშვება აგრძელებს.
 *
 * პროვაიდერის ლიმიტი (RATE_LIMITED) მცდელობად არ ითვლება: არხი ჩერდება და ჩანაწერი მოგვიანებით ბრუნდება რიგში.
 * უსაფრთხოების კოდები ამ რიგში არასდროს ხვდება, ამიტომ ვადაგასული კოდი ხელახლა ვერ გაიგზავნება.
 */
const EVENT_ATTEMPTS = 5;
const MAX_MANUAL_RETRIES = 5;
const MAX_BACKOFF_MINUTES = 6 * 60;
const MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000; // ლიმიტის გამო უსასრულოდ არ ელოდება
const LOCK_MS = 2 * 60 * 1000;
const LIMITED = { EMAIL_RATE_LIMITED: 60 * 1000, EMAIL_QUOTA_EXCEEDED: 60 * 60 * 1000 };
// განმეორება შედეგს ვერ შეცვლის
const PERMANENT = ['EMAIL_RECIPIENT_INVALID', 'EMAIL_RECIPIENT_RESTRICTED', 'EMAIL_NOT_CONFIGURED', 'EMAIL_AUTH_FAILED', 'EMAIL_SENDER_REJECTED', 'EMAIL_DOMAIN_NOT_VERIFIED', 'RECIPIENT_MISSING', 'SMS_NOT_CONFIGURED'];

const formatMoney = (n) => `${Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₾`;
const maskEmail = (v) => { const [name, domain] = String(v).split('@'); return domain ? `${name.slice(0, 1)}***@${domain}` : ''; };
const maskPhone = (v) => (v ? `***${String(v).slice(-3)}` : '');

/**
 * მოვლენის ჩაწერა. key — ერთი ბიზნესმოვლენის მუდმივი გასაღები; განმეორება ჩუმად იგნორირდება.
 * session-ით მოვლენა მხოლოდ ტრანზაქციის წარმატებისას რჩება; გამომძახებელმა commit-ის შემდეგ kick() უნდა გამოიძახოს.
 */
const emit = async (event, { key, user, order, returnRequest, data = {} }, session) => {
  if (!CUSTOMER_EVENTS[event] && !STAFF_EVENTS[event]) throw new Error(`უცნობი მოვლენა: ${event}`);
  // upsert: დუბლიკატის შეცდომა ტრანზაქციას არ აუქმებს
  await NotificationEvent.updateOne({ key }, { $setOnInsert: { key, event, user, order, returnRequest, data, status: 'pending', attempts: 0, nextAttemptAt: new Date() } }, { upsert: true, session });
};

const storeName = async () => (await storeConfig()).general?.name || BRAND_NAME;

/** ცვლადების მნიშვნელობები ერთ ენაზე; შეკვეთის თანხა და სახელები მისი ასლიდან */
const valuesFor = async ({ order, returnRequest, user, data }, language) => {
  const en = language === 'en';
  const pickup = order?.delivery?.pickup;
  return {
    storeName: await storeName(),
    customerName: order?.customerInfo?.firstName || user?.firstName || '',
    orderNumber: order?.orderNumber || returnRequest?.orderNumber || '',
    orderTotal: order ? formatMoney(order.totalPrice) : '',
    deliveryStatus: order ? (en ? FULFILLMENT_LABELS_EN : FULFILLMENT_LABELS)[fulfillmentOf(order)] : '',
    trackingNumber: order?.fulfillment?.trackingNumber || '',
    pickupLocation: pickup ? [en && pickup.nameEn ? pickup.nameEn : pickup.name, en && pickup.addressEn ? pickup.addressEn : pickup.address].filter(Boolean).join(', ') : '',
    returnNumber: returnRequest?.number || '',
    refundAmount: data?.refundAmount ? formatMoney(data.refundAmount) : '',
  };
};

const loadContext = async (record) => {
  const [order, returnRequest] = await Promise.all([record.order ? Order.findById(record.order).lean() : null, record.returnRequest ? ReturnRequest.findById(record.returnRequest).lean() : null]);
  const userId = record.user || order?.user || returnRequest?.user;
  const user = userId ? await User.findById(userId).select('firstName email phone notificationPreferences isActive').lean() : null;
  return { order, returnRequest, user, data: record.data || {} };
};

const insertOnce = (Model, doc) => Model.updateOne({ key: doc.key }, { $setOnInsert: doc }, { upsert: true, timestamps: Model !== Notification });

const linkOf = (record, context) =>
  record.returnRequest ? { type: 'return', id: String(record.returnRequest) } : record.order ? { type: 'order', id: String(record.order) } : { type: 'account', id: String(context.user?._id || '') };

const notifyStaff = async (name, { key, values = {}, link }) => {
  const definition = STAFF_EVENTS[name];
  const vars = (s) => render(s, values);
  await insertOnce(Notification, { key: `${key}:staff`, audience: 'staff', permission: definition.permission, severity: definition.severity, event: name, title: vars(definition.title), titleEn: vars(definition.titleEn), body: '', bodyEn: '', link, readBy: [], readAt: null, createdAt: new Date() });
};

const fanOut = async (record) => {
  const context = await loadContext(record);
  const link = record.data?.link || linkOf(record, context);
  if (STAFF_EVENTS[record.event]) return notifyStaff(record.event, { key: record.key, values: record.data, link });

  const definition = CUSTOMER_EVENTS[record.event];
  const settings = await storeConfig();
  const { user, order } = context;
  if (user && settings.features.notifications) {
    const template = await effectiveTemplate(record.event, 'in_app');
    if (template.isActive) {
      const [ka, en] = await Promise.all([valuesFor(context, 'ka'), valuesFor(context, 'en')]);
      await insertOnce(Notification, {
        key: `${record.key}:customer`, audience: 'customer', user: user._id, event: record.event, severity: 'info', link, readAt: null, createdAt: new Date(),
        title: render(template.subject, ka), titleEn: render(template.subjectEn, en), body: render(template.body, ka), bodyEn: render(template.bodyEn, en),
      });
    }
  }

  // ელ. ფოსტა: აუცილებელი ყოველთვის, სტატუსის განახლება — თუ კლიენტს გამორთული არ აქვს
  const optedOut = definition.category === 'updates' && user?.notificationPreferences?.orderUpdates === false;
  const language = order?.language || context.data.language || 'ka';
  const base = { event: record.event, language, user: user?._id, order: order?._id, orderNumber: order?.orderNumber || '', returnRequest: record.returnRequest, returnNumber: context.returnRequest?.number || '', data: record.data || {}, attempts: 0, error: '', templateVersion: 0, nextAttemptAt: new Date() };
  const email = order?.customerInfo?.email || user?.email;
  if (email && !optedOut && !record.data?.inAppOnly && (await effectiveTemplate(record.event, 'email')).isActive) await insertOnce(NotificationDelivery, { ...base, key: record.key, channel: 'email', recipient: maskEmail(email), status: 'queued' });
  const phone = order?.customerInfo?.phone || user?.phone;
  // SMS მხოლოდ მაშინ, როცა პროვაიდერი არსებობს და კლიენტმა ჩართო
  if (phone && definition.channels.sms && getSmsProvider() && user?.notificationPreferences?.sms && (await effectiveTemplate(record.event, 'sms')).isActive) {
    await insertOnce(NotificationDelivery, { ...base, key: `${record.key}/sms`, channel: 'sms', recipient: maskPhone(phone), status: 'queued' });
  }
  const mirror = STAFF_MIRROR[record.event];
  if (mirror) await notifyStaff(mirror, { key: record.key, values: await valuesFor(context, 'ka'), link });
  return undefined;
};

const EMAIL_TYPES = { 'order.confirmed': 'order_confirmation' };
const send = async (delivery) => {
  if (delivery.category === 'marketing') return require('../marketing/messages').sendMarketing(delivery);
  const context = await loadContext(delivery);
  const { language } = delivery;
  const template = await effectiveTemplate(delivery.event, delivery.channel);
  const values = await valuesFor(context, language);
  const fill = (field, html) => render(localized(template, language, field), values, { html });
  const to = delivery.channel === 'email' ? context.order?.customerInfo?.email || context.user?.email : context.order?.customerInfo?.phone || context.user?.phone;
  if (!to) return { error: 'RECIPIENT_MISSING', version: template.version };
  if (delivery.channel === 'sms') {
    const provider = getSmsProvider();
    if (!provider) return { error: 'SMS_NOT_CONFIGURED', version: template.version };
    await provider.send({ to, text: fill('body') });
    return { status: provider.isTest ? 'captured' : 'sent', version: template.version };
  }
  const subject = fill('subject');
  const bodyHtml = fill('body', true);
  const url = context.returnRequest && !delivery.event.startsWith('order.') ? `${clientUrl()}/profile?tab=returns&id=${context.returnRequest._id}` : context.order ? orderUrl(context.order) : `${clientUrl()}/profile`;
  const content = delivery.event === 'order.confirmed' ? orderEmail({ order: context.order, subject, bodyHtml, url, language, storeName: values.storeName }) : noticeEmail({ subject, bodyHtml, url, language, storeName: values.storeName });
  const type = EMAIL_TYPES[delivery.event] || (delivery.event.startsWith('order.') ? 'order_status' : delivery.event.replace('.', '_'));
  const result = await sendEmail({ type, to, idempotencyKey: delivery.key, ...content });
  return { status: result.sent ? 'sent' : result.mock ? 'captured' : null, error: result.error, version: template.version };
};

const claim = (Model, filter) =>
  Model.findOneAndUpdate(
    { ...filter, nextAttemptAt: { $lte: new Date() }, $or: [{ lockedUntil: null }, { lockedUntil: { $lt: new Date() } }] },
    { $set: { lockedUntil: new Date(Date.now() + LOCK_MS), ...(Model === NotificationDelivery ? { lastAttemptAt: new Date(), status: 'processing' } : {}) }, $inc: { attempts: 1 } },
    { sort: { nextAttemptAt: 1 }, returnDocument: 'after' }
  ).lean();
/** 1, 4, 16, 64 ... წუთი (საწყისი × 4ⁿ) და შემთხვევითი დანამატი, რომ ერთად ჩავარდნილები ერთად არ დაბრუნდნენ */
const retryAt = (attempts, base = 1) => new Date(Date.now() + Math.min(base * 4 ** (attempts - 1), MAX_BACKOFF_MINUTES) * 60 * 1000 * (1 + Math.random() * 0.2));

const pausedUntil = new Map(); // არხი → დრო, რომლამდეც პროვაიდერს არ ვაწუხებთ

const deliverOne = async (delivery) => {
  let result;
  try {
    result = await send(delivery);
  } catch (err) {
    console.error('[notifications] delivery failed:', delivery.event, delivery.channel, err.name);
    result = { error: delivery.channel === 'sms' ? 'SMS_PROVIDER_ERROR' : 'NOTIFICATION_ERROR' };
  }
  const { status, error = '', version = 0 } = result;
  const { maxAttempts, backoffMinutes } = (await storeConfig()).communications;
  const unlock = { $unset: { lockedUntil: 1 } };
  if (result.skip) {
    // შეჩერებული კამპანია რიგში რჩება; სხვა მიზეზი საბოლოოა
    const set = result.hold ? { status: 'queued', error: result.skip, nextAttemptAt: new Date(Date.now() + 10 * 60 * 1000) } : { status: 'skipped', error: result.skip };
    await NotificationDelivery.updateOne({ _id: delivery._id }, { $set: set, ...(result.hold ? { $inc: { attempts: -1 } } : {}), ...unlock });
    return;
  }
  if (LIMITED[error] && Date.now() - new Date(delivery.createdAt) < MAX_AGE_MS) {
    const until = new Date(Date.now() + LIMITED[error]);
    pausedUntil.set(delivery.channel, until);
    await NotificationDelivery.updateOne({ _id: delivery._id }, { $set: { status: 'retry', error, nextAttemptAt: until }, $inc: { attempts: -1 }, ...unlock });
    return;
  }
  const final = status || (PERMANENT.includes(error) || delivery.attempts >= maxAttempts ? 'failed' : 'retry');
  await NotificationDelivery.updateOne({ _id: delivery._id }, { $set: { status: final, error, templateVersion: version, ...(status ? { sentAt: new Date() } : {}), ...(final === 'retry' ? { nextAttemptAt: retryAt(delivery.attempts, backoffMinutes) } : {}) }, ...unlock });
  if (delivery.event === 'order.confirmed' && delivery.channel === 'email') {
    await Order.updateOne({ _id: delivery.order }, status === 'sent' ? { $set: { 'notifications.confirmationEmailSentAt': new Date() }, $unset: { 'notifications.confirmationEmailError': 1 } } : { $set: { 'notifications.confirmationEmailError': error || 'EMAIL_CONSOLE_ONLY' } }, { timestamps: false });
  }
  // მასობრივი გაგზავნის შეცდომა კამპანიის სტატისტიკაშია
  if (final === 'failed' && delivery.category !== 'marketing') await notifyStaff('staff.delivery_failed', { key: `delivery:${delivery._id}`, values: { event: eventLabel(delivery.event).ka }, link: { type: 'delivery', id: String(delivery._id) } });
};

const processEvents = async (limit) => {
  let done = 0;
  for (; done < limit; done++) {
    const record = await claim(NotificationEvent, { status: 'pending' });
    if (!record) break;
    try {
      await fanOut(record);
      await NotificationEvent.updateOne({ _id: record._id }, { $set: { status: 'done', error: '' }, $unset: { lockedUntil: 1 } });
    } catch (err) {
      console.error('[notifications] event failed:', record.event, err.message);
      await NotificationEvent.updateOne({ _id: record._id }, { $set: { status: record.attempts >= EVENT_ATTEMPTS ? 'failed' : 'pending', error: String(err.name).slice(0, 200), nextAttemptAt: retryAt(record.attempts) }, $unset: { lockedUntil: 1 } });
    }
  }
  return done;
};

// processing ვადაგასული საკეტით — გაჩერებული პროცესის დარჩენილი (საკეტს claim ამოწმებს)
const WAITING = ['queued', 'retry', 'processing'];
const openChannels = () => ['in_app', 'email', 'sms'].filter((c) => !(pausedUntil.get(c) > Date.now()));
const processDeliveries = async (limit) => {
  let done = 0;
  const { perMinute } = (await storeConfig()).communications;
  // შეკვეთის შეტყობინება პირველია; მარკეტინგს წუთის ლიმიტიდან დარჩენილი ნაწილი რჩება. ანგარიშში გამოჩენა პროვაიდერს არ ტვირთავს და არ იზღუდება
  for (const category of ['transactional', 'marketing']) {
    let external = limit;
    if (category === 'marketing') external = perMinute - (await NotificationDelivery.countDocuments({ channel: { $ne: 'in_app' }, lastAttemptAt: { $gt: new Date(Date.now() - 60 * 1000) } }));
    for (let i = 0; i < limit; i++) {
      const delivery = await claim(NotificationDelivery, { status: { $in: WAITING }, channel: { $in: openChannels().filter((c) => c === 'in_app' || external > 0) }, category: category === 'marketing' ? category : { $ne: 'marketing' } });
      if (!delivery) break;
      await deliverOne(delivery);
      if (delivery.channel !== 'in_app') external -= 1;
      done += 1;
    }
  }
  return done;
};

let running = null;
let again = false;
/** ერთ პროცესში ერთი გაშვება; მუშაობისას მოსული მოვლენა იმავე გაშვების ბოლოს მუშავდება */
const processOutbox = ({ limit = 100 } = {}) => {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    const total = { events: 0, deliveries: 0 };
    do {
      again = false;
      total.events += await processEvents(limit);
      total.deliveries += await processDeliveries(limit);
    } while (again);
    return total;
  })().finally(() => { running = null; });
  return running;
};
/** ფონურად, პასუხის დაყოვნების გარეშე */
const kick = () => setImmediate(() => processOutbox().catch((err) => console.error('[notifications]', err.message)));

/** ტრანზაქციის გარეთ: ჩაწერა და გაშვება; შეცდომა ძირითად მოქმედებას არ ეხება */
const notify = (event, payload) => emit(event, payload).then(kick, (err) => console.error('[notifications] emit failed:', event, err.message));

/** წარუმატებელი გაგზავნის ერთი დამატებითი ცდა პანელიდან; რაოდენობა შეზღუდულია */
const retryDelivery = async (id) => {
  const { maxAttempts } = (await storeConfig()).communications;
  const updated = await NotificationDelivery.findOneAndUpdate(
    { _id: id, status: 'failed', $or: [{ manualRetries: { $exists: false } }, { manualRetries: { $lt: MAX_MANUAL_RETRIES } }] },
    { $set: { status: 'queued', attempts: maxAttempts - 1, nextAttemptAt: new Date(), error: '' }, $inc: { manualRetries: 1 } },
    { returnDocument: 'after' }
  ).lean();
  if (updated) kick();
  return updated;
};

module.exports = { MAX_MANUAL_RETRIES, resetPauses: () => pausedUntil.clear(), emit, notify, kick, processOutbox, retryDelivery, valuesFor, formatMoney };
