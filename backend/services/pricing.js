const Product = require('../models/Product');
const Bundle = require('../models/Bundle');
const PromoCode = require('../models/PromoCode');
const Order = require('../models/Order');
const { activeNow, isActiveNow } = require('./schedule');
const { loadCategoryTree } = require('./categoryTree');
const { availableOf, isAvailable, isTracked } = require('./inventory');
const { variantLabel } = require('./variantLabel');
const { MAX_QUANTITY } = require('../constants/inventory');
const { deliveryCost, getActiveDeliveryMethods } = require('./storeSettings');
const { round2, isId } = require('../utils/helpers');

const MAX_LINES = 60;

/*
 * ფასების ერთადერთი წყარო — კალათის გადათვლაც და შეკვეთის შექმნაც ამას იყენებს.
 * კლიენტისგან მიიღება მხოლოდ productId, variantId და quantity.
 *
 * რიგი: პროდუქტის ფასი → კომპლექტის ფასდაკლება → პრომოკოდი (დარჩენილ თანხაზე) → მიწოდება.
 */

/** ნედლი ხაზების ნორმალიზაცია და დუბლიკატების გაერთიანება */
const normalizeLines = (items) => {
  const map = new Map();
  for (const item of (Array.isArray(items) ? items : []).slice(0, MAX_LINES)) {
    const quantity = Number(item?.quantity);
    if (!isId(item?.productId) || !Number.isInteger(quantity) || quantity < 1) continue;
    const variantId = isId(item.variantId) ? item.variantId : null;
    const key = `${item.productId}:${variantId || ''}`;
    const line = map.get(key) || { productId: item.productId, variantId, quantity: 0 };
    line.quantity = Math.min(MAX_QUANTITY, line.quantity + quantity);
    map.set(key, line);
  }
  return [...map.values()];
};

const priceLine = (line, product, hidden) => {
  const base = { ...line, available: 0, issue: null };
  if (!product || !product.isActive || hidden) {
    return { ...base, name: product?.name || '', price: 0, oldPrice: null, image: product?.image || '', slug: product?.slug || '', nameEn: product?.nameEn || '', issue: { code: 'UNAVAILABLE', message: 'პროდუქტი აღარ არის ხელმისაწვდომი' } };
  }

  const variants = (product.variants || []).filter((v) => v.isActive);
  const variant = line.variantId ? variants.find((v) => String(v._id) === line.variantId) : null;
  const source = variant || product;
  const onSale = variant ? variant.oldPrice > variant.price : product.onSale && product.oldPrice > product.price;
  const result = {
    ...base,
    name: product.name,
    nameEn: product.nameEn || '',
    slug: product.slug,
    sku: (variant?.sku || product.sku || ''),
    variantLabel: variantLabel(variant),
    variantLabelEn: variantLabel(variant, 'En'),
    image: variant?.images?.[0] || product.image || product.images?.[0] || '',
    price: source.price,
    oldPrice: onSale ? source.oldPrice : null,
    category: product.category,
    compatibleProducts: product.compatibleProducts,
  };

  // ვარიანტებიანი პროდუქტი კონკრეტული ვარიანტის გარეშე არ იყიდება, თუნდაც ყველა ვარიანტი გამორთული იყოს
  if (product.variants?.length ? !variant : line.variantId) {
    result.issue = { code: 'VARIANT_UNAVAILABLE', message: 'არჩეული ვარიანტი აღარ არის ხელმისაწვდომი' };
    return result;
  }
  const tracked = isTracked(source);
  result.stockTracked = tracked;
  result.available = tracked ? Math.min(availableOf(source), MAX_QUANTITY) : isAvailable(source) ? MAX_QUANTITY : 0;
  if (result.available <= 0) result.issue = { code: 'OUT_OF_STOCK', message: 'პროდუქტი ამოწურულია' };
  else if (line.quantity > result.available) {
    result.issue = { code: 'INSUFFICIENT_STOCK', message: 'მოთხოვნილი რაოდენობა მარაგში არ არის.', available: result.available };
  }
  return result;
};

/** კომპლექტის ფასდაკლება; ერთი ერთეული მხოლოდ ერთ კომპლექტში მონაწილეობს (უდიდესი ფასდაკლება პირველია) */
const bundleDiscounts = async (lines) => {
  const productIds = [...new Set(lines.map((l) => l.productId))];
  if (productIds.length < 2) return [];
  const bundles = await Bundle.find({ ...activeNow(), products: { $in: productIds }, discountPercent: { $gt: 0 } }).sort('-discountPercent').lean();
  const remaining = new Map();
  lines.forEach((l) => {
    if (!remaining.has(l.productId)) remaining.set(l.productId, []);
    remaining.get(l.productId).push({ price: l.price, quantity: l.quantity });
  });
  const applied = [];
  for (const bundle of bundles) {
    const pools = bundle.products.map((id) => remaining.get(String(id)));
    if (pools.some((p) => !p)) continue;
    let amount = 0;
    while (pools.every((pool) => pool.some((x) => x.quantity > 0))) {
      for (const pool of pools) {
        const unit = pool.find((x) => x.quantity > 0);
        unit.quantity -= 1;
        amount += (unit.price * bundle.discountPercent) / 100;
      }
    }
    if (amount > 0) applied.push({ bundleId: bundle._id, title: bundle.title, titleEn: bundle.titleEn || '', amount: round2(amount) });
  }
  return applied;
};

const promoReject = (message) => ({ valid: false, message });

/** პრომოკოდის შემოწმება. customer: { userId, email } — ერთ მომხმარებელზე ლიმიტისთვის */
const checkPromoCode = async (rawCode, subtotal, customer = {}) => {
  const code = String(rawCode || '').trim().toUpperCase();
  if (!code) return null;
  const promo = await PromoCode.findOne({ code }).lean();
  if (!promo || !promo.isActive || (promo.startsAt && promo.startsAt > new Date())) return { code, ...promoReject('პრომოკოდი არასწორია') };
  if (!isActiveNow(promo)) return { code, ...promoReject('პრომოკოდის ვადა ამოიწურა') };
  if (promo.usageLimit !== null && promo.usedCount >= promo.usageLimit) return { code, ...promoReject('პრომოკოდის გამოყენების ლიმიტი ამოწურულია') };
  if (subtotal < promo.minOrderTotal) return { code, ...promoReject(`პრომოკოდი მოქმედებს ${promo.minOrderTotal} ₾-დან`) };
  if (promo.usageLimitPerCustomer) {
    const who = [customer.userId && { user: customer.userId }, customer.email && { 'customerInfo.email': String(customer.email).toLowerCase() }].filter(Boolean);
    if (who.length) {
      const used = await Order.countDocuments({ 'discounts.promoCode': code, status: { $ne: 'cancelled' }, $or: who });
      if (used >= promo.usageLimitPerCustomer) return { code, ...promoReject('ეს პრომოკოდი უკვე გამოყენებული გაქვთ') };
    }
  }
  const raw = promo.type === 'percent' ? (subtotal * promo.value) / 100 : promo.value;
  const amount = round2(Math.min(raw, promo.maxDiscount ?? Infinity, subtotal));
  return { code, valid: true, amount, type: promo.type, value: promo.value };
};

/**
 * კალათის სრული გადათვლა.
 * @returns {{ lines, hasIssues, originalTotal, itemsTotal, productDiscount, bundles, bundleDiscount, promo, promoDiscount, delivery, total }}
 */
const quoteCart = async ({ items, promoCode, deliveryMethod, customer }) => {
  const requested = normalizeLines(items);
  const [products, tree, methods] = await Promise.all([
    Product.find({ _id: { $in: requested.map((l) => l.productId) } }).select('-description -descriptionEn').lean(),
    loadCategoryTree(),
    getActiveDeliveryMethods(),
  ]);
  const byId = new Map(products.map((p) => [String(p._id), p]));
  const lines = requested.map((l) => {
    const product = byId.get(l.productId);
    return priceLine(l, product, product && tree.isHidden(product.category));
  });

  // ჯამში შედის მხოლოდ ის, რისი ყიდვაც შესაძლებელია
  const payable = lines.filter((l) => !l.issue || l.issue.code === 'INSUFFICIENT_STOCK');
  const itemsTotal = round2(payable.reduce((s, l) => s + l.price * l.quantity, 0));
  const originalTotal = round2(payable.reduce((s, l) => s + (l.oldPrice || l.price) * l.quantity, 0));

  const bundles = await bundleDiscounts(payable);
  const bundleDiscount = round2(bundles.reduce((s, b) => s + b.amount, 0));
  const afterBundles = round2(itemsTotal - bundleDiscount);
  const promo = await checkPromoCode(promoCode, afterBundles, customer);
  const promoDiscount = promo?.valid ? promo.amount : 0;
  const subtotal = round2(afterBundles - promoDiscount);

  const method = methods.find((m) => m.id === deliveryMethod) || (deliveryMethod ? null : methods[0]) || null;
  const delivery = method && payable.length ? { ...method, cost: deliveryCost(method, subtotal) } : null;

  return {
    lines,
    hasIssues: lines.some((l) => l.issue),
    originalTotal,
    itemsTotal,
    productDiscount: round2(originalTotal - itemsTotal),
    bundles,
    bundleDiscount,
    promo,
    promoDiscount,
    subtotal,
    delivery,
    total: round2(subtotal + (delivery?.cost || 0)),
  };
};

module.exports = { quoteCart, normalizeLines, checkPromoCode };
