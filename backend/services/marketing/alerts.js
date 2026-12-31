const Product = require('../../models/Product');
const ProductAlert = require('../../models/ProductAlert');
const User = require('../../models/User');
const { loadCategoryTree } = require('../categoryTree');
const { isAvailable } = require('../inventory');
const { storeConfig } = require('../storeSettings');
const { granted, updateConsent } = require('./consent');
const { queueMarketing, USER_FIELDS } = require('./messages');
const { fromMinor, toMinor } = require('../../utils/money');
const { httpError, isId } = require('../../utils/helpers');

const MAX_ACTIVE = 50;
const TOPIC = { back_in_stock: 'availability', price_drop: 'priceDrop' };
const EVENT = { back_in_stock: 'product.back_in_stock', price_drop: 'product.price_drop' };
const FIELDS = 'name nameEn slug image price isActive category variants stockQuantity reservedQuantity inStock';

/** პროდუქტი ან ვარიანტი, როგორც მაღაზია ხედავს მას; null — აღარ იყიდება */
const targetOf = (product, variantId, tree) => {
  if (!product?.isActive || tree.isHidden(product.category)) return null;
  const variants = (product.variants || []).filter((v) => v.isActive);
  if (variantId) {
    const variant = variants.find((v) => String(v._id) === String(variantId));
    return variant ? { price: variant.price, available: isAvailable(variant) } : null;
  }
  return { price: product.price, available: product.variants?.length ? variants.some(isAvailable) : isAvailable(product) };
};

/** consent: { email: true, ... } — კლიენტის ახლახან მონიშნული არხები; თემაზე თანხმობა თვითონ გამოწერაა */
const createAlert = async (user, body, language) => {
  const { kind } = body;
  if (!Object.hasOwn(TOPIC, String(kind)) || !isId(body.productId) || (body.variantId && !isId(body.variantId))) throw httpError(400, 'მოთხოვნა არასწორია');
  const variantId = body.variantId || null;
  const [product, tree] = await Promise.all([Product.findById(body.productId).select(FIELDS).lean(), loadCategoryTree()]);
  const target = targetOf(product, variantId, tree);
  if (!target) throw httpError(404, 'პროდუქტი ვერ მოიძებნა');
  if (kind === 'back_in_stock' && target.available) throw httpError(409, 'პროდუქტი უკვე მარაგშია', { code: 'ALREADY_AVAILABLE' });

  const channels = ['inApp', 'email', 'sms'];
  const chosen = channels.filter((c) => body.consent?.[c] === true);
  if (!chosen.length && !channels.some((c) => granted(user, c))) throw httpError(409, 'აირჩიეთ, სად მიიღოთ შეტყობინება', { code: 'CONSENT_REQUIRED' });
  const key = { user: user._id, product: product._id, variantId, kind };
  const exists = await ProductAlert.exists({ ...key, status: 'active' });
  if (!exists && (await ProductAlert.countDocuments({ user: user._id, status: 'active' })) >= MAX_ACTIVE) throw httpError(409, `აქტიური შეხსენებების მაქსიმუმია ${MAX_ACTIVE}`, { code: 'ALERT_LIMIT' });
  const changes = Object.fromEntries([...chosen, TOPIC[kind]].filter((k) => !granted(user, k)).map((k) => [k, true]));
  if (Object.keys(changes).length) await updateConsent(user._id, changes, { source: 'product_alert', language });
  try {
    await ProductAlert.updateOne({ ...key, status: 'active' }, { $setOnInsert: { basePrice: target.price } }, { upsert: true });
  } catch (err) {
    if (err.code !== 11000) throw err; // პარალელური გამოწერა: ჩანაწერი უკვე არსებობს
  }
  return ProductAlert.findOne({ ...key, status: 'active' }).lean();
};

/** ვალიდური გადასვლები: მარაგი — მიუწვდომელი → ხელმისაწვდომი; ფასი — გამოწერის ფასზე მინიმუმ X%-ით ნაკლები */
const processAlerts = async () => {
  const { marketing } = await storeConfig();
  const kinds = [marketing.backInStock && 'back_in_stock', marketing.priceDrop && 'price_drop'].filter(Boolean);
  const result = { checked: 0, triggered: 0, notified: 0 };
  if (!kinds.length) return result;
  const tree = await loadCategoryTree();
  const productIds = await ProductAlert.distinct('product', { status: 'active', kind: { $in: kinds } });
  for (let i = 0; i < productIds.length; i += 100) {
    const products = new Map((await Product.find({ _id: { $in: productIds.slice(i, i + 100) } }).select(FIELDS).lean()).map((p) => [String(p._id), p]));
    for await (const alert of ProductAlert.find({ status: 'active', kind: { $in: kinds }, product: { $in: [...products.keys()] } }).lean().cursor()) {
      result.checked += 1;
      const target = targetOf(products.get(String(alert.product)), alert.variantId, tree);
      const limit = fromMinor(Math.floor((toMinor(alert.basePrice) * (100 - marketing.priceDropPercent)) / 100));
      if (!target || (alert.kind === 'back_in_stock' ? !target.available : target.price > limit)) continue;
      const user = await User.findOne({ _id: alert.user, ...User.CUSTOMERS }).select(USER_FIELDS).lean();
      const { queued, blocked } = await queueMarketing({ key: `alert/${alert._id}`, event: EVENT[alert.kind], user, data: { product: alert.product, variantId: alert.variantId, price: target.price } });
      // თანხმობა არსებობს, მაგრამ არხი გამორთულია ან კვირის ლიმიტია — თხოვნა რჩება და შემდეგ ჯერზე ისევ მოწმდება
      if (!queued.length && Object.values(blocked).some((r) => ['CHANNEL_DISABLED', 'MARKETING_DELIVERY_DISABLED', 'FREQUENCY_LIMIT'].includes(r))) continue;
      await ProductAlert.updateOne({ _id: alert._id, status: 'active' }, { $set: queued.length ? { status: 'triggered', triggeredAt: new Date(), triggeredPrice: target.price, closedAt: new Date() } : { status: 'cancelled', closedAt: new Date() } });
      result.triggered += 1;
      if (queued.length) result.notified += 1;
    }
  }
  if (result.notified) require('../notifications/outbox').kick();
  return result;
};

const listAlerts = async (userId) => {
  const alerts = await ProductAlert.find({ user: userId, status: 'active' }).sort('-createdAt').populate('product', 'name nameEn slug image price isActive variants._id variants.price').lean();
  return alerts.filter((a) => a.product).map(({ product, ...a }) => ({ _id: a._id, kind: a.kind, variantId: a.variantId, basePrice: a.basePrice, createdAt: a.createdAt, product: { _id: product._id, name: product.name, nameEn: product.nameEn, slug: product.slug, image: product.image?.startsWith('data:') ? '' : product.image, price: product.variants?.find((v) => String(v._id) === String(a.variantId))?.price ?? product.price } }));
};
const cancelAlert = async (userId, id) => {
  const updated = isId(id) ? await ProductAlert.findOneAndUpdate({ _id: id, user: userId, status: 'active' }, { $set: { status: 'cancelled', closedAt: new Date() } }) : null;
  if (!updated) throw httpError(404, 'ჩანაწერი ვერ მოიძებნა');
};

module.exports = { createAlert, processAlerts, listAlerts, cancelAlert };
