const asyncHandler = require('express-async-handler');
const { assertPermission, authorizeActivation } = require('../middleware/auth');
const { httpError, isId, uniqueSlug, escapeRegex } = require('./helpers');

/**
 * ადმინის სტანდარტული CRUD მოდელისთვის. ჩაიწერება მხოლოდ `fields`-ში ჩამოთვლილი ველები.
 * @param {object} p
 * @param {string} p.module უფლებების მოდული: <module>.update — ველები, .activate/.deactivate — isActive
 * @param {string[]} p.fields
 * @param {object}  [p.clean]     field -> (value) => value (სანიტიზაცია)
 * @param {string}  [p.slugFrom]  ამ ველიდან იქმნება slug (შექმნისას; შემდეგ უცვლელია, რომ ბმულები არ გაფუჭდეს)
 * @param {string}  [p.searchField]
 * @param {Function}[p.beforeDelete] (doc) => Promise
 * @param {Function}[p.afterChange] (doc, previous|null) => Promise
 */
const crud = (Model, { module, fields, clean = {}, slugFrom, sort = '-createdAt', populate, searchField, beforeDelete, afterChange }) => {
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
    const doc = isId(id) ? await Model.findById(id) : null;
    if (!doc) throw httpError(404, 'ჩანაწერი ვერ მოიძებნა');
    return doc;
  };

  return {
    list: asyncHandler(async (req, res) => {
      const filter = searchField && req.query.search ? { [searchField]: { $regex: escapeRegex(req.query.search), $options: 'i' } } : {};
      const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
      const page = Math.max(1, Number(req.query.page) || 1);
      let query = Model.find(filter).sort(sort).skip((page - 1) * limit).limit(limit);
      if (populate) query = query.populate(populate);
      const [items, total] = await Promise.all([query.lean(), Model.countDocuments(filter)]);
      res.json({ items, total, page, pages: Math.max(1, Math.ceil(total / limit)) });
    }),
    create: asyncHandler(async (req, res) => {
      const data = pick(req.body);
      data.isActive = authorizeActivation(req, module, undefined, data.isActive ?? true, req.body.isActive);
      if (slugFrom && data[slugFrom]) data.slug = await uniqueSlug(Model, data[slugFrom]);
      const doc = await Model.create(data);
      if (afterChange) await afterChange(doc, null);
      res.status(201).json(doc);
    }),
    update: asyncHandler(async (req, res) => {
      const doc = await load(req.params.id);
      const previous = doc.toObject();
      doc.set(pick(req.body));
      authorizeActivation(req, module, previous.isActive, doc.isActive);
      if (doc.modifiedPaths().some((p) => p !== 'isActive')) assertPermission(req, `${module}.update`);
      await doc.save();
      if (afterChange) await afterChange(doc, previous);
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
