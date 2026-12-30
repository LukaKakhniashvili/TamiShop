const asyncHandler = require('express-async-handler');
const Category = require('../models/Category');
const Product = require('../models/Product');
const { loadCategoryTree, lockCategories, byHomeOrder } = require('../services/categoryTree');
const { DEFAULT_CARD_LIMIT, mergeAttributes } = require('../services/attributes');
const { aliasesInput, assertUniqueKeys, attributesInput, cardLimitInput, describeChanges, impactOf, treeWith, usageOf } = require('../services/categoryAttributes');
const { reindexProducts } = require('../services/productService');
const { safeImage } = require('../utils/sanitize');
const { assertPermission, authorizeActivation, hasPermission, recordAudit } = require('../middleware/auth');
const { translationStatus, withTranslations } = require('../constants/localization');
const { auditDiff } = require('../utils/auditDiff');
const { inTransaction } = require('../utils/transaction');
const { httpError, isId, text, uniqueSlug } = require('../utils/helpers');

// categories.navigation.manage; დანარჩენ ველებს categories.update იცავს, სტატუსს — activate / deactivate
const NAVIGATION = ['showInCatalog', 'order', 'isFeatured', 'homeOrder'];
const AUDIT_FIELDS = [...withTranslations(['name', 'description']), 'parentId', 'icon', 'image', 'searchAliases', 'isActive', ...NAVIGATION];
// მახასიათებლები: თითო ჯგუფს თავისი უფლება და აუდიტის ჩანაწერი აქვს (services/categoryAttributes.js)
const ATTRIBUTES = ['filterConfiguration', 'cardSpecLimit'];
const MAX_ORDER = 100000;

/** ველები მაღაზიისთვის. ძველ ჩანაწერს ნავიგაციის ახალი ველები არ აქვს — ჩანს, როგორც აქამდე. inCatalog მშობლებსაც ითვალისწინებს */
const publicFields = (c, tree) => ({
  _id: c._id,
  parentId: c.parentId || null,
  name: c.name,
  nameEn: c.nameEn || '',
  slug: c.slug,
  description: c.description || '',
  descriptionEn: c.descriptionEn || '',
  icon: c.icon || '',
  image: c.image || '',
  order: c.order,
  isActive: c.isActive,
  isFeatured: Boolean(c.isFeatured),
  homeOrder: c.homeOrder ?? null,
  inCatalog: tree.inCatalog(c._id),
});
/** მახასიათებლების კონფიგურაცია მხოლოდ მას უბრუნდება, ვისაც მისი ნახვა ან პროდუქტზე შევსება შეუძლია */
const canSeeAttributes = (req) => ['categories.attributes.view', 'products.attributes.manage'].some((p) => hasPermission(req, p));
const visibleTo = (req, { filterConfiguration, cardSpecLimit, ...c }) => (canSeeAttributes(req) ? { ...c, filterConfiguration: filterConfiguration || [], cardSpecLimit: cardSpecLimit ?? null } : c);
const staffFields = (c, tree) => ({ ...c, showInCatalog: c.showInCatalog !== false, homeOrder: c.homeOrder ?? null, inCatalog: tree.inCatalog(c._id), isPublic: !tree.isHidden(c._id), translationStatus: translationStatus('category', c) });

// @desc    კატეგორიები (ბრტყელი სია parentId-ით; ხეს კლიენტი აგებს), სორტირება order-ით
//          ?withStats=true — productCount (შთამომავლების ჩათვლით) და previewImage
// @route   GET /api/category-list — საჯარო, მხოლოდ აქტიური
// @route   GET /api/category-admin-list — პანელი, გამორთულებიც
const getCategories = asyncHandler(async (req, res) => {
  const tree = await loadCategoryTree();
  const categories = req.staff ? tree.all.map((c) => visibleTo(req, staffFields(c, tree))) : tree.all.filter((c) => !tree.isHidden(c._id)).map((c) => publicFields(c, tree));
  if (req.query.withStats !== 'true') return res.json(categories);

  const stats = await Product.aggregate([
    { $match: { isActive: true } },
    { $sort: { salesCount: -1, createdAt: -1 } },
    {
      $group: {
        _id: '$category',
        productCount: { $sum: 1 },
        previewImage: { $first: { $ifNull: ['$image', { $arrayElemAt: ['$images', 0] }] } },
      },
    },
  ]);
  const byId = new Map(stats.map((s) => [String(s._id), s]));
  res.json(
    categories.map((c) => {
      const own = tree.descendants(c._id).map((id) => byId.get(String(id))).filter(Boolean);
      return {
        ...c,
        productCount: own.reduce((sum, s) => sum + s.productCount, 0),
        previewImage: c.image || own.find((s) => s.previewImage)?.previewImage || '',
      };
    })
  );
});

// @desc    ერთი კატეგორია: breadcrumbs, ქვეკატეგორიები
// @route   GET /api/category-details/:id
// @access  Public
const getCategoryById = asyncHandler(async (req, res) => {
  const tree = await loadCategoryTree();
  const category = tree.find(req.params.id) || tree.find(String(req.params.id).toLowerCase());
  if (!category || tree.isHidden(category._id)) throw httpError(404, 'კატეგორია ვერ მოიძებნა');
  const brief = ({ _id, name, nameEn = '', slug, icon, image }) => ({ _id, name, nameEn, slug, icon, image });
  res.json({
    ...publicFields(category, tree),
    breadcrumbs: tree.path(category._id).map(brief),
    children: tree.childrenOf(category._id).filter((c) => c.isActive).map(brief),
  });
});

// @desc    კატეგორიის მახასიათებლები: მემკვიდრეობით მიღებული, საკუთარი და შედეგი, პროდუქტებში გამოყენების რაოდენობით
//          ?category= — არსებული კატეგორია; ?parent= — მშობელი ფორმიდან (ახალი კატეგორია ან ჯერ შეუნახავი ცვლილება)
// @route   GET /api/category-attribute-details
// @access  categories.attributes.view ან products.attributes.manage
const getCategoryAttributes = asyncHandler(async (req, res) => {
  const tree = await loadCategoryTree();
  const id = text(req.query.category, 40);
  const category = id ? tree.byId.get(id) : null;
  if (id && !category) throw httpError(404, 'კატეგორია ვერ მოიძებნა');
  const parentId = req.query.parent === undefined ? category?.parentId : text(req.query.parent, 40);
  const ancestors = parentId ? tree.path(parentId) : [];
  if (category && ancestors.includes(category)) throw httpError(400, 'კატეგორია საკუთარი ქვეკატეგორიის შიგნით ვერ მოთავსდება');
  const self = category || { _id: null, name: '', filterConfiguration: [] };
  res.json({
    inherited: ancestors.length ? mergeAttributes(ancestors) : [],
    attributes: mergeAttributes([...ancestors, self]),
    cardSpecLimit: self.cardSpecLimit ?? null,
    inheritedCardLimit: ancestors.reduce((limit, c) => c.cardSpecLimit ?? limit, DEFAULT_CARD_LIMIT),
    usage: category ? await usageOf(tree, category._id) : {},
  });
});

/** მახასიათებლების ცვლილება: უნიკალურობა, უფლებები და გავლენა პროდუქტებზე. აბრუნებს აუდიტის ჩანაწერებს */
const checkAttributes = async (req, tree, category, previous, session) => {
  const after = treeWith(tree, category);
  assertUniqueKeys(tree, after, category._id);
  const ancestors = after.path(category._id).slice(0, -1);
  const [old, now] = [previous || { ...category.toObject(), filterConfiguration: [], cardSpecLimit: null }, category.toObject()].map((c) => ({ limit: c.cardSpecLimit ?? null, list: mergeAttributes([...ancestors, c]) }));
  const { permissions, records } = describeChanges(old.list, now.list, { before: old.limit, after: now.limit });
  if (permissions.length) assertPermission(req, ...permissions);
  const impact = previous ? await impactOf(tree, after, category._id, session) : [];
  if (impact.length && req.body.confirmAttributeImpact !== true) {
    throw httpError(409, 'ცვლილება არსებული პროდუქტების მონაცემებს ეხება - საჭიროა დადასტურება', { code: 'ATTRIBUTE_IMPACT', impact });
  }
  return records;
};
const auditAttributes = (req, category, records) => records.forEach(({ action, details, previous, next }) => recordAudit(req, req.staff, action, category._id, [category.name, details].filter(Boolean).join(': '), { previous, next }));

const orderValue = (value, label) => {
  const n = Number(value);
  if (value === '' || value === null || !Number.isInteger(n) || n < 0 || n > MAX_ORDER) throw httpError(400, `${label}: მიუთითეთ მთელი რიცხვი 0-დან ${MAX_ORDER}-მდე`);
  return n;
};

/** მშობლის შემოწმება: არსებობს და თვითონ კატეგორიის შიგნით არ არის. შეცდომით მითითებული ID ჩუმად მთავარ კატეგორიად არ იქცევა */
const resolveParent = (tree, category, value) => {
  if (value === null || value === '') return null;
  const parentId = String(value);
  if (!isId(parentId) || !tree.find(parentId)) throw httpError(400, 'მშობელი კატეგორია ვერ მოიძებნა');
  if (!category.isNew && tree.descendants(category._id).some((id) => String(id) === parentId)) throw httpError(400, 'კატეგორია საკუთარი ქვეკატეგორიის შიგნით ვერ მოთავსდება');
  return parentId;
};

const last = (items, field) => items.reduce((max, c) => Math.max(max, Number.isFinite(c[field]) ? c[field] : -1), -1);

/** აბრუნებს ნავიგაციის ველებს, რომლებიც თანამშრომელმა შეცვალა (და არა სერვერმა მიანიჭა) */
const applyInput = (category, body, tree) => {
  if (body.name !== undefined) category.name = text(body.name, 120);
  if (body.nameEn !== undefined) category.nameEn = text(body.nameEn, 120);
  if (body.description !== undefined) category.description = text(body.description, 2000);
  if (body.descriptionEn !== undefined) category.descriptionEn = text(body.descriptionEn, 2000);
  if (body.isActive !== undefined) category.isActive = Boolean(body.isActive);
  if (body.icon !== undefined) category.icon = text(body.icon, 40);
  if (body.image !== undefined) category.image = safeImage(body.image);
  if (body.searchAliases !== undefined) category.searchAliases = aliasesInput(body.searchAliases);
  if (body.cardSpecLimit !== undefined) category.cardSpecLimit = cardLimitInput(body.cardSpecLimit);

  const before = Object.fromEntries(NAVIGATION.map((f) => [f, category[f]]));
  if (body.showInCatalog !== undefined) category.showInCatalog = Boolean(body.showInCatalog);
  if (body.isFeatured !== undefined) category.isFeatured = Boolean(body.isFeatured);
  if (body.order !== undefined) category.order = orderValue(body.order, 'კატალოგში რიგითობა');
  if (body.homeOrder !== undefined) category.homeOrder = body.homeOrder === null || body.homeOrder === '' ? null : orderValue(body.homeOrder, 'მთავარ გვერდზე რიგითობა');
  const changed = NAVIGATION.filter((f) => category[f] !== before[f]);

  const previousParent = String(category.parentId || '');
  if (body.parentId !== undefined) category.parentId = resolveParent(tree, category, body.parentId);
  const moved = String(category.parentId || '') !== previousParent;
  if (body.filterConfiguration !== undefined) category.filterConfiguration = attributesInput(body.filterConfiguration, category, category.parentId ? tree.path(category.parentId) : []);
  // ახალ ადგილას კატეგორია ბოლოში დგება, თუ რიგითობა აშკარად არ არის მითითებული
  if ((category.isNew || moved) && !changed.includes('order')) category.order = last(tree.childrenOf(category.parentId).filter((c) => String(c._id) !== String(category._id)), 'order') + 1;
  if (category.isFeatured && category.homeOrder === null) category.homeOrder = last(tree.all.filter((c) => c.isFeatured), 'homeOrder') + 1;
  return changed;
};

/** ერთ მშობელში ორი ერთნაირი სახელი აკრძალულია (უნიკალური ინდექსი) */
const saveCategory = async (category, session) => {
  try {
    return await category.save({ session });
  } catch (err) {
    if (err.code === 11000 && err.keyPattern?.name) throw httpError(409, 'ამ დონეზე კატეგორია იმავე სახელით უკვე არსებობს');
    throw err;
  }
};

// @desc    კატეგორიის შექმნა
// @route   POST /api/category-create
// @access  categories.create; ნავიგაცია — categories.navigation.manage; მახასიათებლები — categories.attributes.*, filters.manage, cards.manage
const createCategory = asyncHandler(async (req, res) => {
  if (!text(req.body.name)) throw httpError(400, 'კატეგორიის სახელი სავალდებულოა');
  const { category, records } = await inTransaction(async (session) => {
    await lockCategories(session);
    const doc = new Category({ slug: await uniqueSlug(Category, req.body.name) });
    const tree = await loadCategoryTree(session);
    if (applyInput(doc, req.body, tree).length) assertPermission(req, 'categories.navigation.manage');
    doc.isActive = authorizeActivation(req, 'categories', undefined, doc.isActive, req.body.isActive);
    const changes = await checkAttributes(req, tree, doc, null, session);
    return { category: await saveCategory(doc, session), records: changes };
  });
  auditAttributes(req, category, records);
  res.locals.audit = { target: category._id, details: category.name, ...auditDiff({}, category.toObject(), AUDIT_FIELDS) };
  res.status(201).json(visibleTo(req, category.toObject()));
});

// @desc    კატეგორიის განახლება. slug უცვლელია, რომ არსებული ბმულები (SEO) არ გაფუჭდეს
// @route   PUT /api/category-update/:id
//          თუ მახასიათებლის ცვლილების შემდეგ არსებული მნიშვნელობა აღარ გამოჩნდება — 409 ATTRIBUTE_IMPACT ჩამონათვალით; სრულდება confirmAttributeImpact: true-ით
// @access  categories.update; სტატუსი — categories.activate / deactivate; ნავიგაცია — categories.navigation.manage; მახასიათებლები — თავისი უფლებებით
const updateCategory = asyncHandler(async (req, res) => {
  if (req.body.name !== undefined && !text(req.body.name)) throw httpError(400, 'კატეგორიის სახელი სავალდებულოა');
  const { category, before, records, reindex } = await inTransaction(async (session) => {
    await lockCategories(session);
    const doc = isId(req.params.id) ? await Category.findById(req.params.id).session(session) : null;
    if (!doc) throw httpError(404, 'კატეგორია ვერ მოიძებნა');
    const previous = doc.toObject();
    const tree = await loadCategoryTree(session);
    const navigation = applyInput(doc, req.body, tree);
    authorizeActivation(req, 'categories', previous.isActive, doc.isActive);
    if (navigation.length) assertPermission(req, 'categories.navigation.manage');
    if (doc.modifiedPaths().some((p) => p !== 'isActive' && ![...NAVIGATION, ...ATTRIBUTES].includes(p.split('.')[0]))) assertPermission(req, 'categories.update');
    const changes = ['filterConfiguration', 'cardSpecLimit', 'parentId'].some((f) => doc.isModified(f)) ? await checkAttributes(req, tree, doc, previous, session) : [];
    // საძიებო ტექსტი და ფილტრები შეიცავს კატეგორიის (და მშობლების) სახელებს, სინონიმებსა და მახასიათებლებს
    const indexed = ['name', 'nameEn', 'parentId', 'searchAliases', 'filterConfiguration'].some((f) => doc.isModified(f));
    await saveCategory(doc, session);
    return { category: doc, before: previous, records: changes, reindex: indexed };
  });
  if (reindex) await reindexProducts({ category: { $in: (await loadCategoryTree()).descendants(category._id) } });
  auditAttributes(req, category, records);
  res.locals.audit = { details: category.name, ...auditDiff(before, category.toObject(), AUDIT_FIELDS) };
  res.json(visibleTo(req, category.toObject()));
});

const numbered = (items) => items.map((c, i) => `${i + 1}. ${c.name}`);

// @desc    კატეგორიების რიგითობა: ids — ერთი დონის ყველა კატეგორია ახალი თანმიმდევრობით
//          scope: 'home' — მთავარი გვერდის ბარათები (სხვადასხვა მშობლიდან); expected — თანმიმდევრობა, რომელიც თანამშრომელმა ნახა
// @route   PUT /api/category-reorder
// @access  categories.navigation.manage
const reorderCategories = asyncHandler(async (req, res) => {
  const { ids, expected, scope = 'catalog' } = req.body;
  const valid = (list) => Array.isArray(list) && list.length > 0 && list.every(isId) && new Set(list).size === list.length;
  if (!valid(ids) || (expected !== undefined && !valid(expected)) || !['catalog', 'home'].includes(scope)) throw httpError(400, 'კატეგორიების ID-ები არასწორია');
  const field = scope === 'home' ? 'homeOrder' : 'order';
  const { current, next, parent } = await inTransaction(async (session) => {
    await lockCategories(session);
    const tree = await loadCategoryTree(session);
    const items = ids.map((id) => tree.byId.get(id));
    if (items.some((c) => !c)) throw httpError(404, 'კატეგორია ვერ მოიძებნა');
    const parentId = String(items[0].parentId || '');
    if (scope === 'home' && items.some((c) => !c.isFeatured)) throw httpError(400, 'კატეგორია მთავარ გვერდზე არ არის ჩართული');
    if (scope === 'catalog' && items.some((c) => String(c.parentId || '') !== parentId)) throw httpError(400, 'გადალაგება შეიძლება მხოლოდ ერთი მშობლის ფარგლებში');
    const siblings = scope === 'home' ? tree.all.filter((c) => c.isFeatured).sort(byHomeOrder) : tree.all.filter((c) => String(c.parentId || '') === parentId);
    // სია არასრულია ან სხვა თანამშრომელმა ამასობაში შეცვალა — ძველი ეკრანით ახალი რიგითობა არ გადაიწერება
    const seen = siblings.map((c) => String(c._id)).join();
    if (siblings.length !== ids.length || (expected && expected.join() !== seen)) throw httpError(409, 'კატეგორიების სია ამასობაში შეიცვალა. განაახლეთ გვერდი და სცადეთ თავიდან.', { code: 'CATEGORY_ORDER_CHANGED' });
    await Category.bulkWrite(ids.map((_id, index) => ({ updateOne: { filter: { _id }, update: { $set: { [field]: index } } } })), { session });
    return { current: siblings, next: items, parent: scope === 'home' ? null : tree.path(parentId).map((c) => c.name).join(' / ') };
  });
  res.locals.audit = {
    action: scope === 'home' ? 'category-home-reorder' : 'category-reorder',
    target: next[0].parentId && scope !== 'home' ? next[0].parentId : '',
    details: scope === 'home' ? 'მთავარი გვერდი' : parent || 'მთავარი კატეგორიები',
    previous: numbered(current),
    next: numbered(next),
  };
  res.json({ message: 'კატეგორიების თანმიმდევრობა განახლდა' });
});

// @desc    კატეგორიის წაშლა — მხოლოდ ცარიელის (პროდუქტები და ქვეკატეგორიები უპატრონოდ არ უნდა დარჩეს)
// @route   DELETE /api/category-delete/:id
// @access  categories.delete
const deleteCategory = asyncHandler(async (req, res) => {
  const name = await inTransaction(async (session) => {
    await lockCategories(session);
    const category = isId(req.params.id) ? await Category.findById(req.params.id).session(session) : null;
    if (!category) throw httpError(404, 'კატეგორია ვერ მოიძებნა');
    const children = await Category.countDocuments({ parentId: category._id }).session(session);
    const products = await Product.countDocuments({ category: category._id }).session(session);
    if (children) throw httpError(409, `კატეგორიას აქვს ${children} ქვეკატეგორია - ჯერ გადაიტანეთ ან წაშალეთ ისინი`);
    if (products) throw httpError(409, `კატეგორიაში არის ${products} პროდუქტი - ჯერ გადაიტანეთ ისინი ან გამორთეთ კატეგორია`);
    await category.deleteOne({ session });
    return category.name;
  });
  res.locals.audit = { details: name };
  res.json({ message: 'კატეგორია წაიშალა' });
});

module.exports = { getCategoryAttributes, getCategories, getCategoryById, createCategory, updateCategory, reorderCategories, deleteCategory };
