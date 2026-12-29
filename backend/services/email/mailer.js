const nodemailer = require('nodemailer');
const { BRAND_NAME } = require('../../constants/brand');

/*
 * ერთადერთი ელ. ფოსტის სერვისი — ყველა წერილი (ვერიფიკაცია, შეკვეთის დადასტურება ...) იგზავნება
 * ერთი transporter-ით და ერთი გამგზავნით. განსხვავდება მხოლოდ თემა და შაბლონი (templates.js).
 *
 * გამგზავნი: "Arigato" <SMTP_USER> — მისამართი არასდროს იქმნება დინამიკურად. Gmail SMTP-ის
 * შემთხვევაში From უნდა იყოს იგივე ანგარიში, რომლითაც ავტორიზაცია ხდება (წინააღმდეგ შემთხვევაში
 * Gmail გადაწერს From-ს და DMARC-ის შესაბამისობა ირღვევა).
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
const recipientDomain = (to) => `*@${String(to).split('@')[1] || '?'}`;

const isLogOnly = () =>
  process.env.EMAIL_DELIVERY === 'log' || !(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);

/** production-ში კოდი კონსოლში არ უნდა დაიბეჭდოს: SMTP-ის გარეშე წერილით დადასტურება მიუწვდომელია */
const canDeliver = () => !isLogOnly() || process.env.NODE_ENV !== 'production';

let transporter = null;
const getTransporter = () => {
  if (isLogOnly()) return null;
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT) || 587,
      secure: process.env.SMTP_SECURE === 'true',
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
      connectionTimeout: 10000,
      socketTimeout: 15000,
    });
  }
  return transporter;
};

/** გამგზავნის იდენტობა — ყველა წერილისთვის ერთი და იგივე */
const senderIdentity = () => ({
  from: { name: BRAND_NAME, address: process.env.SMTP_USER },
  // არასავალდებულო: პასუხები სხვა (მაგ. support@) მისამართზე
  ...(process.env.EMAIL_REPLY_TO ? { replyTo: process.env.EMAIL_REPLY_TO } : {}),
});

/**
 * ელ. წერილის გაგზავნა. შეცდომას არ აგდებს — აბრუნებს { sent, mock?, messageId?, error? }.
 * თითოეულ გაგზავნაზე ერთი მცდელობა (ავტომატური განმეორება არ ხდება).
 *
 * @param {object} p
 * @param {string} p.type    — წერილის ტიპი ლოგისთვის ('verification', 'order_confirmation' ...)
 * @param {string} p.to
 * @param {string} p.subject
 * @param {string} p.html
 * @param {string} [p.text]  — plain-text ვერსია; თუ არ არის, იქმნება HTML-დან
 */
/** საბოლოო წერილი (nodemailer-ის ფორმატით) — ყველა ტიპისთვის ერთნაირი ჰედერები და multipart/alternative */
const buildMessage = ({ to, subject, html, text }) => ({
  ...senderIdentity(),
  to,
  subject,
  text: text || htmlToText(html),
  html,
});

const sendEmail = async ({ type = 'generic', ...content }) => {
  const message = buildMessage(content);
  const { to } = message;
  const t = getTransporter();

  if (!t) {
    // SMTP-ის გარეშე (development / EMAIL_DELIVERY=log) კონსოლი არის „მიწოდების არხი" — სრული ტექსტი იბეჭდება
    console.log(`\n======================================\n[MOCK EMAIL] type=${type}\nTo: ${to}\nSubject: ${message.subject}\n\n${message.text}\n======================================\n`);
    return { sent: false, mock: true };
  }

  try {
    const info = await t.sendMail(message);
    console.log(
      `[email] type=${type} to=${recipientDomain(to)} result=sent messageId=${info.messageId} response="${String(info.response || '').slice(0, 120)}"`
    );
    return { sent: true, messageId: info.messageId };
  } catch (error) {
    console.error(
      `[email] type=${type} to=${recipientDomain(to)} result=failed code=${error.code || '-'} responseCode=${error.responseCode || '-'} error="${error.message}"`
    );
    return { sent: false, error: error.message };
  }
};

module.exports = { canDeliver, sendEmail, buildMessage, htmlToText };
