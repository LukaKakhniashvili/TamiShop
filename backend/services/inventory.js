const Product = require('../models/Product');
const InventoryMovement = require('../models/InventoryMovement');
const { ADJUSTMENTS, DEFAULT_LOW_STOCK, MAX_QUANTITY, MAX_STOCK } = require('../constants/inventory');
const { variantLabel } = require('./variantLabel');
const { httpError } = require('../utils/helpers');

/*
 * მარაგის ერთადერთი სერვისი: ხელით კორექტირება, პროდუქტის ფორმა, შეკვეთა და იმპორტი რაოდენობას მხოლოდ აქედან ცვლის.
 *
 *   on-hand    stockQuantity      ფაქტობრივად საწყობში; null — არ აღირიცხება
 *   reserved   reservedQuantity   აქტიურ შეკვეთებზე დაჯავშნილი
 *   available  on-hand − reserved
 *
 * ყოველი ცვლილება ტრანზაქციაშია და ისტორიაში იწერება (inventory_movements). ვარიანტებიანი პროდუქტის რაოდენობა ვარიანტების ჯამია.
 */
const isTracked = (item) => item.stockQuantity !== null && item.stockQuantity !== undefined;
const reservedOf = (item) => item.reservedQuantity || 0;
const availableOf = (item) => (isTracked(item) ? Math.max(0, item.stockQuantity - reservedOf(item)) : null);
/** შეიძლება თუ არა ყიდვა: აღრიცხვისას რაოდენობით, სხვა შემთხვევაში — გადამრთველით */
const isAvailable = (item) => (isTracked(item) ? availableOf(item) > 0 : item.inStock !== false);

const thresholdOf = (item, product, storeThreshold = DEFAULT_LOW_STOCK) => item.lowStockThreshold ?? product?.lowStockThreshold ?? storeThreshold;
const stockStatus = (item, threshold) => {
  if (!isTracked(item)) return 'not_tracked';
  const available = availableOf(item);
  return available <= 0 ? 'out_of_stock' : available <= threshold ? 'low_stock' : 'in_stock';
};

/** ვარიანტებიდან გამოითვლება პროდუქტის რაოდენობა, რეზერვი და ხელმისაწვდომობა. ცვლის გადაცემულ დოკუმენტს */
const deriveStock = (product) => {
  if (product.variants?.length) {
    const active = product.variants.filter((v) => v.isActive !== false);
    const tracked = active.filter(isTracked);
    product.stockQuantity = tracked.length || !active.length ? tracked.reduce((s, v) => s + v.stockQuantity, 0) : null;
    product.reservedQuantity = tracked.reduce((s, v) => s + reservedOf(v), 0);
    product.inStock = active.some(isAvailable);
  } else if (isTracked(product)) product.inStock = availableOf(product) > 0;
  return product;
};

/** მაღაზიისთვის: შიდა რაოდენობები (რეზერვი, ზღვარი) არ ჩანს, stockQuantity ხელმისაწვდომი რაოდენობაა */
const publicStock = (product, storeThreshold) => {
  const convert = ({ reservedQuantity, lowStockThreshold, stockUpdatedAt, ...item }) => {
    const source = { ...item, reservedQuantity, lowStockThreshold };
    const status = stockStatus(source, thresholdOf(source, product, storeThreshold));
    const available = availableOf(source);
    return { ...item, stockQuantity: available === null ? null : Math.min(available, MAX_QUANTITY), stockStatus: status === 'not_tracked' ? (isAvailable(source) ? 'in_stock' : 'out_of_stock') : status };
  };
  const { translationStatus, ...rest } = convert(product);
  return { ...rest, ...(product.variants ? { variants: product.variants.map(convert) } : {}) };
};

const quantityError = (message, code, details) => httpError(code === 'STOCK_INVALID' ? 400 : 409, message, { code, ...details });
const assertQuantity = (value) => {
  if (!Number.isInteger(value) || value < 0 || value > MAX_STOCK) throw quantityError(`რაოდენობა უნდა იყოს მთელი რიცხვი 0-დან ${MAX_STOCK}-მდე`, 'STOCK_INVALID');
  return value;
};
const assertNotBelowReserved = (quantity, reserved, name) => {
  if (quantity < reserved) throw quantityError(`${name ? `${name}: ` : ''}მარაგი ვერ იქნება დაჯავშნილ რაოდენობაზე (${reserved}) ნაკლები`, 'STOCK_RESERVED', { reserved });
};

const displayName = (product, variant) => [product.name, variantLabel(variant)].filter(Boolean).join(' - ');
const movement = (product, variant, fields) => ({ product: product._id, variant: variant?._id || null, sku: (variant ? variant.sku : product.sku) || '', name: displayName(product, variant), ...fields });
const writeMovements = (rows, session) => (rows.length ? InventoryMovement.create(rows, { session, ordered: true }) : []);

/** პროდუქტი და ის ერთეული (ვარიანტი ან თვითონ პროდუქტი), რომელსაც მარაგი აქვს */
const loadTarget = async ({ productId, variantId }, session) => {
  const product = await Product.findById(productId).session(session);
  if (!product) throw httpError(404, 'პროდუქტი ვერ მოიძებნა');
  const variant = variantId ? product.variants.id(variantId) : null;
  if (variantId ? !variant : product.variants.length) throw httpError(400, 'აირჩიეთ პროდუქტის კონკრეტული ვარიანტი', { code: 'VARIANT_REQUIRED' });
  return { product, variant, item: variant || product };
};
// მარაგის ცვლილება პროდუქტის რედაქტირება არ არის — updatedAt უცვლელია
const saveStock = (product, session) => deriveStock(product).save({ session, timestamps: false, validateModifiedOnly: true });

/** რას მოგვცემს კორექტირება: { change, quantity } — ფანჯრის წინასწარი ნახვაც და შესრულებაც ამას იყენებს */
const resolveAdjustment = (item, type, amount) => {
  const rule = ADJUSTMENTS[type];
  if (!rule) throw quantityError('აირჩიეთ კორექტირების ტიპი', 'STOCK_INVALID');
  assertQuantity(amount);
  if (type === 'opening' && isTracked(item)) throw quantityError('საწყისი მარაგი უკვე მითითებულია - გამოიყენეთ კორექცია', 'STOCK_TRACKED');
  if (type !== 'opening' && !isTracked(item)) throw quantityError('რაოდენობა ჯერ არ აღირიცხება - მიუთითეთ საწყისი მარაგი', 'STOCK_NOT_TRACKED');
  if (rule.direction && !amount) throw quantityError('რაოდენობა უნდა იყოს 0-ზე მეტი', 'STOCK_INVALID');
  const current = item.stockQuantity ?? 0;
  const quantity = rule.direction ? current + rule.direction * amount : amount;
  if (quantity < 0) throw quantityError(`მარაგშია მხოლოდ ${current} - ამდენის ჩამოწერა შეუძლებელია`, 'STOCK_NEGATIVE', { current });
  assertQuantity(quantity);
  assertNotBelowReserved(quantity, reservedOf(item));
  return { change: quantity - current, quantity };
};

/** უკვე შესრულებული მოქმედება მეორედ არ სრულდება */
const alreadyDone = (idempotencyKey, session) => (idempotencyKey ? InventoryMovement.findOne({ idempotencyKey }).session(session) : null);

/** context: { reason, comment, source, staff, staffName, importBatch, idempotencyKey, movementType } */
const adjustStock = async (target, { type, quantity: amount, expected }, { movementType, ...context }, session) => {
  const { product, variant, item } = await loadTarget(target, session);
  // თანამშრომელი ხედავდა სხვა რაოდენობას — შედეგი მისთვის მოულოდნელი იქნებოდა
  if (expected !== undefined && (item.stockQuantity ?? null) !== expected) throw quantityError('მარაგი ამასობაში შეიცვალა. განაახლეთ და სცადეთ თავიდან.', 'STOCK_CHANGED', { current: item.stockQuantity ?? null });
  const { change, quantity } = resolveAdjustment(item, type, amount);
  const previousQuantity = item.stockQuantity ?? null;
  const reserved = reservedOf(item);
  item.stockQuantity = quantity;
  item.stockUpdatedAt = new Date();
  await saveStock(product, session);
  const [row] = await writeMovements([movement(product, variant, { type: movementType || type, change, previousQuantity, newQuantity: quantity, previousReserved: reserved, newReserved: reserved, ...context })], session);
  return { product, variant, movement: row };
};

/** აღრიცხვის გამორთვა: რჩება მხოლოდ „მარაგშია / ამოწურულია". ჩართვა საწყისი რაოდენობითაა (opening) */
const disableTracking = async (target, context, session) => {
  const { product, variant, item } = await loadTarget(target, session);
  if (!isTracked(item)) return { product, variant, movement: null };
  if (reservedOf(item)) throw quantityError(`აქტიურ შეკვეთებზე დაჯავშნილია ${reservedOf(item)} ცალი - აღრიცხვა ვერ გაითიშება`, 'STOCK_RESERVED', { reserved: reservedOf(item) });
  const previousQuantity = item.stockQuantity;
  item.inStock = previousQuantity > 0;
  item.stockQuantity = null;
  item.stockUpdatedAt = new Date();
  await saveStock(product, session);
  const [row] = await writeMovements([movement(product, variant, { type: 'tracking_off', change: -previousQuantity, previousQuantity, newQuantity: null, ...context })], session);
  return { product, variant, movement: row };
};

/**
 * პროდუქტის ფორმიდან და იმპორტიდან მიღებული რაოდენობები: before (snapshot) → product. product ჯერ არ შენახულა.
 * adjustmentType — რა ტიპით ჩაიწეროს უკვე აღრიცხული რაოდენობის ცვლილება. აბრუნებს ისტორიის ჩანაწერებს; ამოწმებს, რომ დაჯავშნილი რაოდენობა არ დაიკარგოს.
 */
const stockEdits = (before, product, { adjustmentType = 'correction', ...context } = {}) => {
  const rows = [];
  const compare = (previous, item, variant) => {
    const was = previous && isTracked(previous) ? previous.stockQuantity : null;
    const now = item && isTracked(item) ? assertQuantity(item.stockQuantity) : null;
    const reserved = reservedOf(previous || {});
    if (was === now) return;
    const label = displayName(product, variant);
    if (now === null && reserved) throw quantityError(`${label}: აქტიურ შეკვეთებზე დაჯავშნილია ${reserved} ცალი`, 'STOCK_RESERVED', { reserved });
    if (now !== null) assertNotBelowReserved(now, reserved, label);
    if (item) item.stockUpdatedAt = new Date();
    if (was === null && now === 0 && !previous) return; // ახალი ვარიანტი მარაგის გარეშე
    rows.push(movement(product, variant, { type: now === null ? 'tracking_off' : was === null ? 'opening' : adjustmentType, change: (now || 0) - (was || 0), previousQuantity: was, newQuantity: now, previousReserved: reserved, newReserved: reserved, ...context }));
  };
  const existing = product.isNew ? null : before;
  const had = existing?.variants || [];
  if (product.variants?.length) {
    if (!had.length && existing) compare(existing, null, null); // მარტივი პროდუქტი ვარიანტებიანი გახდა
    const known = new Map(had.map((v) => [String(v._id), v]));
    product.variants.forEach((v) => compare(known.get(String(v._id)), v, v));
    const left = new Set(product.variants.map((v) => String(v._id)));
    had.filter((v) => !left.has(String(v._id))).forEach((v) => compare(v, null, v));
  } else {
    had.forEach((v) => compare(v, null, v));
    compare(had.length ? null : existing, product, null);
    if (had.length) product.reservedQuantity = 0;
  }
  return rows;
};
const activeReservations = (product) => (product.variants?.length ? product.variants.reduce((s, v) => s + reservedOf(v), 0) : reservedOf(product));

// ---------------------------------------------------------------- შეკვეთის მოძრაობები

const LINE_EFFECTS = {
  reserve: { onHand: 0, reserved: 1 },
  release: { onHand: 0, reserved: -1 },
  deduct: { onHand: -1, reserved: -1 },
  restock: { onHand: 1, reserved: 0 },
};

/** შეკვეთის ყველა ხაზი ერთად; ერთი წარუმატებელი ხაზი მთელ ტრანზაქციას აუქმებს. key — შეკვეთაზე ერთხელ თითო ტიპი */
const moveOrderStock = async (order, type, { source, reason = '', staff, staffName }, session) => {
  const effect = LINE_EFFECTS[type];
  const missing = [];
  for (const [index, line] of order.items.entries()) {
    if (!line.stockTracked) continue;
    const idempotencyKey = `order:${order._id}:${index}:${type}`;
    if (await alreadyDone(idempotencyKey, session)) continue;
    const product = await Product.findById(line.product).session(session);
    const variant = line.variantId ? product?.variants.id(line.variantId) : null;
    const item = line.variantId ? variant : product;
    if (!item || !isTracked(item)) {
      if (type === 'reserve') throw insufficient(line);
      missing.push(line.sku || line.name); // პროდუქტი წაიშალა ან აღარ აღირიცხება — დასაბრუნებელი აღარაფერია
      continue;
    }
    const previousQuantity = item.stockQuantity;
    const previousReserved = reservedOf(item);
    if (type === 'reserve' && previousQuantity - previousReserved < line.quantity) throw insufficient(line);
    const newQuantity = previousQuantity + effect.onHand * line.quantity;
    const newReserved = previousReserved + effect.reserved * line.quantity;
    if (newQuantity < 0 || newReserved < 0 || newReserved > newQuantity) throw quantityError(`${line.name}: მარაგის ჩანაწერი შეკვეთას არ ემთხვევა`, 'STOCK_MISMATCH');
    item.stockQuantity = newQuantity;
    item.reservedQuantity = newReserved;
    if (effect.onHand) item.stockUpdatedAt = new Date();
    await saveStock(product, session);
    await writeMovements([movement(product, variant, { type, change: newQuantity - previousQuantity, previousQuantity, newQuantity, previousReserved, newReserved, reason, source, staff, staffName, order: order._id, orderNumber: order.orderNumber, idempotencyKey })], session);
  }
  return missing;
};
/** კლიენტის დაბრუნებული საქონელი, ერთხელ თითო ხაზზე. დაზიანებული მხოლოდ ისტორიაში იწერება. false — რაოდენობა არ აღირიცხება */
const restockReturned = async ({ productId, variantId, quantity, sellable }, context, session) => {
  if (await alreadyDone(context.idempotencyKey, session)) return true;
  const product = await Product.findById(productId).session(session);
  const variant = variantId ? product?.variants.id(variantId) : null;
  const item = variantId ? variant : product?.variants.length ? null : product;
  if (!item || !isTracked(item)) return false;
  const previousQuantity = item.stockQuantity;
  const newQuantity = assertQuantity(previousQuantity + (sellable ? quantity : 0));
  const reserved = reservedOf(item);
  if (sellable) {
    item.stockQuantity = newQuantity;
    item.stockUpdatedAt = new Date();
    await saveStock(product, session);
  }
  await writeMovements([movement(product, variant, { type: sellable ? 'return' : 'return_damaged', change: newQuantity - previousQuantity, previousQuantity, newQuantity, previousReserved: reserved, newReserved: reserved, ...context, comment: sellable ? '' : `რაოდენობა: ${quantity}` })], session);
  return true;
};
const insufficient = (line) => httpError(409, `${line.name}: მოთხოვნილი რაოდენობა მარაგში არ არის.`, { code: 'CART_CHANGED' });

module.exports = {
  isTracked, reservedOf, availableOf, isAvailable, thresholdOf, stockStatus, deriveStock, publicStock, resolveAdjustment,
  adjustStock, disableTracking, stockEdits, writeMovements, activeReservations, moveOrderStock, restockReturned, alreadyDone, loadTarget, displayName,
};
