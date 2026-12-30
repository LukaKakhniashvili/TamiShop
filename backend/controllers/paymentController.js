const crypto = require('crypto');
const asyncHandler = require('express-async-handler');
const PaymentEvent = require('../models/PaymentEvent');
const { RECEIVED, transactionOfSession } = require('../services/ledger');
const { checkMethod } = require('../services/paymentMethods');
const { sandboxAllowed, callbackProvider } = require('../services/payments');
const { loadAccessibleOrder, customerOrder } = require('../services/orderAccess');
const { httpError } = require('../utils/helpers');
const { startCardPayment, syncCardPayment, syncTransaction } = require('../services/orderPayments');
const { getSandboxSession, completeSandboxSession, renderSandboxPage } = require('../services/payments/sandbox');

// შეკვეთა მხოლოდ მისი მფლობელისთვის (ანგარიში ან სტუმრის ტოკენი)
const loadOwnOrder = (req) => loadAccessibleOrder(req, req.params.orderId);

// @desc    ბანკის გადახდის სესიის შექმნა; აბრუნებს მხოლოდ { sessionId, paymentUrl, provider, mode }
// @route   POST /api/payments/:orderId/init   body: { bank?: 'BOG' | 'TBC' }
// @access  Private — მხოლოდ შეკვეთის მფლობელი ანგარიში
const initPayment = asyncHandler(async (req, res) => {
  let order = await loadOwnOrder(req);
  if (!order.user) throw httpError(404, 'შეკვეთა ვერ მოიძებნა');

  if (order.payment?.method !== 'card') {
    res.status(400);
    throw new Error('ამ შეკვეთისთვის ბარათით გადახდა არ არის არჩეული');
  }
  const paid = () => res.status(409).json({ message: 'შეკვეთა უკვე გადახდილია', status: 'paid', order: customerOrder(order) });
  if (RECEIVED.includes(order.payment.status)) return paid();
  if (order.status === 'cancelled') throw httpError(409, 'შეკვეთა გაუქმებულია', { code: 'ORDER_CANCELLED' });

  const bank = req.body?.bank || order.payment.provider;
  const { error } = await checkMethod('card', { bank: bank ?? null });
  if (error) throw httpError(error.field === 'bank' ? 400 : 503, error.message);
  // წინა მცდელობა შეიძლება უკვე გადახდილია და შეტყობინება იგვიანებს — მეორედ გადახდას ვიცილებთ
  if (order.payment.sessionId) {
    try {
      order = await syncCardPayment(order);
    } catch (err) {
      console.error(`[payments] previous session check failed for ${order.orderNumber}:`, err.status || err.message);
    }
    if (RECEIVED.includes(order.payment.status)) return paid();
  }

  try {
    const session = await startCardPayment(order, bank, {
      baseUrl: `${req.protocol}://${req.get('host')}`,
    });
    res.json(session);
  } catch (err) {
    if (err.statusCode) throw err;
    // ბანკის პასუხის დეტალები მხოლოდ სერვერის ლოგში
    console.error(`[payments] ${bank} init failed for ${order.orderNumber}:`, err.status || '', err.data || err.message);
    res.status(err.status === 503 ? 503 : 502).json({
      message: err.status === 503 ? err.message : 'ბანკთან დაკავშირება ვერ მოხერხდა. სცადეთ თავიდან.',
    });
  }
});

// @desc    გადახდის სტატუსი — სერვერი ამოწმებს ბანკთან და საჭიროებისას ადასტურებს შეკვეთას
// @route   GET /api/payments/:orderId/status
// @access  Private / სტუმარი (X-Order-Token)
const getPaymentStatus = asyncHandler(async (req, res) => {
  let order = await loadOwnOrder(req);
  if (order.payment?.status === 'pending' && order.payment.sessionId) {
    try {
      order = await syncCardPayment(order);
    } catch (err) {
      console.error(`[payments] status check failed for ${order.orderNumber}:`, err.status || '', err.data || err.message);
    }
  }
  res.json({ status: order.payment?.status, message: order.payment?.failureReason || undefined, order: customerOrder(order) });
});

/*
 * @desc    ბანკის server-to-server შეტყობინება. შინაარსს არ ვენდობით — ვიღებთ მხოლოდ ID-ს და სტატუსს ბანკის API-ით ვამოწმებთ.
 *          ხელმოწერა მოწმდება, თუ ბანკი მას იყენებს და საჯარო გასაღები მითითებულია. განმეორებული შეტყობინება შედეგს არ ცვლის.
 * @route   POST /api/payments/callback/:bank
 * @access  Public (ბანკი)
 */
const paymentCallback = asyncHandler(async (req, res) => {
  const bank = req.params.bank;
  const provider = callbackProvider(bank);
  if (!provider) throw httpError(404, 'ბილიკი ვერ მოიძებნა');
  const raw = req.rawBody || Buffer.alloc(0);
  const sessionId = String(provider.extractSessionId(req.body) || '').slice(0, 200);
  const eventId = crypto.createHash('sha256').update(`${bank}:`).update(raw).digest('hex');
  const record = (result) => PaymentEvent.updateOne({ _id: eventId }, { $set: { result, lastAt: new Date() } });
  await PaymentEvent.updateOne({ _id: eventId }, { $setOnInsert: { provider: bank, sessionId, result: 'received' }, $set: { lastAt: new Date() }, $inc: { count: 1 } }, { upsert: true, setDefaultsOnInsert: false });

  if (provider.verifySignature?.(raw, req.headers) === false) {
    await record('invalid_signature');
    console.warn(`[payments] ${bank} callback rejected: invalid signature`);
    throw httpError(401, 'ხელმოწერა არასწორია', { code: 'SIGNATURE_INVALID' });
  }
  const transaction = sessionId ? await transactionOfSession(sessionId, bank) : null;
  if (!transaction) {
    await record('unknown_session');
    return res.json({ received: true });
  }
  try {
    await record(await syncTransaction(transaction));
  } catch (err) {
    // 5xx — ბანკი შეტყობინებას მოგვიანებით გაიმეორებს
    console.error(`[payments] callback sync failed for ${transaction.number}:`, err.status || '', err.data || err.message);
    await record('error');
    throw httpError(503, 'სტატუსის გადამოწმება ვერ მოხერხდა', { code: 'PROVIDER_UNAVAILABLE' });
  }
  res.json({ received: true });
});

// ---- სატესტო ბანკის გვერდი (მხოლოდ development) ----

const sandboxGuard = (res) => {
  if (!sandboxAllowed()) {
    res.status(404).send('Not found');
    return false;
  }
  return true;
};

// @route   GET /api/payments/sandbox/:sessionId
const sandboxPage = (req, res) => {
  if (!sandboxGuard(res)) return;
  res.removeHeader('X-Frame-Options'); // იტვირთება გადახდის მოდალის iframe-ში
  const session = getSandboxSession(req.params.sessionId);
  if (!session) return res.status(404).send('სატესტო სესია ვერ მოიძებნა ან ვადა გაუვიდა.');
  res.type('html').send(renderSandboxPage(req.params.sessionId, session));
};

// @route   POST /api/payments/sandbox/:sessionId   form: result=approve|decline|cancel
const sandboxComplete = (req, res) => {
  if (!sandboxGuard(res)) return;
  const returnUrl = completeSandboxSession(req.params.sessionId, req.body?.result);
  if (!returnUrl) return res.status(410).send('სესია უკვე დასრულებულია.');
  // ბანკის მსგავსად — ბრაუზერის გადამისამართება მაღაზიის დაბრუნების გვერდზე
  res.redirect(303, returnUrl);
};

module.exports = { initPayment, getPaymentStatus, paymentCallback, sandboxPage, sandboxComplete };
