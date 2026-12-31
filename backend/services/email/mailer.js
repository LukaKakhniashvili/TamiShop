const { providerName, getProvider, isConsoleOnly, configErrors, canDeliver } = require('./config');
const { EMAIL_ERRORS, EmailError } = require('./errors');

/*
 * ერთადერთი ელ. ფოსტის სერვისი — ყველა წერილი (ვერიფიკაცია, შეკვეთის დადასტურება ...) აქედან იგზავნება.
 * პროვაიდერს (SMTP ან Resend) EMAIL_PROVIDER ირჩევს: config.js, providers/. დანარჩენი კოდი პროვაიდერს
 * პირდაპირ არ იძახებს. განსხვავდება მხოლოდ თემა და შაბლონი (templates.js).
 */

const decodeEntities = (s) =>
  s
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');

// ტექსტური ვერსია HTML-დან — გამოიყენება, თუ შაბლონი საკუთარ text-ს არ აწვდის
const htmlToText = (html) =>
  decodeEntities(
    html
      .replace(/<head[\s\S]*?<\/head>/gi, '')
      .replace(/<style[\s\S]*?<\/style>/gi, '')
      .replace(/<div[^>]*display:none[\s\S]*?<\/div>/gi, '')
      .replace(/<(br|\/p|\/tr|\/h\d|\/div)>/gi, '\n')
      .replace(/<[^>]*>/g, '')
  )
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim();

// ლოგში მხოლოდ მიმღების დომენი — სრული მისამართი პერსონალური მონაცემია
const maskRecipient = (to) => `*@${String(to).split('@')[1] || '?'}`;

// ზუსტად ერთი მისამართი — სია, სახელი ან ჰედერის ჩამატება დაუშვებელია
const ADDRESS_RE = /^[^\s@<>"(),;:[\]\\]+@[^\s@<>"(),;:[\]\\]+\.[^\s@<>"(),;:[\]\\]+$/;

/** სტრუქტურირებული ლოგი: თემა, ტექსტი, კოდები, ბმულები და პროვაიდერის შეტყობინება აქ არასდროს ხვდება */
const logResult = (result, { type, to, code, providerCode, messageId }) => {
  const line = JSON.stringify({ event: 'email', type, provider: providerName(), to: maskRecipient(to), result, code, providerCode, messageId, at: new Date().toISOString() });
  if (result === 'accepted') console.log(line);
  else console.error(line);
};

/**
 * ელ. წერილის გაგზავნა. შეცდომას არ აგდებს — აბრუნებს { sent, mock?, messageId?, error? }.
 * sent: true ნიშნავს, რომ პროვაიდერმა წერილი მიიღო; error — EMAIL_ERRORS-ის კოდი.
 * თითოეულ გაგზავნაზე ერთი მცდელობა: არც განმეორება ხდება, არც სხვა პროვაიდერზე გადართვა.
 *
 * @param {object} p
 * @param {string} p.type    — წერილის ტიპი ლოგისთვის ('verification', 'order_confirmation' ...)
 * @param {string} p.to
 * @param {string} p.subject
 * @param {string} p.html
 * @param {string} [p.text]  — plain-text ვერსია; თუ არ არის, იქმნება HTML-დან
 * @param {object} [p.headers] — მხოლოდ კოდიდან (List-Unsubscribe)
 * @param {string} [p.idempotencyKey] — ერთი მოვლენის წერილი მეორედ არ იგზავნება (Resend, 24 საათი)
 */
const sendEmail = async ({ type = 'generic', to, subject, html, text, idempotencyKey, headers }) => {
  const message = { to, subject, html, text: text || htmlToText(html), replyTo: process.env.EMAIL_REPLY_TO || undefined, idempotencyKey, headers };

  if (isConsoleOnly()) {
    // development / test: კონსოლი არის „მიწოდების არხი" — სრული ტექსტი იბეჭდება
    console.log(`\n======================================\n[MOCK EMAIL] type=${type}\nTo: ${to}\nSubject: ${subject}\n\n${message.text}\n======================================\n`);
    return { sent: false, mock: true };
  }

  try {
    if (configErrors().length) throw new EmailError(EMAIL_ERRORS.NOT_CONFIGURED);
    if (typeof to !== 'string' || !ADDRESS_RE.test(to)) throw new EmailError(EMAIL_ERRORS.RECIPIENT);
    const { messageId } = await getProvider().send(message);
    logResult('accepted', { type, to, messageId });
    return { sent: true, messageId };
  } catch (err) {
    const code = err instanceof EmailError ? err.code : EMAIL_ERRORS.PROVIDER;
    logResult('failed', { type, to, code, providerCode: err instanceof EmailError ? err.providerCode : undefined });
    return { sent: false, error: code };
  }
};

module.exports = { canDeliver, sendEmail, htmlToText };
