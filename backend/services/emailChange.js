const crypto = require('crypto');
const EmailChange = require('../models/EmailChange');
const User = require('../models/User');
const { sendEmailChangeCode, sendEmailChangedNotice } = require('./email/emailService');
const { httpError } = require('../utils/helpers');

/*
 * კლიენტის ელ. ფოსტის შეცვლა: მოქმედი პაროლი (თუ ანგარიშს აქვს) → კოდი ახალ მისამართზე → შეცვლა და შეტყობინება ძველზე.
 * დაკავებული მისამართი მხოლოდ სწორი კოდის შემდეგ ირკვევა, ამიტომ ვინ არის დარეგისტრირებული, აქედან ვერ გაიგებენ.
 */
const TTL_SECONDS = 10 * 60;
const COOLDOWN_SECONDS = 30;
const WINDOW_SECONDS = 60 * 60;
const MAX_SENDS = 5;
const MAX_ATTEMPTS = 5;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const hash = (user, email, code) => crypto.createHmac('sha256', process.env.JWT_SECRET).update(`email-change:${user}:${email}:${code}`).digest('hex');
const same = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

const requestEmailChange = async (user, { email: raw, password }) => {
  const email = String(raw || '').trim().toLowerCase();
  if (!EMAIL_RE.test(email) || email.length > 200) throw httpError(400, 'შეიყვანეთ სწორი ელ. ფოსტა', { fields: { email: 'შეიყვანეთ სწორი ელ. ფოსტა' } });
  if (email === user.email) throw httpError(400, 'ეს თქვენი მიმდინარე ელ. ფოსტაა', { fields: { email: 'ეს თქვენი მიმდინარე ელ. ფოსტაა' } });
  const account = await User.findById(user._id).select('+password');
  if (account.password && !(await account.matchPassword(password))) throw httpError(400, 'პაროლი არასწორია', { code: 'PASSWORD_INVALID', fields: { password: 'პაროლი არასწორია' } });

  const now = Date.now();
  const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  const current = await EmailChange.findOne({ user: user._id }).lean();
  const wait = current ? Math.ceil((current.lastSentAt.getTime() + COOLDOWN_SECONDS * 1000 - now) / 1000) : 0;
  if (wait > 0) throw httpError(429, `ახალი კოდის მოთხოვნა შესაძლებელია ${wait} წამში`, { code: 'RESEND_COOLDOWN', resendAvailableInSeconds: wait });
  const inWindow = current && current.windowStartedAt.getTime() > now - WINDOW_SECONDS * 1000;
  if (inWindow && current.sendCount >= MAX_SENDS) throw httpError(429, 'კოდის მოთხოვნის ლიმიტი ამოიწურა. სცადეთ მოგვიანებით.', { code: 'SEND_LIMIT' });
  const next = { email, codeHash: hash(user._id, email, code), attempts: 0, expiresAt: new Date(now + TTL_SECONDS * 1000), lastSentAt: new Date(now), windowStartedAt: inWindow ? current.windowStartedAt : new Date(now), sendCount: inWindow ? current.sendCount + 1 : 1, purgeAt: new Date(now + WINDOW_SECONDS * 1000) };
  try {
    // lastSentAt ფილტრში: პარალელური მოთხოვნა მეორე წერილს ვერ გააგზავნის
    const saved = await EmailChange.findOneAndUpdate({ user: user._id, ...(current ? { lastSentAt: current.lastSentAt } : { lastSentAt: { $exists: false } }) }, { $set: next }, { upsert: !current, returnDocument: 'after' });
    if (!saved) throw Object.assign(new Error('conflict'), { code: 11000 });
  } catch (err) {
    if (err.code !== 11000) throw err;
    throw httpError(429, `ახალი კოდის მოთხოვნა შესაძლებელია ${COOLDOWN_SECONDS} წამში`, { code: 'RESEND_COOLDOWN', resendAvailableInSeconds: COOLDOWN_SECONDS });
  }
  const result = await sendEmailChangeCode({ to: email, code, expiresInMinutes: TTL_SECONDS / 60 });
  if (!result.sent && !result.mock) {
    await EmailChange.updateOne({ user: user._id }, { $unset: { codeHash: 1 } });
    throw httpError(502, 'კოდის გაგზავნა ვერ მოხერხდა. სცადეთ ცოტა ხანში.', { code: 'EMAIL_FAILED' });
  }
  return { email, expiresInSeconds: TTL_SECONDS, resendAvailableInSeconds: COOLDOWN_SECONDS };
};

const confirmEmailChange = async (user, { code }) => {
  if (typeof code !== 'string' || !/^\d{6}$/.test(code)) throw httpError(400, 'შეიყვანეთ 6-ნიშნა კოდი', { code: 'CODE_FORMAT' });
  const now = new Date();
  // მცდელობა ითვლება შემოწმებამდე
  const request = await EmailChange.findOneAndUpdate({ user: user._id, codeHash: { $exists: true }, expiresAt: { $gt: now }, attempts: { $lt: MAX_ATTEMPTS } }, { $inc: { attempts: 1 } }, { returnDocument: 'after' }).lean();
  if (!request) throw httpError(400, 'კოდის ვადა ამოიწურა. მოითხოვეთ ახალი კოდი.', { code: 'CODE_EXPIRED' });
  if (!same(request.codeHash, hash(user._id, request.email, code))) throw httpError(400, 'კოდი არასწორია', { code: 'CODE_INVALID', attemptsLeft: MAX_ATTEMPTS - request.attempts });
  const consumed = await EmailChange.findOneAndUpdate({ _id: request._id, codeHash: request.codeHash }, { $unset: { codeHash: 1 } });
  if (!consumed) throw httpError(400, 'კოდის ვადა ამოიწურა. მოითხოვეთ ახალი კოდი.', { code: 'CODE_EXPIRED' });
  const taken = () => httpError(409, 'ეს ელ. ფოსტა უკვე გამოიყენება', { code: 'EMAIL_TAKEN' });
  if (await User.exists({ email: request.email, _id: { $ne: user._id } })) throw taken();
  let updated;
  try {
    // ძველი აღდგენის ბმული ძველ მისამართზეა გაგზავნილი — უქმდება
    updated = await User.findOneAndUpdate({ _id: user._id, email: user.email }, { $set: { email: request.email }, $unset: { resetTokenHash: 1, resetTokenExpiresAt: 1 } }, { returnDocument: 'after' });
  } catch (err) {
    if (err.code === 11000) throw taken();
    throw err;
  }
  if (!updated) throw httpError(409, 'მოთხოვნა აღარ მოქმედებს. მოითხოვეთ ახალი კოდი.', { code: 'CODE_EXPIRED' });
  sendEmailChangedNotice({ to: user.email }).catch((err) => console.error('[email] change notice failed:', err.message));
  return updated;
};

module.exports = { requestEmailChange, confirmEmailChange };
