const asyncHandler = require('express-async-handler');
const { assertPermission, authorizeActivation } = require('../middleware/auth');
const { translationStatus, withTranslations } = require('../constants/localization');
const { auditDiff } = require('./auditDiff');
const { httpError, isId, uniqueSlug, escapeRegex } = require('./helpers');

/**
 * ადმინის სტანდარტული CRUD მოდელისთვის. ჩაიწერება მხოლოდ `fields`-ში ჩამოთვლილი ველები.
 * @param {object} p
 * @param {string} p.module უფლებების მოდული: <module>.update — ველები, .activate/.deactivate — isActive
 * @param {string[]} p.fields
 * @param {string}  [p.entity]    თარგმნადი რესურსი (constants/localization.js): translated-ის ველებს ემატება ინგლისური, სიას — თარგმანის მდგომარეობა
 * @param {string[]}[p.translated]
 * @param {object}  [p.clean]     field -> (value) => value (სანიტიზაცია)
 * @param {string}  [p.slugFrom]  ამ ველიდან იქმნება slug (შექმნისას; შემდეგ უცვლელია, რომ ბმულები არ გაფუჭდეს)
 * @param {string}  [p.searchField]
 * @param {object}  [p.filter]    მხოლოდ ეს ჩანაწერები ჩანს და იცვლება
 * @param {Function}[p.validate] (doc, req) => Promise — შენახვამდე; httpError აჩერებს
 * @param {Function}[p.beforeDelete] (doc) => Promise
 * @param {Function}[p.afterChange] (doc, previous|null) => Promise
 */
const crud = (Model, { module, entity, translated = [], fields: ownFields, clean: ownClean = {}, slugFrom, sort = '-createdAt', populate, searchField, filter: scope = {}, validate, beforeDelete, afterChange }) => {
  const fields = [...new Set([...ownFields, ...withTranslations(translated)])];
  // თარგმანი იმავე წესებით სუფთავდება, რითაც ქართული ველი
  const clean = { ...ownClean, ...Object.fromEntries(translated.flatMap((f) => (ownClean[f] ? withTranslations([f]).map((name) => [name, ownClean[f]]) : []))) };
  const pick = (body) => {
    const data = {};
    for (const f of fields) {
      if (body[f] === undefined) continue;
      // ცარიელი რიცხვი/თარიღი ფორმიდან → null
      const value = body[f] === '' && ['Number', 'Date'].includes(Model.schema.path(f)?.instance) ? null : body[f];
      data[f] = clean[f] ? clean[f](value) : value;
    }
    if (data.startsAt && data.endsAt && new Date(data.startsAt) >= new Date(data.endsAt)) {
      throw httpError(400, 'დასრულების თარიღი უნდა იყოს დაწყების შემდეგ');
    }
    return data;
  };
  const load = async (id) => {
    const doc = isId(id) ? await Model.findOne({ _id: id, ...scope }) : null;
    if (!doc) throw httpError(404, 'ჩანაწერი ვერ მოიძებნა');
    return doc;
  };

  return {
    list: asyncHandler(async (req, res) => {
      const filter = { ...scope, ...(searchField && req.query.search ? { $or: (translated.includes(searchField) ? withTranslations([searchField]) : [searchField]).map((f) => ({ [f]: { $regex: escapeRegex(req.query.search), $options: 'i' } })) } : {}) };
      const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
      const page = Math.max(1, Number(req.query.page) || 1);
      let query = Model.find(filter).sort(sort).skip((page - 1) * limit).limit(limit);
      if (populate) query = query.populate(populate);
      const [items, total] = await Promise.all([query.lean(), Model.countDocuments(filter)]);
      res.json({ items: entity ? items.map((i) => ({ ...i, translationStatus: translationStatus(entity, i) })) : items, total, page, pages: Math.max(1, Math.ceil(total / limit)) });
    }),
    create: asyncHandler(async (req, res) => {
      const data = pick(req.body);
      data.isActive = authorizeActivation(req, module, undefined, data.isActive ?? true, req.body.isActive);
      if (slugFrom && data[slugFrom]) data.slug = await uniqueSlug(Model, data[slugFrom]);
      const doc = new Model(data);
      if (validate) await validate(doc, req);
      await doc.save();
      if (afterChange) await afterChange(doc, null);
      res.status(201).json(doc);
    }),
    update: asyncHandler(async (req, res) => {
      const doc = await load(req.params.id);
      const previous = doc.toObject();
      doc.set(pick(req.body));
      authorizeActivation(req, module, previous.isActive, doc.isActive);
      if (doc.modifiedPaths().some((p) => p !== 'isActive')) assertPermission(req, `${module}.update`);
      if (validate) await validate(doc, req);
      await doc.save();
      if (afterChange) await afterChange(doc, previous);
      const name = doc[slugFrom] || doc.title || doc.code || '';
      res.locals.audit = { details: name, ...auditDiff(previous, doc.toObject(), fields) };
      res.json(doc);
    }),
    remove: asyncHandler(async (req, res) => {
      const doc = await load(req.params.id);
      if (beforeDelete) await beforeDelete(doc);
      await doc.deleteOne();
      res.json({ message: 'წაიშალა' });
    }),
  };
};

module.exports = { crud };
