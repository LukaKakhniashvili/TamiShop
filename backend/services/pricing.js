const Product = require('../models/Product');
const Bundle = require('../models/Bundle');
const PromoCode = require('../models/PromoCode');
const Order = require('../models/Order');
const { activeNow, isActiveNow } = require('./schedule');
const { loadCategoryTree } = require('./categoryTree');
const { availableOf, isAvailable, isTracked } = require('./inventory');
const { variantLabel } = require('./variantLabel');
const { CURRENCY } = require('../constants/checkout');
const { MAX_QUANTITY } = require('../constants/inventory');
const delivery = require('./delivery');
const { matchesAny } = require('./crm/segments');
const { storeConfig } = require('./storeSettings');
const { isId } = require('../utils/helpers');
const { toMinor, fromMinor, sumMoney, lineTotal, allocate } = require('../utils/money');

const MAX_LINES = 60;

/*
 * ფასების ერთადერთი წყარო — კალათის გადათვლაც და შეკვეთის შექმნაც ამას იყენებს.
 * კლიენტისგან მიიღება მხოლოდ productId, variantId და quantity.
 *
 * რიგი: პროდუქტის ფასი → კომპლექტის ფასდაკლება → პრომოკოდი (დარჩენილ თანხაზე) → ავტომატური შეთავაზებები → მიწოდება.
 * კლიენტის შეყვანილი კოდი ყოველთვის პირველია. მას ან სხვა შეთავაზებას მეორე მხოლოდ მაშინ ემატება, როცა ორივე stackable-ია.
 * უფასო მიწოდების ზღვარი ამ ფასდაკლებების შემდეგ დარჩენილ თანხას ედრება. გამოთვლა მთელ თეთრებშია (utils/money.js).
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

const priceLine = (line, product, hidden, maxQuantity = MAX_QUANTITY) => {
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
    brand: product.brand || null,
    compatibleProducts: product.compatibleProducts,
  };

  // ვარიანტებიანი პროდუქტი კონკრეტული ვარიანტის გარეშე არ იყიდება, თუნდაც ყველა ვარიანტი გამორთული იყოს
  if (product.variants?.length ? !variant : line.variantId) {
    result.issue = { code: 'VARIANT_UNAVAILABLE', message: 'არჩეული ვარიანტი აღარ არის ხელმისაწვდომი' };
    return result;
  }
  const tracked = isTracked(source);
  result.stockTracked = tracked;
  result.available = tracked ? Math.min(availableOf(source), maxQuantity) : isAvailable(source) ? maxQuantity : 0;
  if (result.available <= 0) result.issue = { code: 'OUT_OF_STOCK', message: 'პროდუქტი ამოწურულია' };
  else if (line.quantity > maxQuantity && result.available === maxQuantity) {
    result.issue = { code: 'QUANTITY_LIMIT', message: 'ერთ შეკვეთაში ამდენი ცალის შეძენა შეუძლებელია', available: maxQuantity };
  } else if (line.quantity > result.available) {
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
        amount += (toMinor(unit.price) * bundle.discountPercent) / 100;
      }
    }
    if (amount > 0) applied.push({ bundleId: bundle._id, title: bundle.title, titleEn: bundle.titleEn || '', amount: fromMinor(amount) });
  }
  return applied;
};

const promoReject = (message) => ({ valid: false, message });

/** კლიენტის შეკვეთები, რომლებიც ლიმიტში ითვლება */
const customerOrders = (customer) => {
  const who = [customer.userId && { user: customer.userId }, customer.email && { 'customerInfo.email': String(customer.email).toLowerCase() }].filter(Boolean);
  return who.length ? { status: { $ne: 'cancelled' }, $or: who } : null;
};
const usedCode = (code) => ({ $or: [{ 'discounts.promoCode': code }, { 'discounts.promotions.code': code }] });
const isScoped = (promo) => Boolean(promo.products?.length || promo.categories?.length || promo.brands?.length);
const has = (list, id) => (list || []).some((x) => String(x) === String(id));
const appliesTo = (promo, tree) => {
  if (!isScoped(promo)) return () => true;
  const categories = new Set((promo.categories || []).flatMap((id) => tree.descendants(id)).map(String));
  return (l) => has(promo.products, l.productId) || categories.has(String(l.category)) || (l.brand && has(promo.brands, l.brand));
};

/**
 * ერთი წესის შემოწმება და თანხა. basket: { lines, values, bundled, tree } — values: ხაზების დარჩენილი ღირებულება (თეთრი),
 * უკვე გამოყენებული ფასდაკლებების შემდეგ. customer: { userId, email }
 */
const checkPromo = async (code, promo, basket, customer = {}) => {
  const { lines, values, bundled, tree } = basket;
  const subtotal = fromMinor(values.reduce((a, b) => a + b, 0));
  if (!promo || !promo.isActive || (promo.startsAt && promo.startsAt > new Date())) return { code, ...promoReject('პრომოკოდი არასწორია') };
  if (!isActiveNow(promo)) return { code, ...promoReject('პრომოკოდის ვადა ამოიწურა') };
  if (promo.usageLimit !== null && promo.usedCount >= promo.usageLimit) return { code, ...promoReject('პრომოკოდის გამოყენების ლიმიტი ამოწურულია') };
  const personal = promo.customers?.length || promo.segments?.length;
  if ((personal || promo.firstOrderOnly) && !customer.userId) return { code, ...promoReject('ამ შეთავაზების გამოსაყენებლად შედით ანგარიშში') };
  if (personal && !has(promo.customers, customer.userId) && !(promo.segments?.length && (await matchesAny(promo.segments, customer.userId)))) return { code, ...promoReject('პრომოკოდი არასწორია') }; // სხვისი შეთავაზების არსებობა არ ვრცელდება
  if (bundled && promo.combineWithBundles === false) return { code, ...promoReject('ეს შეთავაზება კომპლექტის ფასდაკლებასთან ერთად არ მოქმედებს') };
  if (subtotal < promo.minOrderTotal) return { code, ...promoReject(`პრომოკოდი მოქმედებს ${promo.minOrderTotal} ₾-დან`) };
  if (promo.usageLimitPerCustomer) {
    const mine = customerOrders(customer);
    if (mine && (await Order.countDocuments({ $and: [usedCode(code), mine] })) >= promo.usageLimitPerCustomer) return { code, ...promoReject('ეს პრომოკოდი უკვე გამოყენებული გაქვთ') };
  }
  if (promo.firstOrderOnly && (await Order.exists(customerOrders(customer)))) return { code, ...promoReject('შეთავაზება მხოლოდ პირველ შეკვეთაზე მოქმედებს') };
  const matches = appliesTo(promo, tree);
  const weights = values.map((v, i) => (matches(lines[i]) ? v : 0));
  const base = weights.reduce((a, b) => a + b, 0);
  if (!base) return { code, ...promoReject('კალათაში ამ შეთავაზების პროდუქტი არ არის') };
  const quantity = lines.reduce((s, l) => s + (matches(l) ? l.quantity : 0), 0);
  if (promo.minQuantity > quantity) return { code, ...promoReject(`შეთავაზება მოქმედებს მინიმუმ ${promo.minQuantity} ცალზე`) };
  const info = { code, valid: true, type: promo.type, title: promo.title || '', titleEn: promo.titleEn || '', kind: promo.kind || 'code', stackable: Boolean(promo.stackable), scoped: isScoped(promo) };
  if (promo.type === 'free_delivery') return { ...info, amount: 0, value: 0, freeDelivery: true, shares: values.map(() => 0) };
  const raw = promo.type === 'percent' ? Math.round((base * promo.value) / 100) : toMinor(promo.value);
  const amount = fromMinor(Math.min(raw, promo.maxDiscount ? toMinor(promo.maxDiscount) : Infinity, base));
  return { ...info, amount, value: promo.value, shares: allocate(toMinor(amount), weights) };
};
const checkPromoCode = async (rawCode, basket, customer) => {
  const code = String(rawCode || '').trim().toUpperCase();
  return code ? checkPromo(code, await PromoCode.findOne({ code }).lean(), basket, customer) : null;
};

/** კოდის გარეშე მოქმედი წესები: რიგი — priority, შემდეგ თანხა */
const automaticPromos = async (basket, customer, first) => {
  if (first && !first.stackable) return [];
  const candidates = await PromoCode.find({ automatic: true, ...activeNow(), ...(first ? { code: { $ne: first.code } } : {}) }).sort('-priority createdAt').limit(50).lean();
  const checked = [];
  for (const promo of candidates) {
    const result = await checkPromo(promo.code, promo, basket, customer);
    if (result.valid) checked.push({ promo, result });
  }
  checked.sort((a, b) => b.promo.priority - a.promo.priority || b.result.amount - a.result.amount || String(a.promo._id).localeCompare(String(b.promo._id)));
  const applied = [];
  for (const { promo } of checked) {
    if ((first || applied.length) && !promo.stackable) continue;
    const result = await checkPromo(promo.code, promo, basket, customer); // უკვე შემცირებულ თანხაზე
    if (!result.valid || (!result.amount && !result.freeDelivery)) continue;
    result.shares.forEach((s, i) => { basket.values[i] -= s; });
    applied.push({ ...result, automatic: true });
    if (!result.stackable) break;
  }
  return applied;
};

/**
 * კალათის სრული გადათვლა. automatic: false — ავტომატური შეთავაზებების გარეშე (გაცვლა). destination: { locationId?, city? } — არჩეული მისამართი; გარეშე ჩანს მეთოდის საერთო საფასური.
 * @returns {{ lines, hasIssues, orderIssue, originalTotal, itemsTotal, productDiscount, bundles, bundleDiscount, promo, promoDiscount, subtotal,
 *   deliveryOptions, delivery, deliveryIssue, pickup, total, currency }}
 */
const quoteCart = async ({ items, promoCode, deliveryMethod, destination, pickupLocationId, customer, automatic = true }) => {
  const requested = normalizeLines(items);
  const [products, tree, config, settings] = await Promise.all([
    Product.find({ _id: { $in: requested.map((l) => l.productId) } }).select('-description -descriptionEn').lean(),
    loadCategoryTree(),
    delivery.loadConfig(),
    storeConfig(),
  ]);
  const byId = new Map(products.map((p) => [String(p._id), p]));
  const lines = requested.map((l) => {
    const product = byId.get(l.productId);
    return priceLine(l, product, product && tree.isHidden(product.category), settings.commerce.maxItemQuantity);
  });

  // ჯამში შედის მხოლოდ ის, რისი ყიდვაც შესაძლებელია
  const payable = lines.filter((l) => !l.issue || ['INSUFFICIENT_STOCK', 'QUANTITY_LIMIT'].includes(l.issue.code));
  const itemsTotal = sumMoney(payable.map((l) => lineTotal(l.price, l.quantity)));
  const originalTotal = sumMoney(payable.map((l) => lineTotal(l.oldPrice || l.price, l.quantity)));

  const promotions = settings.features.promotions;
  const bundles = promotions ? await bundleDiscounts(payable) : [];
  const bundleDiscount = sumMoney(bundles.map((b) => b.amount));
  const afterBundles = sumMoney([itemsTotal, -bundleDiscount]);
  const gross = payable.map((l) => toMinor(l.price) * l.quantity);
  const bundleShares = allocate(toMinor(bundleDiscount), gross);
  const basket = { lines: payable, values: gross.map((g, i) => g - bundleShares[i]), bundled: bundles.length > 0, tree };
  const explicit = promoCode && !promotions ? { code: String(promoCode).toUpperCase(), ...promoReject('პრომოკოდები დროებით გამორთულია') } : await checkPromoCode(promoCode, basket, customer);
  if (explicit?.valid) explicit.shares.forEach((s, i) => { basket.values[i] -= s; });
  const applied = [...(explicit?.valid ? [explicit] : []), ...(promotions && automatic && payable.length ? await automaticPromos(basket, customer, explicit?.valid ? explicit : null) : [])];
  const promo = explicit && (({ shares, scoped, stackable, ...view }) => view)(explicit);
  const promoDiscount = sumMoney(applied.map((p) => p.amount));
  // ხაზის წილი მხოლოდ შეზღუდული წესისას: სხვა შემთხვევაში დაბრუნება პროპორციულად ითვლება (services/refunds.js)
  if (applied.some((p) => p.scoped)) payable.forEach((l, i) => { l.discount = fromMinor(gross[i] - basket.values[i]); });
  const subtotal = sumMoney([afterBundles, -promoDiscount]);

  const asked = Boolean(destination?.locationId || destination?.city);
  const place = asked ? delivery.findDestination(config, destination) || 'unknown' : null;
  const deliveryOptions = delivery.resolveOptions(config, { destination: place, subtotal, freeDelivery: applied.some((p) => p.freeDelivery), pickupEnabled: settings.features.pickup });
  const open = deliveryOptions.filter((o) => o.available);
  const selected = deliveryMethod ? deliveryOptions.find((o) => o.id === deliveryMethod) : open.find((o) => o.id === config.defaultMethod) || open[0];
  const chosen = payable.length && selected?.available ? selected : null;
  const deliveryIssue = selected && !selected.available ? { ...selected.reason, message: delivery.reasonMessage(selected.reason) } : null;
  const pickups = config.pickups.map((p) => delivery.pickupView(config, p));
  const pickup = chosen?.type === 'pickup' ? pickups.find((p) => p.id === pickupLocationId) || null : null;

  const { minOrderAmount } = settings.commerce;
  const orderIssue = payable.length && toMinor(subtotal) < toMinor(minOrderAmount) ? { code: 'MIN_ORDER_AMOUNT', amount: minOrderAmount, message: 'შეკვეთის თანხა მინიმალურზე ნაკლებია' } : null;

  return {
    lines,
    hasIssues: lines.some((l) => l.issue),
    orderIssue,
    originalTotal,
    itemsTotal,
    productDiscount: sumMoney([originalTotal, -itemsTotal]),
    bundles,
    bundleDiscount,
    promo,
    promotions: applied.map(({ code, title, titleEn, kind, type, amount, automatic: auto = false }) => ({ code, title, titleEn, kind, type, amount, automatic: auto })),
    promoDiscount,
    subtotal,
    deliveryOptions,
    delivery: chosen,
    deliveryIssue,
    pickup,
    total: sumMoney([subtotal, chosen?.cost || 0]),
    currency: CURRENCY,
  };
};

module.exports = { quoteCart, normalizeLines, customerOrders, usedCode };
