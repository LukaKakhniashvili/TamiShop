const Notification = require('../../models/Notification');
const { storeConfig } = require('../storeSettings');

const DAY = 24 * 60 * 60 * 1000;
/** მხოლოდ მიმდინარე ფორმატი. წინა ვერსიის შეტყობინებას audience არ აქვს და ავტომატურად არასდროს იშლება */
const expiredFilter = (days, now = Date.now()) => ({ audience: { $in: ['customer', 'staff'] }, createdAt: { $lt: new Date(now - days * DAY) } });
const LEGACY = { audience: { $exists: false }, recipient: { $exists: true } };

const cleanup = async () => {
  const { notificationRetentionDays } = (await storeConfig()).communications;
  const { deletedCount } = await Notification.deleteMany(expiredFilter(notificationRetentionDays));
  return { deleted: deletedCount };
};

/** რა წაიშლებოდა ახლა; არაფერს ცვლის */
const retentionPlan = async () => {
  const { notificationRetentionDays: days } = (await storeConfig()).communications;
  const [expired, total, legacy, oldestLegacy, indexes] = await Promise.all([
    Notification.countDocuments(expiredFilter(days)),
    Notification.countDocuments({ audience: { $exists: true } }),
    Notification.collection.countDocuments(LEGACY),
    Notification.collection.find(LEGACY, { projection: { createdAt: 1 } }).sort({ createdAt: 1 }).limit(1).next(),
    Notification.collection.indexes().catch(() => []),
  ]);
  const ttl = indexes.find((i) => i.expireAfterSeconds !== undefined);
  return {
    days, total, expired, legacy,
    // ძველი ვადიანი ინდექსი წინა ფორმატის ჩანაწერებსაც წაშლის, სანამ მიგრაცია არ მოხსნის
    legacyTtlFrom: ttl && oldestLegacy ? new Date(oldestLegacy.createdAt.getTime() + ttl.expireAfterSeconds * 1000) : null,
  };
};

module.exports = { cleanup, retentionPlan, expiredFilter, LEGACY };
