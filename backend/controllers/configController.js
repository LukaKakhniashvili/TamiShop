/* კონფიგურაცია: მიწოდება, ლოკაციები, გატანა, გადახდის მეთოდები, დაბრუნების მიზეზები და პარამეტრების სექციები */
const asyncHandler = require('express-async-handler');
const DeliveryMethod = require('../models/DeliveryMethod');
const Location = require('../models/Location');
const PaymentMethod = require('../models/PaymentMethod');
const PickupLocation = require('../models/PickupLocation');
const Product = require('../models/Product');
const Category = require('../models/Category');
const ReturnReason = require('../models/ReturnReason');
const ReturnRequest = require('../models/ReturnRequest');
const StaffAudit = require('../models/StaffAudit');
const StoreSettings = require('../models/StoreSettings');
const { PAYMENT_METHODS, PAYMENT_BANKS } = require('../constants/checkout');
const { MAX_QUANTITY } = require('../constants/inventory');
const { assertPermission, authorizeActivation } = require('../middleware/auth');
const delivery = require('../services/delivery');
const { banksOf, technicalIssue, validateMethodConfig, legacy } = require('../services/paymentMethods');
const { getStoreSettings } = require('../services/storeSettings');
const { auditDiff } = require('../utils/auditDiff');
const { crud } = require('../utils/crud');
const { httpError, isId, slugify, text } = require('../utils/helpers');
const { safeImage } = require('../utils/sanitize');

const bool = (v) => v === true || v === 'true';
const num = (v) => (v === '' || v === null || v === undefined || Number.isNaN(Number(v)) ? null : Number(v));
const idOf = (v) => String(v?._id || v || '');
const idList = (v) => [...new Set((Array.isArray(v) ? v : []).map(idOf).filter(isId))];
/** კოდზე შეკვეთები და სხვა პარამეტრები ეყრდნობა */
const lockCode = (doc) => {
  if (!doc.isNew && doc.isModified('code')) throw httpError(400, 'კოდი შექმნის შემდეგ აღარ იცვლება', { code: 'CODE_LOCKED', fields: { code: 'კოდი აღარ იცვლება' } });
};
/**
 * ცარიელი კოლექცია ნიშნავს, რომ ძველი კონფიგურაცია მოქმედებს. პირველი ჩანაწერი მას მთლიანად ჩაანაცვლებდა, ამიტომ ჯერ
 * მიგრაცია უნდა გაეშვას: npm run migrate:commerce
 */
const requireMigrated = async (Model, doc) => {
  if (doc.isNew && !(await Model.exists({}))) throw httpError(409, 'ჯერ მოქმედებს ძველი კონფიგურაცია - საჭიროა მონაცემების მიგრაცია (npm run migrate:commerce)', { code: 'CONFIG_NOT_MIGRATED' });
};

const locationAdmin = crud(Location, {
  module: 'shipping-locations', fields: ['code', 'type', 'name', 'nameEn', 'parent', 'order', 'isActive', 'deliveryAvailable'], searchField: 'name', sort: 'order name',
  clean: { isActive: bool, deliveryAvailable: bool, order: (v) => Number(v) || 0, parent: (v) => (isId(idOf(v)) ? idOf(v) : null), code: (v) => text(v, 60).toLowerCase() },
  validate: async (doc) => {
    await requireMigrated(Location, doc);
    if (doc.isNew && !doc.code) {
      const base = slugify(doc.nameEn || '', 'loc').replace(/[^a-z0-9-]/g, '').slice(0, 50) || `loc-${Date.now().toString(36)}`;
      doc.code = (await Location.exists({ code: base })) || base.length < 2 ? `${base}-${Date.now().toString(36)}` : base;
    }
    lockCode(doc);
    await delivery.validateLocation(doc);
  },
  beforeDelete: delivery.assertLocationUnused,
});
/** მთელი იერარქია ერთად: ხეს პანელი აგებს */
locationAdmin.list = asyncHandler(async (req, res) => {
  const items = await Location.find().sort('order name').limit(3000).lean();
  res.json({ items, total: items.length, page: 1, pages: 1, migrated: items.length > 0 });
});

const deliveryMethodAdmin = crud(DeliveryMethod, {
  module: 'shipping-methods', searchField: 'name', sort: 'order createdAt',
  fields: ['code', 'type', 'name', 'nameEn', 'description', 'descriptionEn', 'instructions', 'instructionsEn', 'fee', 'freeFrom', 'minTime', 'maxTime', 'timeUnit', 'minOrder', 'maxOrder', 'paymentMethods', 'locations', 'rates', 'order', 'isActive'],
  clean: {
    isActive: bool, order: (v) => Number(v) || 0, code: (v) => text(v, 30).toLowerCase(), locations: idList, fee: (v) => num(v) ?? 0, paymentMethods: (v) => (Array.isArray(v) ? v.filter((c) => Object.hasOwn(PAYMENT_METHODS, String(c))) : []),
    ...Object.fromEntries(['freeFrom', 'minTime', 'maxTime', 'minOrder', 'maxOrder'].map((f) => [f, num])),
    rates: (v) => (Array.isArray(v) ? v : []).slice(0, 500).map((r) => ({ location: isId(idOf(r?.location)) ? idOf(r.location) : undefined, fee: num(r?.fee) ?? undefined, freeFrom: num(r?.freeFrom), noFree: bool(r?.noFree), minTime: num(r?.minTime), maxTime: num(r?.maxTime), isActive: r?.isActive !== false })),
  },
  validate: async (doc) => {
    await requireMigrated(DeliveryMethod, doc);
    lockCode(doc);
    await doc.validate(); // ტარიფების შემოწმებამდე ყველა ველი სწორი ტიპისაა
    await delivery.validateMethod(doc.toObject());
    if (!doc.isActive && !(await DeliveryMethod.exists({ _id: { $ne: doc._id }, isActive: true }))) throw httpError(409, 'მინიმუმ ერთი მიწოდების მეთოდი უნდა იყოს აქტიური', { code: 'LAST_ACTIVE_METHOD' });
  },
  beforeDelete: async (doc) => {
    if (doc.isActive) throw httpError(409, 'ჯერ გამორთეთ მეთოდი, შემდეგ წაშალეთ', { code: 'METHOD_ACTIVE' });
  },
});

const pickupAdmin = crud(PickupLocation, {
  module: 'pickup-locations', searchField: 'name', sort: 'order name',
  fields: ['name', 'nameEn', 'address', 'addressEn', 'city', 'phone', 'email', 'workingHours', 'workingHoursEn', 'instructions', 'instructionsEn', 'order', 'isActive'],
  clean: { isActive: bool, order: (v) => Number(v) || 0, city: (v) => (isId(idOf(v)) ? idOf(v) : null) },
  validate: async (doc) => {
    if (doc.city && !(await Location.exists({ _id: doc.city, type: 'city' }))) throw httpError(400, 'ქალაქი ვერ მოიძებნა', { fields: { city: 'ქალაქი ვერ მოიძებნა' } });
  },
});

const returnReasonAdmin = crud(ReturnReason, {
  module: 'return-reasons', searchField: 'name', sort: 'order createdAt', fields: ['name', 'nameEn', 'requiresComment', 'order', 'isActive'], clean: { isActive: bool, requiresComment: bool, order: (v) => Number(v) || 0 },
  beforeDelete: async (doc) => {
    if (await ReturnRequest.exists({ 'items.reason.id': doc._id })) throw httpError(409, 'მიზეზი გამოყენებულია - წაშლის ნაცვლად გამორთეთ', { code: 'REASON_IN_USE' });
  },
});

// ---------------------------------------------------------------- გადახდის მეთოდები
// სია კოდითაა განსაზღვრული: პანელი მხოლოდ პარამეტრებს ცვლის
const paymentMethodView = (m, stored) => ({ ...m, configured: stored, implemented: true, issue: technicalIssue(m), ...(m.code === 'card' ? { availableBanks: banksOf({}).map(({ id, name, latin, mode }) => ({ id, name, latin, mode })) } : {}) });
const effectiveMethods = async () => {
  const stored = await PaymentMethod.find().sort('order').lean();
  const fallback = stored.length ? [] : legacy();
  const all = Object.values(PAYMENT_METHODS).map((d, i) => stored.find((m) => m.code === d.id) || { name: d.label, nameEn: '', description: d.description, descriptionEn: '', instructions: '', instructionsEn: '', deliveryMethods: [], minAmount: null, maxAmount: null, currency: 'GEL', order: i, isActive: false, ...fallback.find((m) => m.code === d.id), code: d.id });
  return { stored, all: all.sort((a, b) => a.order - b.order) };
};
const listPaymentMethods = asyncHandler(async (req, res) => {
  const { stored, all } = await effectiveMethods();
  res.json({ items: all.map((m) => paymentMethodView(m, stored.some((s) => s.code === m.code))), migrated: stored.length > 0 });
});
// @route PUT /api/payment-method-update/:id — id კოდია (card | cod | bank_transfer)
const PAYMENT_FIELDS = ['name', 'nameEn', 'description', 'descriptionEn', 'instructions', 'instructionsEn', 'banks', 'deliveryMethods', 'minAmount', 'maxAmount', 'order', 'isActive'];
const updatePaymentMethod = asyncHandler(async (req, res) => {
  const code = String(req.params.id);
  if (!Object.hasOwn(PAYMENT_METHODS, code)) throw httpError(404, 'გადახდის მეთოდი ვერ მოიძებნა');
  const { stored, all } = await effectiveMethods();
  // პირველი შენახვა ყველა მეთოდის მოქმედ მდგომარეობას ინახავს, რომ დანარჩენი არ გაქრეს
  if (!stored.length) await PaymentMethod.bulkWrite(all.map(({ _id, ...m }) => ({ updateOne: { filter: { code: m.code }, update: { $setOnInsert: m }, upsert: true } })));
  const doc = (await PaymentMethod.findOne({ code })) || new PaymentMethod(all.find((m) => m.code === code));
  const previous = doc.toObject();
  const { body } = req;
  for (const f of ['name', 'nameEn', 'description', 'descriptionEn', 'instructions', 'instructionsEn']) if (body[f] !== undefined) doc[f] = text(body[f], 2000);
  for (const f of ['minAmount', 'maxAmount']) if (body[f] !== undefined) doc[f] = num(body[f]);
  if (body.order !== undefined) doc.order = Number(body.order) || 0;
  if (Array.isArray(body.deliveryMethods)) doc.deliveryMethods = body.deliveryMethods.map((c) => text(c, 30)).filter(Boolean);
  if (code === 'card' && Array.isArray(body.banks)) doc.banks = [...new Set(body.banks.filter((b) => Object.hasOwn(PAYMENT_BANKS, String(b))))];
  if (body.isActive !== undefined) doc.isActive = authorizeActivation(req, 'payment-methods', previous.isActive, bool(body.isActive));
  if (doc.modifiedPaths().some((p) => p !== 'isActive')) assertPermission(req, 'payment-methods.update');
  await doc.validate();
  await validateMethodConfig(doc.toObject());
  await doc.save();
  res.locals.audit = { details: doc.name, ...auditDiff(previous, doc.toObject(), PAYMENT_FIELDS) };
  res.json(paymentMethodView(doc.toObject(), true));
});

// ---------------------------------------------------------------- პარამეტრების სექციები
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const invalid = (field, message) => httpError(400, message, { code: 'SETTINGS_INVALID', fields: { [field]: message } });
const date = (field) => (v) => {
  if (!v) return null;
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) throw invalid(field, 'თარიღი არასწორია');
  return d;
};
const number = (field) => (v) => {
  if (v === '' || v === null) return null;
  if (!Number.isFinite(Number(v))) throw invalid(field, 'მიუთითეთ რიცხვი');
  return Number(v);
};
/** ცარიელი ველი შეცდომაა და არა ნული; საზღვრებს სქემა ამოწმებს */
const whole = (field) => (v) => {
  if (v === '' || v === null || !Number.isInteger(Number(v))) throw invalid(field, 'მიუთითეთ მთელი რიცხვი');
  return Number(v);
};
const flag = (field) => (v) => {
  if (typeof v !== 'boolean') throw invalid(field, 'მნიშვნელობა არასწორია');
  return v;
};
const oneOf = (field, values) => (v) => {
  if (!values.includes(v)) throw invalid(field, 'მნიშვნელობა არასწორია');
  return v;
};
const str = (max) => (v) => text(v, max);
const image = (field) => (v) => {
  const src = safeImage(v);
  if (v && !/^\/api\/image\/[0-9a-f]{24}$/.test(src)) throw invalid(field, 'აირჩიეთ სურათი მედიის ბიბლიოთეკიდან');
  return src;
};
const email = (field) => (v) => {
  const value = text(v, 200);
  if (value && !EMAIL_RE.test(value)) throw invalid(field, 'შეიყვანეთ სწორი ელ. ფოსტა');
  return value;
};
/** სექცია → უფლება და ველები (თითო თავისი შემოწმებით). უცნობი ველი უგულებელყოფილია */
const SECTIONS = {
  general: { permission: 'settings.general.update', fields: { name: str(100), nameEn: str(100), description: str(500), descriptionEn: str(500), logo: image('logo'), favicon: image('favicon'), supportPhone: str(60), supportEmail: email('supportEmail'), defaultLanguage: oneOf('defaultLanguage', ['ka', 'en']) } },
  commerce: {
    permission: 'settings.commerce.update',
    fields: { minOrderAmount: number('minOrderAmount'), maxItemQuantity: number('maxItemQuantity'), checkoutNotes: flag('checkoutNotes'), guestCart: flag('guestCart'), cashOnDelivery: flag('cashOnDelivery'), defaultDeliveryMethod: str(30), confirmationNote: str(500), confirmationNoteEn: str(500), reservationMinutes: number('reservationMinutes'), transferExpiryHours: number('transferExpiryHours'), customerCancellation: oneOf('customerCancellation', ['unpaid', 'pending']) },
    check: async (s) => {
      if (!Number.isInteger(s.maxItemQuantity) || s.maxItemQuantity < 1 || s.maxItemQuantity > MAX_QUANTITY) throw invalid('maxItemQuantity', `მთელი რიცხვი: 1-${MAX_QUANTITY}`);
      if (s.minOrderAmount === null || s.minOrderAmount < 0) throw invalid('minOrderAmount', 'თანხა უარყოფითი ვერ იქნება');
      if (s.transferExpiryHours === null) throw invalid('transferExpiryHours', 'გადარიცხვის ვადა: 1-720 საათი');
      if (s.defaultDeliveryMethod && !(await delivery.loadConfig()).methods.some((m) => m.code === s.defaultDeliveryMethod)) throw invalid('defaultDeliveryMethod', 'მიწოდების მეთოდი აქტიური არ არის');
    },
  },
  returns: {
    permission: 'settings.returns.update',
    fields: { periodDays: number('periodDays'), statuses: (v) => (Array.isArray(v) ? [...new Set(v)] : []), exchanges: flag('exchanges'), excludedProducts: idList, excludedCategories: idList, instructions: str(2000), instructionsEn: str(2000) },
    check: async (s) => {
      if (!Number.isInteger(s.periodDays)) throw invalid('periodDays', 'დაბრუნების ვადა: 1-365 დღე');
      if (!s.statuses.length) throw invalid('statuses', 'აირჩიეთ მინიმუმ ერთი ეტაპი');
    },
  },
  communications: { permission: 'settings.communications.manage', fields: Object.fromEntries(['maxAttempts', 'backoffMinutes', 'perMinute', 'notificationRetentionDays'].map((k) => [k, whole(k)])) },
  crm: { permission: 'settings.marketing.manage', fields: { inactivityDays: whole('inactivityDays') } },
  marketing: {
    permission: 'settings.marketing.manage',
    fields: {
      ...Object.fromEntries(['externalDelivery', 'emailEnabled', 'smsEnabled', 'inAppEnabled', 'abandonedCart', 'backInStock', 'priceDrop'].map((k) => [k, flag(k)])),
      ...Object.fromEntries(['abandonedAfterMinutes', 'reminderIntervalHours', 'maxReminders', 'priceDropPercent', 'maxPerWeek', 'attributionDays', 'batchSize'].map((k) => [k, whole(k)])),
      consentVersion: (v) => { const version = text(v, 20); if (!version) throw invalid('consentVersion', 'მიუთითეთ ვერსია'); return version; },
    },
  },
  features: { permission: 'settings.features.manage', fields: Object.fromEntries(Object.keys(StoreSettings.FEATURES).map((k) => [k, flag(k)])) },
  maintenance: {
    permission: 'settings.maintenance.manage',
    fields: { enabled: flag('enabled'), message: str(500), messageEn: str(500), startsAt: date('startsAt'), endsAt: date('endsAt') },
    check: async (s) => {
      if (s.startsAt && s.endsAt && s.startsAt >= s.endsAt) throw invalid('endsAt', 'დასრულების თარიღი უნდა იყოს დაწყების შემდეგ');
      if (s.enabled && !s.message) throw invalid('message', 'მიუთითეთ შეტყობინება ქართულად');
    },
  },
};
const SECTION_PERMISSIONS = Object.values(SECTIONS).map((s) => s.permission);
// @route PUT /api/store-settings-section-update/:section  body: { values, revision }
const updateSection = asyncHandler(async (req, res) => {
  const { section } = req.params;
  const definition = Object.hasOwn(SECTIONS, section) ? SECTIONS[section] : null;
  if (!definition) throw httpError(404, 'სექცია ვერ მოიძებნა');
  assertPermission(req, definition.permission);
  const doc = await getStoreSettings();
  const conflict = () => httpError(409, 'პარამეტრები ამასობაში სხვამ შეცვალა. განაახლეთ გვერდი და სცადეთ თავიდან.', { code: 'EDIT_CONFLICT', revision: doc.revision });
  if (Number(req.body.revision) !== doc.revision) throw conflict();
  const before = doc.toObject()[section];
  const input = req.body.values || {};
  const next = { ...before, ...Object.fromEntries(Object.entries(definition.fields).filter(([k]) => input[k] !== undefined).map(([k, clean]) => [k, clean(input[k])])) };
  await definition.check?.(next);
  if (section === 'returns') {
    const [products, categories] = await Promise.all([Product.countDocuments({ _id: { $in: next.excludedProducts } }), Category.countDocuments({ _id: { $in: next.excludedCategories } })]);
    if (products !== next.excludedProducts.length || categories !== next.excludedCategories.length) throw invalid('excludedProducts', 'გამონაკლისი ვერ მოიძებნა');
  }
  doc.set(section, next);
  await doc.validate(section);
  const values = doc.toObject()[section];
  const updated = await StoreSettings.findOneAndUpdate({ _id: doc._id, revision: doc.revision || { $in: [0, null] } }, { $set: { [section]: values }, $inc: { revision: 1 } }, { returnDocument: 'after' });
  if (!updated) throw conflict();
  res.locals.audit = { target: section, details: section, ...auditDiff(before, values, Object.keys(definition.fields)) };
  res.json(updated);
});
// @route GET /api/store-settings-history?section= — ცვლილებების ისტორია აუდიტიდან
const settingsHistory = asyncHandler(async (req, res) => {
  const { section } = req.query;
  const filter = section === 'content' ? { action: 'store-settings-update' } : Object.hasOwn(SECTIONS, String(section)) ? { action: 'store-settings-section-update', target: section } : { action: { $in: ['store-settings-update', 'store-settings-section-update'] } };
  res.json(await StaffAudit.find({ ...filter, result: 'success' }).select('staffName target previous next createdAt').sort('-createdAt').limit(50).lean());
});

module.exports = { locationAdmin, deliveryMethodAdmin, pickupAdmin, returnReasonAdmin, listPaymentMethods, updatePaymentMethod, updateSection, settingsHistory, SECTION_PERMISSIONS };
