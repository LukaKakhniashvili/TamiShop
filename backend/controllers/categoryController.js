const asyncHandler = require('express-async-handler');
const Category = require('../models/Category');
const Product = require('../models/Product');
const { loadCategoryTree, lockCategories, byHomeOrder } = require('../services/categoryTree');
const { reindexProducts } = require('../services/productService');
const { safeImage } = require('../utils/sanitize');
const { assertPermission, authorizeActivation } = require('../middleware/auth');
const { translationStatus, withTranslations } = require('../constants/localization');
const { auditDiff } = require('../utils/auditDiff');
const { inTransaction } = require('../utils/transaction');
const { httpError, isId, text, uniqueSlug } = require('../utils/helpers');

// categories.navigation.manage; დანარჩენ ველებს categories.update იცავს, სტატუსს — activate / deactivate
const NAVIGATION = ['showInCatalog', 'order', 'isFeatured', 'homeOrder'];
const AUDIT_FIELDS = [...withTranslations(['name', 'description']), 'parentId', 'icon', 'image', 'filterConfiguration', 'isActive', ...NAVIGATION];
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
const staffFields = (c, tree) => ({ ...c, showInCatalog: c.showInCatalog !== false, homeOrder: c.homeOrder ?? null, inCatalog: tree.inCatalog(c._id), isPublic: !tree.isHidden(c._id), translationStatus: translationStatus('category', c) });

// @desc    კატეგორიები (ბრტყელი სია parentId-ით; ხეს კლიენტი აგებს), სორტირება order-ით
//          ?withStats=true — productCount (შთამომავლების ჩათვლით) და previewImage
// @route   GET /api/category-list — საჯარო, მხოლოდ აქტიური
// @route   GET /api/category-admin-list — პანელი, გამორთულებიც
const getCategories = asyncHandler(async (req, res) => {
  const tree = await loadCategoryTree();
  const categories = req.staff ? tree.all.map((c) => staffFields(c, tree)) : tree.all.filter((c) => !tree.isHidden(c._id)).map((c) => publicFields(c, tree));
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

const filterConfig = (value) => {
  const map = new Map();
  (Array.isArray(value) ? value : []).forEach((f) => {
    const key = text(f?.key, 60).toLowerCase().replace(/[\s.$]+/g, '-');
    const label = text(f?.label, 80);
    if (key && label) map.set(key, { key, label, labelEn: text(f?.labelEn, 80), unit: text(f?.unit, 20) });
  });
  return [...map.values()];
};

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
  if (body.filterConfiguration !== undefined) category.filterConfiguration = filterConfig(body.filterConfiguration);

  const before = Object.fromEntries(NAVIGATION.map((f) => [f, category[f]]));
  if (body.showInCatalog !== undefined) category.showInCatalog = Boolean(body.showInCatalog);
  if (body.isFeatured !== undefined) category.isFeatured = Boolean(body.isFeatured);
  if (body.order !== undefined) category.order = orderValue(body.order, 'კატალოგში რიგითობა');
  if (body.homeOrder !== undefined) category.homeOrder = body.homeOrder === null || body.homeOrder === '' ? null : orderValue(body.homeOrder, 'მთავარ გვერდზე რიგითობა');
  const changed = NAVIGATION.filter((f) => category[f] !== before[f]);

  const previousParent = String(category.parentId || '');
  if (body.parentId !== undefined) category.parentId = resolveParent(tree, category, body.parentId);
  const moved = String(category.parentId || '') !== previousParent;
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
// @access  categories.create; ნავიგაცია — categories.navigation.manage
const createCategory = asyncHandler(async (req, res) => {
  if (!text(req.body.name)) throw httpError(400, 'კატეგორიის სახელი სავალდებულოა');
  const category = await inTransaction(async (session) => {
    await lockCategories(session);
    const doc = new Category({ slug: await uniqueSlug(Category, req.body.name) });
    if (applyInput(doc, req.body, await loadCategoryTree(session)).length) assertPermission(req, 'categories.navigation.manage');
    doc.isActive = authorizeActivation(req, 'categories', undefined, doc.isActive, req.body.isActive);
    return saveCategory(doc, session);
  });
  res.locals.audit = { target: category._id, details: category.name, ...auditDiff({}, category.toObject(), AUDIT_FIELDS) };
  res.status(201).json(category);
});

// @desc    კატეგორიის განახლება. slug უცვლელია, რომ არსებული ბმულები (SEO) არ გაფუჭდეს
// @route   PUT /api/category-update/:id
// @access  categories.update; სტატუსი — categories.activate / deactivate; ნავიგაცია — categories.navigation.manage
const updateCategory = asyncHandler(async (req, res) => {
  if (req.body.name !== undefined && !text(req.body.name)) throw httpError(400, 'კატეგორიის სახელი სავალდებულოა');
  const { category, before, reindex } = await inTransaction(async (session) => {
    await lockCategories(session);
    const doc = isId(req.params.id) ? await Category.findById(req.params.id).session(session) : null;
    if (!doc) throw httpError(404, 'კატეგორია ვერ მოიძებნა');
    const previous = doc.toObject();
    const navigation = applyInput(doc, req.body, await loadCategoryTree(session));
    authorizeActivation(req, 'categories', previous.isActive, doc.isActive);
    if (navigation.length) assertPermission(req, 'categories.navigation.manage');
    if (doc.modifiedPaths().some((p) => p !== 'isActive' && !NAVIGATION.includes(p.split('.')[0]))) assertPermission(req, 'categories.update');
    // საძიებო ტექსტი შეიცავს კატეგორიის (და მშობლების) სახელებს
    const names = ['name', 'nameEn', 'parentId'].some((f) => doc.isModified(f));
    await saveCategory(doc, session);
    return { category: doc, before: previous, reindex: names };
  });
  if (reindex) await reindexProducts({ category: { $in: (await loadCategoryTree()).descendants(category._id) } });
  res.locals.audit = { details: category.name, ...auditDiff(before, category.toObject(), AUDIT_FIELDS) };
  res.json(category);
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

module.exports = { getCategories, getCategoryById, createCategory, updateCategory, reorderCategories, deleteCategory };
