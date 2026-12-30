/*
 * Bank of Georgia — Payments API (hosted payment page).
 *
 * საჭირო .env ცვლადები:  BOG_CLIENT_ID, BOG_CLIENT_SECRET
 * არასავალდებულო:         BOG_AUTH_URL, BOG_API_URL (თუ ბანკი სხვა მისამართს მოგცემთ, მაგ. სატესტოს)
 *
 * ⚠️ ენდპოინტები და ველები აღებულია BOG-ის საჯარო დოკუმენტაციიდან. live-ზე გაშვებამდე
 * გადაამოწმეთ მერჩანტის დოკუმენტაციასთან (https://api.bog.ge/docs) და ბანკის სატესტო გარემოში.
 */
const crypto = require('crypto');
const { requestJson, createTokenCache } = require('./http');

const AUTH_URL = process.env.BOG_AUTH_URL || 'https://oauth2.bog.ge/auth/realms/bog/protocol/openid-connect/token';
const API_URL = process.env.BOG_API_URL || 'https://api.bog.ge/payments/v1';

const isConfigured = () => Boolean(process.env.BOG_CLIENT_ID && process.env.BOG_CLIENT_SECRET);

const getToken = createTokenCache(async () => {
  const basic = Buffer.from(`${process.env.BOG_CLIENT_ID}:${process.env.BOG_CLIENT_SECRET}`).toString('base64');
  const data = await requestJson(AUTH_URL, {
    method: 'POST',
    headers: { Authorization: `Basic ${basic}` },
    form: { grant_type: 'client_credentials' },
  });
  return { token: data.access_token, expiresIn: data.expires_in };
});

/*
 * კალათის ხაზები. შეკვეთის დონის ფასდაკლებისას (პრომოკოდი, კომპლექტი) თანხა ნაწილდება ხაზებზე
 * თეთრამდე ზუსტად, რომ ხაზების ჯამი + მიწოდება = total_amount.
 */
const buildBasket = (order) => {
  const discount = (order.discounts?.bundle || 0) + (order.discounts?.promo || 0) + (order.discounts?.exchange || 0);
  if (!discount) {
    return order.items.map((i) => ({
      product_id: String(i.product),
      description: i.name.slice(0, 100),
      quantity: i.quantity,
      unit_price: i.price,
    }));
  }
  const gross = order.items.map((i) => Math.round(i.price * i.quantity * 100));
  const sum = gross.reduce((a, b) => a + b, 0);
  let left = Math.round(discount * 100);
  return order.items.map((i, index) => {
    const share = index === order.items.length - 1 ? left : Math.min(left, Math.round((gross[index] / sum) * discount * 100));
    left -= share;
    return {
      product_id: String(i.product),
      description: `${i.name} × ${i.quantity}`.slice(0, 100),
      quantity: 1,
      unit_price: (gross[index] - share) / 100,
    };
  });
};

const createPayment = async ({ order, amount, currency, returnUrl, callbackUrl }) => {
  const token = await getToken();
  const data = await requestJson(`${API_URL}/ecommerce/orders`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Accept-Language': 'ka',
      'Idempotency-Key': crypto.randomUUID(),
    },
    body: {
      callback_url: callbackUrl,
      external_order_id: order.orderNumber,
      purchase_units: {
        currency,
        total_amount: amount,
        basket: buildBasket(order),
        ...(order.delivery?.cost > 0 ? { delivery: { amount: order.delivery.cost } } : {}),
      },
      redirect_urls: { success: returnUrl('success'), fail: returnUrl('fail') },
    },
  });
  return { sessionId: data.id, paymentUrl: data._links?.redirect?.href };
};

// BOG order_status.key -> ჩვენი სტატუსი
const STATUS_MAP = {
  completed: 'paid',
  processing: 'processing',
  rejected: 'failed',
  blocked: 'failed',
  refunded: 'failed',
  refunded_partially: 'failed',
};

const numeric = (v) => (v === undefined || v === null || v === '' || !Number.isFinite(Number(v)) ? undefined : Number(v));

const getPaymentStatus = async (sessionId) => {
  const token = await getToken();
  const data = await requestJson(`${API_URL}/receipt/${encodeURIComponent(sessionId)}`, {
    headers: { Authorization: `Bearer ${token}`, 'Accept-Language': 'ka' },
  });
  const key = data.order_status?.key;
  const detail = data.payment_detail || {};
  const masked = detail.payer_identifier || '';
  return {
    status: STATUS_MAP[key] || 'pending',
    transactionId: detail.transaction_id,
    card: masked ? { brand: detail.card_type, last4: masked.slice(-4) } : undefined,
    message: data.reject_reason || undefined,
    amount: numeric(data.purchase_units?.request_amount),
    currency: data.purchase_units?.currency_code || undefined,
    orderRef: data.external_order_id || undefined,
  };
};

// callback-ის სხეულიდან მხოლოდ ID-ს ვიღებთ — სტატუსს ყოველთვის API-ით ვამოწმებთ
const extractSessionId = (body) => body?.body?.order_id || body?.order_id || null;

/**
 * callback-ის ხელმოწერა: SHA256withRSA, ჰედერი Callback-Signature. ბანკის საჯარო გასაღები — BOG_CALLBACK_PUBLIC_KEY (PEM).
 * null — გასაღები მითითებული არ არის: შეტყობინება მხოლოდ მინიშნებაა, სტატუსს მაინც ბანკის API ადასტურებს
 */
const verifySignature = (rawBody, headers) => {
  const key = String(process.env.BOG_CALLBACK_PUBLIC_KEY || '').replace(/\\n/g, '\n').trim();
  if (!key) return null;
  try {
    return crypto.createVerify('RSA-SHA256').update(rawBody).verify(key, String(headers['callback-signature'] || ''), 'base64');
  } catch {
    return false;
  }
};

module.exports = { verifySignature, buildBasket, id: 'BOG', isConfigured, createPayment, getPaymentStatus, extractSessionId };
