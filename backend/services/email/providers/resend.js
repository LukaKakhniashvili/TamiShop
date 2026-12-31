const { BRAND_NAME } = require('../../../constants/brand');
const { EMAIL_ERRORS, EmailError } = require('../errors');

/*
 * Resend — HTTPS REST API (პორტი 443; Render Free SMTP პორტებს ბლოკავს).
 * https://resend.com/docs/api-reference/emails/send-email
 * მისამართი მუდმივია, რომ API გასაღები სხვა სერვერზე არასდროს გაიგზავნოს.
 */
const API_URL = 'https://api.resend.com/emails';
const TIMEOUT_MS = 10000;
const ADDRESS_RE = /^[^\s@<>"',;:]+@[^\s@<>"',;:]+\.[^\s@<>"',;:]+$/;

const env = (name) => (process.env[name] || '').trim();
const configErrors = () => [
  ...(/^re_[\w-]{8,}$/.test(env('RESEND_API_KEY')) ? [] : ['RESEND_API_KEY']),
  ...(ADDRESS_RE.test(env('RESEND_FROM_EMAIL')) ? [] : ['RESEND_FROM_EMAIL']),
];
const sender = () => ({ name: env('RESEND_FROM_NAME').replace(/[<>"\r\n]/g, '') || BRAND_NAME, address: env('RESEND_FROM_EMAIL') });

/** Resend ერთსა და იმავე validation_error-ს სხვადასხვა მიზეზზე აბრუნებს — ტექსტი მხოლოდ კატეგორიის დასადგენად იკითხება */
const classify = (status, name, message) => {
  if (/quota_exceeded$/.test(name)) return EMAIL_ERRORS.QUOTA;
  if (status === 429) return EMAIL_ERRORS.RATE_LIMIT;
  if (status === 401 || /api_key|invalid_permission/.test(name) || /api key/i.test(message)) return EMAIL_ERRORS.AUTH;
  if (status === 403 && /testing emails|own email address/i.test(message)) return EMAIL_ERRORS.RESTRICTED;
  if (/domain is not verified|verify (your|a) domain/i.test(message)) return EMAIL_ERRORS.DOMAIN;
  if (/from_address/.test(name) || /[`'"]from[`'"]/i.test(message)) return EMAIL_ERRORS.SENDER;
  if (/[`'"]to[`'"]/i.test(message)) return EMAIL_ERRORS.RECIPIENT;
  return EMAIL_ERRORS.PROVIDER;
};

/** ერთი მოთხოვნა, განმეორების გარეშე. დაბრუნება ნიშნავს, რომ Resend-მა წერილი მიიღო — არა მიმღებამდე მისვლას */
const send = async ({ to, subject, html, text, replyTo, idempotencyKey, headers }) => {
  const from = sender();
  let res;
  let data;
  try {
    res = await fetch(API_URL, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        Authorization: `Bearer ${env('RESEND_API_KEY')}`,
        'Content-Type': 'application/json',
        'User-Agent': 'arigato-backend/1.0', // Resend ამის გარეშე 403-ს აბრუნებს
        ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
      },
      body: JSON.stringify({ from: `${from.name} <${from.address}>`, to: [to], subject, html, text, ...(replyTo ? { reply_to: replyTo } : {}), ...(headers ? { headers } : {}) }),
    });
    const body = await res.text();
    try {
      data = JSON.parse(body);
    } catch {
      data = null; // პროქსის HTML პასუხი
    }
  } catch (err) {
    if (err.name === 'TimeoutError') throw new EmailError(EMAIL_ERRORS.TIMEOUT, 'TIMEOUT');
    throw new EmailError(EMAIL_ERRORS.NETWORK, err.cause?.code);
  }
  if (!res.ok) {
    const name = String(data?.name || '');
    throw new EmailError(classify(res.status, name, String(data?.message || '')), name ? `${res.status}:${name}` : res.status);
  }
  if (!data?.id) throw new EmailError(EMAIL_ERRORS.PROVIDER, `${res.status}:no_message_id`);
  return { messageId: data.id };
};

module.exports = { configErrors, sender, send };
