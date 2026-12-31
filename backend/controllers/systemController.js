/* სისტემის მდგომარეობა — მხოლოდ system.view. საიდუმლო მნიშვნელობა არასდროს ბრუნდება, მხოლოდ მითითებულია თუ არა */
const asyncHandler = require('express-async-handler');
const mongoose = require('mongoose');
const NotificationDelivery = require('../models/NotificationDelivery');
const NotificationEvent = require('../models/NotificationEvent');
const Order = require('../models/Order');
const PaymentTransaction = require('../models/PaymentTransaction');
const PaymentEvent = require('../models/PaymentEvent');
const { version } = require('../package.json');
const { requestStats } = require('../middleware/requestLog');
const { PAYMENT_BANKS } = require('../constants/checkout');
const { providerName, isConsoleOnly, configErrors } = require('../services/email/config');
const { jobStatus } = require('../services/jobs');
const { RECEIVED } = require('../services/ledger');
const { externalAllowed } = require('../services/marketing/messages');
const { retentionPlan } = require('../services/notifications/retention');
const { banksOf } = require('../services/paymentMethods');
const { getSmsProvider } = require('../services/sms');
const { storeConfig } = require('../services/storeSettings');
const { describeProxy } = require('../utils/proxy');

const DAY = 24 * 60 * 60 * 1000;
const ping = async () => {
  const started = Date.now();
  try {
    await mongoose.connection.db.command({ ping: 1 });
    return { ok: true, ms: Date.now() - started };
  } catch {
    return { ok: false, ms: Date.now() - started };
  }
};
const unpaid = { 'payment.method': { $in: ['card', 'bank_transfer'] }, 'payment.status': { $nin: RECEIVED }, status: 'pending' };

const getHealth = asyncHandler(async (req, res) => {
  const now = Date.now();
  const settings = await storeConfig();
  const [database, jobs, deliveries, oldest, events, withoutDeadline, overdue, exceptions, lastPayment, lastCallback, notifications] = await Promise.all([
    ping(), jobStatus(now),
    NotificationDelivery.aggregate([{ $match: { $or: [{ status: { $in: ['queued', 'processing', 'retry'] } }, { createdAt: { $gte: new Date(now - 7 * DAY) } }] } }, { $group: { _id: { status: '$status', error: '$error' }, n: { $sum: 1 } } }]),
    NotificationDelivery.findOne({ status: { $in: ['queued', 'retry'] }, nextAttemptAt: { $lte: new Date(now) } }).sort('nextAttemptAt').select('nextAttemptAt').lean(),
    NotificationEvent.aggregate([{ $match: { status: { $in: ['pending', 'failed'] } } }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
    Order.countDocuments({ ...unpaid, reservationExpiresAt: { $exists: false } }),
    Order.countDocuments({ ...unpaid, reservationExpiresAt: { $lt: new Date(now - 30 * 60 * 1000) } }),
    PaymentTransaction.countDocuments({ 'exception.at': { $exists: true }, 'exception.resolvedAt': null }),
    PaymentTransaction.findOne({ status: { $in: RECEIVED }, method: 'card' }).sort('-paidAt').select('paidAt').lean(),
    PaymentEvent.findOne().sort('-createdAt').select('createdAt').lean(),
    retentionPlan(),
  ]);
  const status = {};
  const errors = {};
  for (const { _id, n } of deliveries) {
    status[_id.status] = (status[_id.status] || 0) + n;
    if (_id.error && ['failed', 'retry'].includes(_id.status)) errors[_id.error] = (errors[_id.error] || 0) + n;
  }
  const banks = new Map(banksOf({}).map((b) => [b.id, b]));
  const memory = process.memoryUsage();
  res.set('Cache-Control', 'no-store').json({
    checkedAt: new Date(now),
    status: !database.ok || jobs.some((j) => j.status === 'failed') || overdue ? 'attention' : 'ok',
    build: { version, commit: (process.env.RENDER_GIT_COMMIT || '').slice(0, 12) || null, node: process.version, environment: process.env.NODE_ENV || 'development' },
    server: { uptimeSeconds: Math.round(process.uptime()), memoryMb: Math.round(memory.rss / 1024 / 1024), ...requestStats() },
    database, jobs,
    queue: { status, errors, oldestWaiting: oldest?.nextAttemptAt || null, events: Object.fromEntries(events.map((e) => [e._id, e.n])) },
    orders: { unpaidWithoutDeadline: withoutDeadline, overdue },
    payments: { banks: Object.entries(PAYMENT_BANKS).map(([id, b]) => ({ id, name: b.name, latin: b.latin, mode: banks.get(id)?.mode || null })), openExceptions: exceptions, lastPaidAt: lastPayment?.paidAt || null, lastCallbackAt: lastCallback?.createdAt || null },
    messaging: { email: { provider: providerName(), consoleOnly: isConsoleOnly(), configured: isConsoleOnly() || configErrors().length === 0 }, sms: { configured: Boolean(getSmsProvider()), test: Boolean(getSmsProvider()?.isTest) }, marketingExternal: externalAllowed(settings) },
    notifications, proxy: describeProxy(req),
  });
});

module.exports = { getHealth };
