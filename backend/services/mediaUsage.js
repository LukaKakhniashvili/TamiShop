const Banner = require('../models/Banner');
const Brand = require('../models/Brand');
const Category = require('../models/Category');
const Homepage = require('../models/Homepage');
const Order = require('../models/Order');
const Page = require('../models/Page');
const Product = require('../models/Product');
const Promotion = require('../models/Promotion');
const ReturnRequest = require('../models/ReturnRequest');
const StoreSettings = require('../models/StoreSettings');

/** სად გამოიყენება სურათი. ბმული ჩანაწერებში ტექსტია (/api/image/<id>), ამიტომ საჭიროებისას იძებნება და ცალკე ცხრილი არ იშლება ერთმანეთს */
const LIMIT = 20;
const mediaUsage = async (id) => {
  const re = new RegExp(`/api/image/${id}(?![0-9a-f])`, 'i');
  const anyOf = (fields) => ({ $or: fields.map((f) => ({ [f]: re })) });
  const find = (Model, fields, name, type) => Model.find(anyOf(fields)).select(name).limit(LIMIT).lean().then((rows) => rows.map((r) => ({ type, id: r._id, name: String(name.split('.').reduce((o, k) => o?.[k], r) || '') })));
  const content = (path) => [`${path}.content`, `${path}.contentEn`];
  const groups = await Promise.all([
    find(Product, ['image', 'images', 'variants.images', 'description', 'descriptionEn'], 'name', 'product'),
    find(Category, ['image'], 'name', 'category'),
    find(Brand, ['logo'], 'name', 'brand'),
    find(Banner, ['imageDesktop', 'imageMobile'], 'title', 'banner'),
    find(Promotion, ['image'], 'title', 'campaign'),
    find(Page, [...content('draft'), ...content('published')], 'slug', 'page'),
    find(Page.PageRevision, content('content'), 'slug', 'page_revision'),
    find(Homepage, ['draft.image', 'draft.imageMobile', 'published.image', 'published.imageMobile', 'history.sections.image', ...content('draft'), ...content('published')], 'key', 'homepage'),
    find(StoreSettings, ['general.logo', 'general.favicon', ...StoreSettings.PAGES.flatMap((p) => [`pages.${p}`, `pages.${p}En`])], 'key', 'settings'),
    find(Order, ['items.image'], 'orderNumber', 'order'),
    find(ReturnRequest, ['items.image'], 'number', 'return'),
  ]);
  return groups.flat();
};
module.exports = { mediaUsage };
