const asyncHandler = require('express-async-handler');
const Category = require('../models/Category');
const Product = require('../models/Product');
const { loadCategoryTree } = require('../services/categoryTree');
const { reindexProducts } = require('../services/productService');
const { safeImage } = require('../utils/sanitize');
const { httpError, isId, text, uniqueSlug } = require('../utils/helpers');

const isStaff = (req) => ['admin', 'manager'].includes(req.user?.role);

// @desc    კატეგორიები (ბრტყელი სია parentId-ით; ხეს კლიენტი აგებს), სორტირება order-ით
//          ?withStats=true — productCount (შთამომავლების ჩათვლით) და previewImage
//          ?all=true — გამორთულებიც (მხოლოდ პერსონალი)
// @route   GET /api/category-list
// @access  Public
const getCategories = asyncHandler(async (req, res) => {
  const tree = await loadCategoryTree();
  const categories = req.query.all === 'true' && isStaff(req) ? tree.all : tree.all.filter((c) => !tree.isHidden(c._id));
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
  if (!category || (tree.isHidden(category._id) && !isStaff(req))) throw httpError(404, 'კატეგორია ვერ მოიძებნა');
  const brief = ({ _id, name, slug, icon, image }) => ({ _id, name, slug, icon, image });
  res.json({
    ...category,
    breadcrumbs: tree.path(category._id).map(brief),
    children: tree.childrenOf(category._id).filter((c) => c.isActive).map(brief),
  });
});

const filterConfig = (value) => {
  const map = new Map();
  (Array.isArray(value) ? value : []).forEach((f) => {
    const key = text(f?.key, 60).toLowerCase().replace(/[\s.$]+/g, '-');
    const label = text(f?.label, 80);
    if (key && label) map.set(key, { key, label, unit: text(f?.unit, 20) });
  });
  return [...map.values()];
};

const applyInput = async (category, body) => {
  if (body.name !== undefined) category.name = text(body.name, 120);
  if (body.description !== undefined) category.description = text(body.description, 2000);
  if (body.isActive !== undefined) category.isActive = Boolean(body.isActive);
  if (body.isFeatured !== undefined) category.isFeatured = Boolean(body.isFeatured);
  if (body.icon !== undefined) category.icon = text(body.icon, 40);
  if (body.image !== undefined) category.image = safeImage(body.image);
  if (body.filterConfiguration !== undefined) category.filterConfiguration = filterConfig(body.filterConfiguration);
  if (body.parentId !== undefined) {
    const parentId = isId(String(body.parentId || '')) ? String(body.parentId) : null;
    if (parentId) {
      const tree = await loadCategoryTree();
      if (!tree.find(parentId)) throw httpError(400, 'მშობელი კატეგორია ვერ მოიძებნა');
      if (!category.isNew && tree.descendants(category._id).some((id) => String(id) === parentId)) {
        throw httpError(400, 'კატეგორია საკუთარი ქვეკატეგორიის შიგნით ვერ მოთავსდება');
      }
    }
    category.parentId = parentId;
  }
};

// @desc    კატეგორიის შექმნა
// @route   POST /api/category-create
// @access  Private/Admin, Manager
const createCategory = asyncHandler(async (req, res) => {
  if (!text(req.body.name)) throw httpError(400, 'კატეგორიის სახელი სავალდებულოა');
  const last = await Category.findOne({}).sort('-order');
  const category = new Category({ slug: await uniqueSlug(Category, req.body.name), order: (last?.order ?? -1) + 1 });
  await applyInput(category, req.body);
  res.status(201).json(await category.save());
});

// @desc    კატეგორიის განახლება. slug უცვლელია, რომ არსებული ბმულები (SEO) არ გაფუჭდეს
// @route   PUT /api/category-update/:id
// @access  Private/Admin, Manager
const updateCategory = asyncHandler(async (req, res) => {
  const category = isId(req.params.id) ? await Category.findById(req.params.id) : null;
  if (!category) throw httpError(404, 'კატეგორია ვერ მოიძებნა');
  await applyInput(category, req.body);
  // საძიებო ტექსტი შეიცავს კატეგორიის (და მშობლების) სახელებს
  const reindex = category.isModified('name') || category.isModified('parentId');
  const updated = await category.save();
  if (reindex) await reindexProducts({ category: { $in: (await loadCategoryTree()).descendants(category._id) } });
  res.json(updated);
});

// @desc    კატეგორიების სორტირება (ერთი დონის ფარგლებში)
// @route   PUT /api/category-reorder
// @access  Private/Admin, Manager
const reorderCategories = asyncHandler(async (req, res) => {
  const { ids } = req.body;
  if (!Array.isArray(ids) || !ids.every((id) => isId(id))) throw httpError(400, 'კატეგორიების ID-ები არასწორია');
  await Promise.all(ids.map((id, index) => Category.findByIdAndUpdate(id, { order: index })));
  res.json({ message: 'კატეგორიების თანმიმდევრობა განახლდა' });
});

// @desc    კატეგორიის წაშლა — მხოლოდ ცარიელის (პროდუქტები და ქვეკატეგორიები უპატრონოდ არ უნდა დარჩეს)
// @route   DELETE /api/category-delete/:id
// @access  Private/Admin, Manager
const deleteCategory = asyncHandler(async (req, res) => {
  const category = isId(req.params.id) ? await Category.findById(req.params.id) : null;
  if (!category) throw httpError(404, 'კატეგორია ვერ მოიძებნა');
  const [children, products] = await Promise.all([Category.countDocuments({ parentId: category._id }), Product.countDocuments({ category: category._id })]);
  if (children) throw httpError(409, `კატეგორიას აქვს ${children} ქვეკატეგორია — ჯერ გადაიტანეთ ან წაშალეთ ისინი`);
  if (products) throw httpError(409, `კატეგორიაში არის ${products} პროდუქტი — ჯერ გადაიტანეთ ისინი ან გამორთეთ კატეგორია`);
  await category.deleteOne();
  res.json({ message: 'კატეგორია წაიშალა' });
});

module.exports = { getCategories, getCategoryById, createCategory, updateCategory, reorderCategories, deleteCategory };
