const nodemailer = require('nodemailer');
const { BRAND_NAME } = require('../../../constants/brand');
const { EMAIL_ERRORS, EmailError } = require('../errors');

/*
 * SMTP (Gmail). გამგზავნი: "Arigato" <SMTP_USER> — მისამართი არასდროს იქმნება დინამიკურად. Gmail SMTP-ის
 * შემთხვევაში From უნდა იყოს იგივე ანგარიში, რომლითაც ავტორიზაცია ხდება (წინააღმდეგ შემთხვევაში
 * Gmail გადაწერს From-ს და DMARC-ის შესაბამისობა ირღვევა).
 */

const configErrors = () => ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS'].filter((name) => !process.env[name]);
const sender = () => ({ name: BRAND_NAME, address: process.env.SMTP_USER });

let transporter = null;
const getTransporter = () => {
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

const CODES = {
  EAUTH: EMAIL_ERRORS.AUTH,
  EENVELOPE: EMAIL_ERRORS.RECIPIENT,
  ETIMEDOUT: EMAIL_ERRORS.TIMEOUT,
  ESOCKET: EMAIL_ERRORS.NETWORK,
  ECONNECTION: EMAIL_ERRORS.NETWORK,
  EDNS: EMAIL_ERRORS.NETWORK,
};

const send = async ({ to, subject, html, text, replyTo, headers }) => {
  try {
    const info = await getTransporter().sendMail({ from: sender(), ...(replyTo ? { replyTo } : {}), to, subject, text, html, ...(headers ? { headers } : {}) });
    return { messageId: info.messageId };
  } catch (err) {
    throw new EmailError(CODES[err.code] || EMAIL_ERRORS.PROVIDER, err.responseCode ? `${err.code || 'SMTP'}:${err.responseCode}` : err.code);
  }
};

module.exports = { configErrors, sender, send };
