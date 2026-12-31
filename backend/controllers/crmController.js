/* CRM: კლიენტის სრული პროფილი, ჭდეები, სეგმენტები და შიდა შენიშვნები. კლიენტის API-ში აქედან არაფერი გადის */
const asyncHandler = require('express-async-handler');
const Brand = require('../models/Brand');
const ConsentRecord = require('../models/ConsentRecord');
const CustomerNote = require('../models/CustomerNote');
const CustomerSegment = require('../models/CustomerSegment');
const CustomerTag = require('../models/CustomerTag');
const MarketingCampaign = require('../models/MarketingCampaign');
const NotificationDelivery = require('../models/NotificationDelivery');
const PromoCode = require('../models/PromoCode');
const Refund = require('../models/Refund');
const ReturnRequest = require('../models/ReturnRequest');
const User = require('../models/User');
const { eventLabel } = require('../constants/notifications');
const { hasPermission, staffName } = require('../middleware/auth');
const { loadCategoryTree } = require('../services/categoryTree');
const segments = require('../services/crm/segments');
const { CHANNELS, TOPICS, viewConsent } = require('../services/marketing/consent');
const { storeConfig } = require('../services/storeSettings');
const { auditDiff } = require('../utils/auditDiff');
const { escapeRegex, httpError, isId, text, toId } = require('../utils/helpers');

const paging = (q, limit = 20) => ({ limit: Math.min(100, Math.max(1, Number(q.limit) || limit)), page: Math.max(1, Number(q.page) || 1) });
const pages = (total, limit) => Math.max(1, Math.ceil(total / limit));
const load = async (Model, id, message) => {
  const doc = isId(id) ? await Model.findById(id) : null;
  if (!doc) throw httpError(404, message);
  return doc;
};
const loadCustomer = async (id, fields = '_id') => {
  const customer = isId(id) ? await User.findOne({ _id: id, ...User.CUSTOMERS }).select(fields).lean() : null;
  if (!customer) throw httpError(404, 'კლიენტი ვერ მოიძებნა');
  return customer;
};
const idList = (v, max = 1000) => [...new Set((Array.isArray(v) ? v : []).map(String).filter(isId))].slice(0, max);

// ---------------------------------------------------------------- პროფილი
/** აქტიური სეგმენტები, რომლებსაც კლიენტი ახლა ეკუთვნის */
const segmentsOf = async (userId) => {
  const all = await CustomerSegment.find({ isActive: true }).lean();
  const matched = await Promise.all(all.map((s) => segments.matchesSegment(s, userId)));
  return all.filter((_, i) => matched[i]);
};
// @route GET /api/crm-customer-details/:id — ბლოკი, რომლის უფლებაც არ არის, null-ია
const getCustomer = asyncHandler(async (req, res) => {
  const user = await loadCustomer(req.params.id, 'createdAt lastActiveAt marketingConsent cartUpdatedAt cart +crm');
  const may = (p) => hasPermission(req, p);
  const own = { user: user._id };
  const { crm } = await storeConfig();
  const [[metrics], tags, memberOf, consentHistory, returns, refunds, offers, deliveries] = await Promise.all([
    may('orders.view') ? User.aggregate([{ $match: { _id: user._id } }, ...segments.metricStages(), { $project: { m: 1 } }]) : [null],
    CustomerTag.find({ _id: { $in: user.crm?.tags || [] } }).select('name nameEn color isActive').sort('name').lean(),
    segmentsOf(user._id),
    ConsentRecord.find(own).sort('-at').limit(20).select('-user -_id').lean(),
    may('returns.view') ? ReturnRequest.find(own).sort('-createdAt').limit(20).select('number type status orderNumber createdAt').lean() : null,
    may('refunds.view') ? Refund.find(own).sort('-createdAt').limit(20).select('number amountMinor status orderNumber createdAt').lean() : null,
    may('marketing.view') ? PromoCode.find({ kind: 'offer', customers: user._id }).sort('-createdAt').limit(20).select('code title titleEn type value isActive startsAt endsAt').lean() : null,
    may('notifications.history.view') ? NotificationDelivery.find(own).sort('-createdAt').limit(20).select('event channel status category createdAt error').lean() : null,
  ]);
  const m = metrics?.m;
  res.json({
    _id: user._id, createdAt: user.createdAt, lastActiveAt: user.lastActiveAt || null,
    cart: { lines: user.cart?.length || 0, updatedAt: user.cartUpdatedAt || null },
    metrics: m ? { orders: m.count, value: m.value, average: m.average, first: m.first, last: m.last, interval: m.interval, inactive: Boolean(m.last && Date.now() - m.last > crm.inactivityDays * 86400000) } : null,
    tags, segments: memberOf.map(({ _id, name, nameEn }) => ({ _id, name, nameEn })),
    consent: viewConsent(user), consentHistory, returns, refunds: refunds && refunds.map(({ amountMinor, ...r }) => ({ ...r, amount: amountMinor / 100 })), offers,
    deliveries: deliveries && deliveries.map((d) => ({ ...d, eventKa: eventLabel(d.event).ka, eventEn: eventLabel(d.event).en })),
  });
});

// ---------------------------------------------------------------- ჭდეები
const TAG_FIELDS = ['name', 'nameEn', 'description', 'color', 'isActive'];
const tagInput = (body) => Object.fromEntries(TAG_FIELDS.filter((f) => body[f] !== undefined).map((f) => [f, f === 'isActive' ? body[f] === true : text(body[f], 300)]));
const listTags = asyncHandler(async (req, res) => {
  const [tags, usage] = await Promise.all([CustomerTag.find().sort('name').lean(), User.aggregate([{ $match: { 'crm.tags.0': { $exists: true } } }, { $unwind: '$crm.tags' }, { $group: { _id: '$crm.tags', n: { $sum: 1 } } }])]);
  const counts = new Map(usage.map((u) => [String(u._id), u.n]));
  res.json({ items: tags.map((t) => ({ ...t, customers: counts.get(String(t._id)) || 0 })) });
});
const createTag = asyncHandler(async (req, res) => {
  const tag = await CustomerTag.create(tagInput(req.body));
  res.locals.audit = { target: tag._id, details: tag.name };
  res.status(201).json(tag);
});
const updateTag = asyncHandler(async (req, res) => {
  const tag = await load(CustomerTag, req.params.id, 'ჭდე ვერ მოიძებნა');
  const previous = tag.toObject();
  tag.set(tagInput(req.body));
  await tag.save();
  res.locals.audit = { details: tag.name, ...auditDiff(previous, tag.toObject(), TAG_FIELDS) };
  res.json(tag);
});
/** გამოყენებული ჭდე არ იშლება: ჯერ უნდა მოიხსნას ან გამოირთოს */
const deleteTag = asyncHandler(async (req, res) => {
  const tag = await load(CustomerTag, req.params.id, 'ჭდე ვერ მოიძებნა');
  if (await User.exists({ 'crm.tags': tag._id })) throw httpError(409, 'ჭდე კლიენტებზეა მინიჭებული - წაშლის ნაცვლად გამორთეთ', { code: 'TAG_IN_USE' });
  if (await CustomerSegment.exists({ rules: { $elemMatch: { field: 'tag', value: String(tag._id) } } })) throw httpError(409, 'ჭდე სეგმენტის წესში გამოიყენება', { code: 'TAG_IN_USE' });
  await tag.deleteOne();
  res.locals.audit = { details: tag.name };
  res.json({ message: 'წაიშალა' });
});
// @route PUT /api/crm-tag-assign/:id  body: { add: [tagId], remove: [tagId] } — ერთი კლიენტი
const assignTags = asyncHandler(async (req, res) => {
  const customer = await loadCustomer(req.params.id, '+crm');
  const remove = new Set(idList(req.body.remove));
  const add = await CustomerTag.find({ _id: { $in: idList(req.body.add) }, isActive: true }).select('name').lean();
  if (add.length !== idList(req.body.add).length) throw httpError(400, 'ჭდე ვერ მოიძებნა ან გამორთულია');
  const removed = await CustomerTag.find({ _id: { $in: [...remove] } }).select('name').lean();
  if (add.length) await User.updateOne({ _id: customer._id }, { $addToSet: { 'crm.tags': { $each: add.map((t) => t._id) } } }, { timestamps: false });
  if (remove.size) await User.updateOne({ _id: customer._id }, { $pull: { 'crm.tags': { $in: [...remove] } } }, { timestamps: false });
  const next = await User.findById(customer._id).select('+crm').lean();
  res.locals.audit = { details: [...add.map((t) => `+${t.name}`), ...removed.map((t) => `-${t.name}`)].join(', ') };
  res.json({ tags: await CustomerTag.find({ _id: { $in: next.crm?.tags || [] } }).select('name nameEn color isActive').sort('name').lean() });
});
/** ვის შეეხება: არჩეული კლიენტები ან სეგმენტი */
const bulkTarget = async (body) => {
  if (body.segment) {
    const segment = await load(CustomerSegment, body.segment, 'სეგმენტი ვერ მოიძებნა');
    return (await User.aggregate([...(await segments.segmentStages(segment.toObject())), { $project: { _id: 1 } }]).option(segments.OPTIONS)).map((u) => u._id);
  }
  return (await User.find({ _id: { $in: idList(body.customers) }, ...User.CUSTOMERS }).select('_id').lean()).map((u) => u._id);
};
// @route POST /api/crm-tag-bulk-assign  body: { tag, remove?, customers?|segment?, preview?: true, expected }
const bulkAssign = asyncHandler(async (req, res) => {
  const tag = await load(CustomerTag, req.body.tag, 'ჭდე ვერ მოიძებნა');
  const remove = req.body.remove === true;
  if (!remove && !tag.isActive) throw httpError(400, 'ჭდე ვერ მოიძებნა ან გამორთულია');
  const ids = await bulkTarget(req.body);
  const filter = { _id: { $in: ids }, 'crm.tags': remove ? tag._id : { $ne: tag._id } };
  const affected = await User.countDocuments(filter);
  if (req.body.preview === true) {
    res.locals.audit = false;
    return res.json({ selected: ids.length, affected });
  }
  // სია გადახედვის შემდეგ შეიცვალა: ჯერ ახალი რაოდენობა უნდა დადასტურდეს
  if (Number(req.body.expected) !== affected) throw httpError(409, 'კლიენტების სია შეიცვალა - გადახედეთ თავიდან', { code: 'PREVIEW_CHANGED', affected });
  await User.updateMany(filter, remove ? { $pull: { 'crm.tags': tag._id } } : { $addToSet: { 'crm.tags': tag._id } }, { timestamps: false });
  res.locals.audit = { target: tag._id, details: `${remove ? '-' : '+'}${tag.name}: ${affected}` };
  return res.json({ selected: ids.length, affected });
});

// ---------------------------------------------------------------- სეგმენტები
const segmentInput = async (body) => {
  const kind = body.kind === 'manual' ? 'manual' : 'dynamic';
  const base = { name: text(body.name, 80), nameEn: text(body.nameEn, 80), description: text(body.description, 300), descriptionEn: text(body.descriptionEn, 300), kind, match: body.match === 'any' ? 'any' : 'all', isActive: body.isActive !== false };
  if (kind === 'dynamic') return { ...base, rules: await segments.cleanRules(body.rules), members: [] };
  const members = idList(body.members, 5000);
  if ((await User.countDocuments({ _id: { $in: members }, ...User.CUSTOMERS })) !== members.length) throw httpError(400, 'სიაში უცნობი კლიენტია', { code: 'SEGMENT_INVALID' });
  return { ...base, rules: [], members };
};
const options = async () => {
  const [tree, brands, tags, cities, regions] = await Promise.all([loadCategoryTree(), Brand.find().select('name').sort('name').lean(), CustomerTag.find().select('name nameEn').sort('name').lean(), User.distinct('addresses.city', User.CUSTOMERS), User.distinct('addresses.region', User.CUSTOMERS)]);
  const plain = (v) => v.filter(Boolean).sort().slice(0, 500).map((x) => ({ value: x, ka: x, en: x }));
  return {
    fields: Object.entries(segments.FIELDS).map(([key, { type, ops, ka, en }]) => ({ key, type, ops, ka, en })),
    values: {
      category: tree.all.map((c) => ({ value: String(c._id), ka: tree.path(c._id).map((p) => p.name).join(' / '), en: tree.path(c._id).map((p) => p.nameEn || p.name).join(' / ') })),
      brand: brands.map((b) => ({ value: String(b._id), ka: b.name, en: b.name })), tag: tags.map((t) => ({ value: String(t._id), ka: t.name, en: t.nameEn || t.name })),
      consent: Object.entries({ ...CHANNELS, ...TOPICS }).map(([value, l]) => ({ value, ...l })), city: plain(cities), region: plain(regions),
      status: [{ value: 'active', ka: 'აქტიური', en: 'Active' }, { value: 'inactive', ka: 'გათიშული', en: 'Disabled' }],
    },
  };
};
const listSegments = asyncHandler(async (req, res) => {
  const items = await CustomerSegment.find().sort('name').lean();
  res.json({ items: items.map(({ members, ...s }) => ({ ...s, memberCount: members.length })), ...(req.query.options === 'true' ? await options() : {}) });
});
const getSegment = asyncHandler(async (req, res) => {
  const segment = (await load(CustomerSegment, req.params.id, 'სეგმენტი ვერ მოიძებნა')).toObject();
  const members = await User.find({ _id: { $in: segment.members } }).select('firstName lastName email').lean();
  res.json({ ...segment, members });
});
const PERSON = { firstName: 1, lastName: 1, email: 1, createdAt: 1, isActive: 1 };
// @route POST /api/crm-segment-preview  body: სეგმენტი — შეუნახავი წესების შედეგი
const previewSegment = asyncHandler(async (req, res) => {
  const draft = await segmentInput(req.body);
  const [count, sample] = await Promise.all([segments.countSegment(draft), User.aggregate([...(await segments.segmentStages(draft)), { $sort: { createdAt: -1 } }, { $limit: 5 }, { $project: PERSON }]).option(segments.OPTIONS)]);
  res.locals.audit = false;
  res.json({ count, sample });
});
const createSegment = asyncHandler(async (req, res) => {
  const segment = await CustomerSegment.create(await segmentInput(req.body));
  await segments.recalculate(segment.toObject());
  res.locals.audit = { target: segment._id, details: segment.name };
  res.status(201).json(await CustomerSegment.findById(segment._id).lean());
});
const updateSegment = asyncHandler(async (req, res) => {
  const before = (await load(CustomerSegment, req.params.id, 'სეგმენტი ვერ მოიძებნა')).toObject();
  const next = await segmentInput(req.body);
  if (!next.name) throw httpError(400, 'დასახელება სავალდებულოა');
  const saved = await CustomerSegment.findOneAndUpdate({ _id: before._id, revision: Number(req.body.revision) || 0 }, { $set: next, $inc: { revision: 1 } }, { returnDocument: 'after', runValidators: true }).lean();
  if (!saved) throw httpError(409, 'ჩანაწერი ამასობაში შეიცვალა. განაახლეთ და სცადეთ თავიდან.', { code: 'EDIT_CONFLICT' });
  await segments.recalculate(saved);
  res.locals.audit = { details: saved.name, ...auditDiff({ ...before, members: before.members.length }, { ...saved, members: saved.members.length }, ['name', 'nameEn', 'description', 'kind', 'match', 'rules', 'members', 'isActive']) };
  res.json(await CustomerSegment.findById(saved._id).lean());
});
const deleteSegment = asyncHandler(async (req, res) => {
  const segment = await load(CustomerSegment, req.params.id, 'სეგმენტი ვერ მოიძებნა');
  if ((await PromoCode.exists({ segments: segment._id })) || (await MarketingCampaign.exists({ segment: segment._id, status: { $in: ['draft', 'scheduled', 'processing', 'paused'] } }))) throw httpError(409, 'სეგმენტი შეთავაზებაში ან კამპანიაში გამოიყენება - წაშლის ნაცვლად გამორთეთ', { code: 'SEGMENT_IN_USE' });
  await segment.deleteOne();
  res.locals.audit = { details: segment.name };
  res.json({ message: 'წაიშალა' });
});
const recalculateSegment = asyncHandler(async (req, res) => {
  const segment = await load(CustomerSegment, req.params.id, 'სეგმენტი ვერ მოიძებნა');
  res.locals.audit = false;
  res.json({ count: await segments.recalculate(segment.toObject()), countedAt: new Date() });
});
const segmentCustomers = asyncHandler(async (req, res) => {
  const segment = (await load(CustomerSegment, req.params.id, 'სეგმენტი ვერ მოიძებნა')).toObject();
  const { page, limit } = paging(req.query);
  const stages = await segments.segmentStages(segment);
  const [items, total] = await Promise.all([User.aggregate([...stages, { $sort: { createdAt: -1, _id: 1 } }, { $skip: (page - 1) * limit }, { $limit: limit }, { $project: PERSON }]).option(segments.OPTIONS), segments.countSegment(segment)]);
  res.json({ items, total, page, pages: pages(total, limit) });
});

// ---------------------------------------------------------------- შენიშვნები
const noteText = (body) => {
  const value = text(body.text, 2000);
  if (!value) throw httpError(400, 'შენიშვნა ცარიელია');
  return value;
};
/** შინაარსი აუდიტში არ კოპირდება: მხოლოდ ვინ, რომელ კლიენტზე და როდის */
const noteAudit = (note) => ({ target: note.user, details: `#${String(note._id).slice(-6)}` });
const listNotes = asyncHandler(async (req, res) => {
  const customer = await loadCustomer(req.params.id);
  const archived = req.query.archived === 'true';
  const items = await CustomerNote.find({ user: customer._id, archivedAt: archived ? { $ne: null } : null }).sort('-createdAt').limit(100).lean();
  res.json({ items: items.map((n) => ({ ...n, mine: String(n.author.staff) === String(req.staff._id) })) });
});
const createNote = asyncHandler(async (req, res) => {
  const customer = await loadCustomer(req.params.id);
  const note = await CustomerNote.create({ user: customer._id, text: noteText(req.body), author: { staff: req.staff._id, name: staffName(req.staff) } });
  res.locals.audit = noteAudit(note);
  res.status(201).json(note);
});
const loadNote = async (id) => {
  const note = await load(CustomerNote, id, 'შენიშვნა ვერ მოიძებნა');
  if (note.archivedAt) throw httpError(409, 'შენიშვნა არქივშია');
  return note;
};
const updateNote = asyncHandler(async (req, res) => {
  const note = await loadNote(req.params.id);
  if (String(note.author.staff) !== String(req.staff._id)) throw httpError(403, 'რედაქტირება მხოლოდ ავტორს შეუძლია', { code: 'NOT_AUTHOR' });
  const value = noteText(req.body);
  if (value !== note.text) {
    note.history.push({ text: note.text, at: note.editedAt || note.createdAt });
    note.set({ text: value, editedAt: new Date() });
    await note.save();
  }
  res.locals.audit = noteAudit(note);
  res.json(note);
});
const deleteNote = asyncHandler(async (req, res) => {
  const note = await loadNote(req.params.id);
  note.set({ archivedAt: new Date(), archivedBy: { staff: req.staff._id, name: staffName(req.staff) } });
  await note.save();
  res.locals.audit = noteAudit(note);
  res.json({ message: 'არქივშია' });
});

/** კლიენტის ძებნა სეგმენტის ან შეთავაზებისთვის */
const searchCustomers = asyncHandler(async (req, res) => {
  const search = text(req.query.search, 100);
  const filter = { ...User.CUSTOMERS, ...(req.query.ids ? { _id: { $in: String(req.query.ids).split(',').filter(isId).slice(0, 200).map(toId) } } : { $or: ['firstName', 'lastName', 'email', 'phone'].map((f) => ({ [f]: { $regex: escapeRegex(search), $options: 'i' } })) }) };
  if (!search && !req.query.ids) return res.json({ items: [] });
  return res.json({ items: await User.find(filter).select('firstName lastName email').limit(req.query.ids ? 200 : 10).lean() });
});

module.exports = { getCustomer, listTags, createTag, updateTag, deleteTag, assignTags, bulkAssign, listSegments, getSegment, previewSegment, createSegment, updateSegment, deleteSegment, recalculateSegment, segmentCustomers, listNotes, createNote, updateNote, deleteNote, searchCustomers };
