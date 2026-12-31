const Notification = require('../../models/Notification');
const { LEGACY } = require('./retention');

/*
 * წინა ვერსიის შეტყობინებები სხვა სქემითაა (recipient, template, params, campaign). ისინი უცვლელად რჩება: აქ მხოლოდ იკითხება და
 * დღევანდელ ფორმატში ითარგმნება. წაუკითხავად არ ითვლება, ხელახლა არ იგზავნება და სხვა მიმღებს არ უჩანს.
 */
const STATUS = {
  processing: ['შეკვეთა მუშავდება', 'Your order is being processed'],
  shipped: ['შეკვეთა გაგზავნილია', 'Your order has been shipped'],
  completed: ['შეკვეთა დასრულებულია', 'Your order has been completed'],
  cancelled: ['შეკვეთა გაუქმებულია', 'Your order has been cancelled'],
};
const TYPES = { order: ['შეკვეთა', 'Order'], marketing: ['სიახლე', 'News'], promotion: ['შეთავაზება', 'Offer'], system: ['სისტემური', 'System'] };
const textOf = (n, campaign) => {
  if (['order_status', 'order_received'].includes(n.template)) {
    const [title, titleEn] = n.template === 'order_received' ? ['შეკვეთა მიღებულია', 'Order received'] : STATUS[n.params?.status] || TYPES.order;
    const number = String(n.params?.orderNumber || n.metadata?.orderNumber || '').slice(0, 40);
    return { title, titleEn, body: number && `შეკვეთა ${number}`, bodyEn: number && `Order ${number}` };
  }
  const source = campaign || n;
  const [title, titleEn] = TYPES[n.type] || TYPES.system;
  const cut = (v, max) => String(v || '').slice(0, max);
  return { title: cut(source.title, 200) || title, titleEn: cut(source.translations?.en?.title, 200) || (source.title ? '' : titleEn), body: cut(source.message, 1000), bodyEn: cut(source.translations?.en?.message, 1000) };
};

const listLegacy = async (userId, { page = 1, limit = 20 } = {}) => {
  const filter = { ...LEGACY, recipient: userId };
  const [rows, total] = await Promise.all([
    Notification.collection.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).toArray(),
    Notification.collection.countDocuments(filter),
  ]);
  const ids = rows.map((r) => r.campaign).filter(Boolean);
  const campaigns = ids.length ? await Notification.db.collection('notificationcampaigns').find({ _id: { $in: ids } }, { projection: { title: 1, message: 1, translations: 1 } }).toArray() : [];
  const byId = new Map(campaigns.map((c) => [String(c._id), c]));
  return {
    total,
    items: rows.map((n) => ({ _id: n._id, event: 'legacy', severity: 'info', ...textOf(n, byId.get(String(n.campaign))), link: n.metadata?.orderId ? { type: 'order', id: String(n.metadata.orderId) } : null, readAt: n.readAt || n.createdAt, createdAt: n.createdAt })),
  };
};

module.exports = { listLegacy };
