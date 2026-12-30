const crypto = require('crypto');
const PhoneVerification = require('../models/PhoneVerification');
const User = require('../models/User');
const { BRAND_NAME } = require('../constants/brand');
const { getSmsProvider } = require('./sms');
const { httpError } = require('../utils/helpers');
const { normalizePhone, hasRegisteredPhone } = require('../utils/phone');

/*
 * ტელეფონის ნომრის დადასტურება SMS კოდით — checkout-იც და პროფილიც ამას იყენებს.
 * ნომრის პირველადი რეგისტრაცია (register) და შეცვლა (change) ცალკე მიზნებია; მიზანს სერვერი ადგენს.
 */
const CODE_TTL_SECONDS = 180;
const RESEND_COOLDOWN_SECONDS = 30;
const MAX_ATTEMPTS = 5;
const SEND_WINDOW_SECONDS = 60 * 60;
const MAX_SENDS_PER_WINDOW = 5;
const TEST_CODE = '000000';

/** ფიქსირებული კოდი — მხოლოდ OTP_TEST_MODE=true და development/test გარემოში. production-ში არასდროს */
const isOtpTestMode = () => process.env.OTP_TEST_MODE === 'true' && ['development', 'test'].includes(process.env.NODE_ENV);

const generateCode = () => (isOtpTestMode() ? TEST_CODE : String(crypto.randomInt(0, 1000000)).padStart(6, '0'));
const hashCode = (requestId, phone, code) =>
  crypto.createHmac('sha256', process.env.JWT_SECRET).update(`phone-otp:${requestId}:${phone}:${code}`).digest('hex');
const sameHash = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

const secondsUntil = (time, now) => Math.max(0, Math.ceil((time - now) / 1000));
const tooMany = (message, code, wait) => httpError(429, message, { code, resendAvailableInSeconds: wait });
const phoneError = (message, code) => httpError(400, message, { code, fields: { phone: message } });

/** ლოდინის დრო და საათობრივი ლიმიტი ერთი ატომური ოპერაციით — პარალელური მოთხოვნები ზედმეტ SMS-ს ვერ გააგზავნის */
const claimSend = async (userId, fields, now) => {
  const windowOpen = new Date(now - SEND_WINDOW_SECONDS * 1000);
  const base = { ...fields, attempts: 0, lastSentAt: new Date(now), purgeAt: new Date(now + SEND_WINDOW_SECONDS * 1000) };
  const cooled = { user: userId, lastSentAt: { $lte: new Date(now - RESEND_COOLDOWN_SECONDS * 1000) } };
  const inWindow = await PhoneVerification.findOneAndUpdate(
    { ...cooled, windowStartedAt: { $gt: windowOpen }, sendCount: { $lt: MAX_SENDS_PER_WINDOW } },
    { $set: base, $inc: { sendCount: 1 } }
  );
  if (inWindow) return;
  try {
    await PhoneVerification.findOneAndUpdate(
      { ...cooled, windowStartedAt: { $lte: windowOpen } },
      { $set: { ...base, windowStartedAt: new Date(now), sendCount: 1 } },
      { upsert: true }
    );
  } catch (err) {
    if (err.code !== 11000) throw err; // ჩანაწერი არსებობს, მაგრამ ლიმიტი მოქმედებს
    const current = await PhoneVerification.findOne({ user: userId }).lean();
    const cooldown = current ? secondsUntil(current.lastSentAt.getTime() + RESEND_COOLDOWN_SECONDS * 1000, now) : 1;
    if (current?.sendCount >= MAX_SENDS_PER_WINDOW) {
      const wait = Math.max(cooldown, secondsUntil(current.windowStartedAt.getTime() + SEND_WINDOW_SECONDS * 1000, now));
      throw tooMany('კოდის მოთხოვნის ლიმიტი ამოიწურა. სცადეთ მოგვიანებით.', 'SEND_LIMIT', wait);
    }
    throw tooMany(`ახალი კოდის მოთხოვნა შესაძლებელია ${Math.max(1, cooldown)} წამში`, 'RESEND_COOLDOWN', Math.max(1, cooldown));
  }
};

/** კოდის გაგზავნა ახალ ნომერზე; აბრუნებს მოთხოვნის ID-სა და ტაიმერებს (კოდს — არასდროს) */
const sendPhoneCode = async (user, rawPhone) => {
  const phone = normalizePhone(rawPhone);
  if (!phone) throw phoneError('შეიყვანეთ სწორი ტელეფონის ნომერი', 'PHONE_INVALID');
  const registered = hasRegisteredPhone(user);
  if (registered && (normalizePhone(user.phone) || user.phone) === phone) throw phoneError('ეს ნომერი უკვე რეგისტრირებულია თქვენს ანგარიშზე', 'PHONE_UNCHANGED');

  const provider = getSmsProvider();
  if (!provider && !isOtpTestMode()) {
    console.error('[sms] SMS_PROVIDER არ არის კონფიგურირებული — ტელეფონის დადასტურება შეუძლებელია');
    throw httpError(503, 'SMS სერვისი დროებით მიუწვდომელია. სცადეთ მოგვიანებით.', { code: 'SMS_UNAVAILABLE' });
  }

  const now = Date.now();
  const requestId = crypto.randomUUID();
  const code = generateCode();
  await claimSend(
    user._id,
    {
      requestId,
      purpose: registered ? 'change' : 'register',
      phone,
      previousPhone: user.phone || '',
      codeHash: hashCode(requestId, phone, code),
      expiresAt: new Date(now + CODE_TTL_SECONDS * 1000),
    },
    now
  );

  // სატესტო რეჟიმში SMS არ იგზავნება
  if (!isOtpTestMode()) {
    try {
      await provider.send({ to: phone, text: `${BRAND_NAME}: თქვენი დადასტურების კოდია ${code}` });
    } catch (err) {
      console.error('[sms] send failed:', err.message);
      await PhoneVerification.updateOne({ user: user._id, requestId }, { $unset: { codeHash: 1 } });
      throw httpError(502, 'კოდის გაგზავნა ვერ მოხერხდა. სცადეთ ცოტა ხანში.', { code: 'SMS_FAILED', resendAvailableInSeconds: RESEND_COOLDOWN_SECONDS });
    }
  }
  return { requestId, phone, codeValiditySeconds: CODE_TTL_SECONDS, expiresInSeconds: CODE_TTL_SECONDS, resendAvailableInSeconds: RESEND_COOLDOWN_SECONDS };
};

/** კოდის შემოწმება; წარმატებისას ნომერი მაშინვე ინახება ანგარიშზე. აბრუნებს განახლებულ მომხმარებელს */
const verifyPhoneCode = async (user, { requestId, phone: rawPhone, code }) => {
  if (typeof code !== 'string' || !/^\d{6}$/.test(code)) throw httpError(400, 'შეიყვანეთ 6-ნიშნა კოდი', { code: 'CODE_FORMAT' });
  const phone = normalizePhone(rawPhone);
  const query = { user: user._id, requestId: String(requestId || ''), phone, purpose: hasRegisteredPhone(user) ? 'change' : 'register', codeHash: { $exists: true } };
  const now = new Date();

  // მცდელობა ითვლება შემოწმებამდე — პარალელური მოთხოვნები ლიმიტს ვერ გასცდება
  const request = await PhoneVerification.findOneAndUpdate({ ...query, expiresAt: { $gt: now }, attempts: { $lt: MAX_ATTEMPTS } }, { $inc: { attempts: 1 } }, { returnDocument: 'after' });
  if (!request) {
    const existing = await PhoneVerification.findOne(query).lean();
    if (!existing) throw httpError(400, 'ვერიფიკაციის კოდი ვერ მოიძებნა. გთხოვთ, მოითხოვოთ ახალი კოდი.', { code: 'CODE_NOT_FOUND' });
    if (existing.expiresAt <= now) throw httpError(400, 'ვერიფიკაციის კოდის ვადა ამოიწურა. გთხოვთ, მოითხოვოთ ახალი კოდი.', { code: 'CODE_EXPIRED' });
    throw httpError(429, 'მცდელობების ლიმიტი ამოიწურა. გთხოვთ, მოითხოვოთ ახალი კოდი.', { code: 'TOO_MANY_ATTEMPTS' });
  }
  if (!sameHash(request.codeHash, hashCode(request.requestId, phone, code))) {
    const left = MAX_ATTEMPTS - request.attempts;
    throw left > 0
      ? httpError(400, `კოდი არასწორია. დარჩენილი მცდელობა: ${left}`, { code: 'CODE_INVALID' })
      : httpError(429, 'კოდი არასწორია. მცდელობების ლიმიტი ამოიწურა - მოითხოვეთ ახალი კოდი.', { code: 'TOO_MANY_ATTEMPTS' });
  }

  // ერთჯერადი გამოყენება: კოდს მხოლოდ ერთი მოთხოვნა „იღებს"
  const consumed = await PhoneVerification.findOneAndUpdate({ ...query, _id: request._id }, { $unset: { codeHash: 1 } });
  const updated =
    consumed &&
    (await User.findOneAndUpdate(
      { _id: user._id, phone: request.previousPhone || { $in: ['', null] } },
      { $set: { phone, phoneVerified: true, phoneVerifiedAt: new Date() } },
      { returnDocument: 'after' }
    ));
  if (!updated) throw httpError(409, 'მოთხოვნა აღარ მოქმედებს. მოითხოვეთ ახალი კოდი.', { code: 'CODE_NOT_FOUND' });
  return updated;
};

/** მომხმარებელმა ნომერი შეცვალა ან ფანჯარა დახურა — კოდი უქმდება, ლიმიტები რჩება */
const cancelPhoneCode = (user, requestId) =>
  PhoneVerification.updateOne({ user: user._id, requestId: String(requestId || '') }, { $unset: { codeHash: 1 } });

module.exports = { sendPhoneCode, verifyPhoneCode, cancelPhoneCode, isOtpTestMode, RESEND_COOLDOWN_SECONDS, MAX_ATTEMPTS, MAX_SENDS_PER_WINDOW };
