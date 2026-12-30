const mongoose = require('mongoose');

/** წინა ვერსიის შეტყობინებები: სხვა ველები, key-ის გარეშე. სქემის გვერდის ავლით იწერება, როგორც რეალურ ბაზაშია */
const insertLegacyNotifications = async (recipient, count) => {
  const collection = mongoose.connection.collection('notifications');
  await collection.insertMany(Array.from({ length: count }, (_, i) => ({ recipient, type: 'order', source: 'automatic', template: 'order_status', params: { status: 'pending', orderNumber: `L-${i}` }, link: '/profile?tab=orders', read: i % 2 === 0, dedupeKey: `order:${i}`, createdAt: new Date(Date.now() - i * 60000) })));
  return collection.find({ key: { $exists: false } }).sort({ _id: 1 }).toArray();
};

module.exports = { insertLegacyNotifications };
