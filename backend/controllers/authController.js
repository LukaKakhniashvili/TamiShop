const crypto = require('crypto');
const asyncHandler = require('express-async-handler');
const { OAuth2Client } = require('google-auth-library');
const User = require('../models/User');
const Otp = require('../models/Otp');
const { sendVerificationEmail, sendPasswordResetEmail } = require('../services/email/emailService');
const { signCustomerToken: generateToken } = require('../services/tokens');
const { httpError, text } = require('../utils/helpers');
const { notify } = require('../services/notifications/outbox');
const { PASSWORD_MESSAGE, isStrongPassword } = require('../utils/password');

const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

// იგივე ფორმა, რასაც აბრუნებს auth-profile (id რჩება ძველი კლიენტებისთვის)
const sessionUser = (user) => {
  const { cart, recentlyViewed, role, __v, ...rest } = user.toJSON();
  return { ...rest, id: user._id };
};

// ძველი თანამშრომლის ჩანაწერი User-ში (utils/migrateStaff.js) კლიენტად ვერ შედის
const isCustomer = (user) => User.CUSTOMERS.role.$in.includes(user.role);

/** მისალმება ფონურად: შეტყობინების შეცდომა რეგისტრაციას არ აჩერებს */
const welcome = (user, language) =>
  notify('customer.registered', { key: `registered/${user._id}`, user: user._id, data: { language: language === 'en' ? 'en' : 'ka' } }).catch((err) => console.error('[notifications] welcome failed:', err.message));

// @desc    Google-ით ავტორიზაცია (frontend გვაწვდის Google ID token-ს)
// @route   POST /api/auth/google
// @access  Public
const googleLogin = asyncHandler(async (req, res) => {
  const { credential } = req.body;

  if (!credential) {
    res.status(400);
    throw new Error('Google credential არ არის მოწოდებული');
  }

  let ticket;
  try {
    ticket = await googleClient.verifyIdToken({ idToken: String(credential), audience: process.env.GOOGLE_CLIENT_ID });
  } catch {
    res.status(401);
    throw new Error('Google ავტორიზაცია ვერ მოხერხდა');
  }

  const payload = ticket.getPayload();
  const { sub: googleId, email, given_name, family_name, picture } = payload;

  // ანგარიშები ელ. ფოსტით უკავშირდება, ამიტომ მისამართი Google-ის მიერ დადასტურებული უნდა იყოს
  if (!email || payload.email_verified === false) {
    res.status(401);
    throw new Error('Google ანგარიშის ელ. ფოსტა არ არის დადასტურებული');
  }

  let user = await User.findOne({ $or: [{ googleId }, { email: email.toLowerCase() }] });

  if (!user) {
    user = await User.create({
      googleId,
      email,
      firstName: given_name || 'მომხმარებელი',
      lastName: family_name || '',
      avatar: picture || '',
    });
    welcome(user, req.body.language);
  } else if (!isCustomer(user)) {
    res.status(401);
    throw new Error('Google ავტორიზაცია ვერ მოხერხდა');
  } else if (!user.googleId) {
    user.googleId = googleId;
    if (!user.avatar) user.avatar = picture || '';
    await user.save();
  }

  if (!user.isActive) {
    res.status(403);
    throw new Error('თქვენი ანგარიში დეაქტივირებულია');
  }

  res.json({
    token: generateToken(user._id),
    user: sessionUser(user),
  });
});

// @desc    რეგისტრაცია (ელ. ფოსტით, პაროლით და OTP-ით)
// @route   POST /api/auth/register
// @access  Public
const register = asyncHandler(async (req, res) => {
  const { firstName, lastName, email, password, city, street, code } = req.body;

  if (!firstName || !email || !password || !code) {
    res.status(400);
    throw new Error('ყველა სავალდებულო ველი უნდა იყოს შევსებული');
  }

  if (typeof email !== 'string' || !isStrongPassword(password)) {
    res.status(400);
    throw new Error(PASSWORD_MESSAGE);
  }

  // ელ. ფოსტა დადასტურებული უნდა იყოს (verify-ით) იმავე კოდით და ბოლო 30 წუთში
  const otpRecord = await Otp.findOne({ email: email.toLowerCase() });
  const verifiedRecently =
    otpRecord?.codeHash &&
    otpRecord.verifiedAt &&
    Date.now() - otpRecord.verifiedAt.getTime() < Otp.OTP_VERIFIED_WINDOW_SECONDS * 1000 &&
    otpRecord.matches(String(code));
  if (!verifiedRecently) {
    res.status(400);
    const err = new Error('ელ. ფოსტის ვერიფიკაციის ვადა ამოიწურა. გთხოვთ, დაადასტუროთ ელ. ფოსტა თავიდან.');
    err.details = { code: 'VERIFICATION_REQUIRED' };
    throw err;
  }

  const userExists = await User.findOne({ email: email.toLowerCase() });
  if (userExists) {
    res.status(400);
    throw new Error('მომხმარებელი ამ ელ. ფოსტით უკვე არსებობს');
  }

  await otpRecord.deleteOne();

  const user = await User.create({
    firstName,
    lastName: lastName || '',
    // ტელეფონი აქ არ ინახება: ახალი ნომერი ყოველთვის SMS კოდით დასტურდება (checkout ან პროფილი)
    email: email.toLowerCase(),
    password,
    address: {
      city: city || '',
      street: street || '',
      postalCode: '',
    },
  });
  welcome(user, req.body.language);

  res.status(201).json({
    token: generateToken(user._id),
    user: sessionUser(user),
  });
});

// @desc    ავტორიზაცია (ელ. ფოსტით და პაროლით)
// @route   POST /api/auth/login
// @access  Public
const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;

  if (typeof email !== 'string' || typeof password !== 'string' || !email || !password) {
    res.status(400);
    throw new Error('ელ. ფოსტა და პაროლი სავალდებულოა');
  }

  const user = await User.findOne({ email: email.trim().toLowerCase() }).select('+password');

  if (!user || !isCustomer(user) || !(await user.matchPassword(password))) {
    res.status(401);
    throw new Error('ელ. ფოსტა ან პაროლი არასწორია');
  }

  if (!user.isActive) {
    res.status(403);
    throw new Error('თქვენი ანგარიში დეაქტივირებულია');
  }

  res.json({
    token: generateToken(user._id),
    user: sessionUser(user),
  });
});

// ---------------------------------------------------------------------------
// ელ. ფოსტის ვერიფიკაციის კოდი — სერვერი არის ერთადერთი წყარო: კოდის გენერაცია, ვადა (expiresAt),
// ხელახლა გაგზავნის ლოდინი (lastSentAt + 30 წმ), მცდელობების ლიმიტი და შემოწმება.
// კოდი არც პასუხში ბრუნდება და არც ბაზაში ინახება ღია სახით.
// ---------------------------------------------------------------------------

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const normalizeEmail = (email) => String(email || '').trim().toLowerCase();
const secondsUntil = (date, now = Date.now()) => Math.max(0, Math.ceil((new Date(date).getTime() - now) / 1000));

// ტაიმერები წამებში (არა აბსოლუტური დრო) — ბრაუზერის საათის აცდენა გავლენას არ ახდენს
const codeTimers = (otp, now = Date.now()) => ({
  codeValiditySeconds: Otp.OTP_TTL_SECONDS,
  expiresInSeconds: secondsUntil(otp.expiresAt, now),
  resendAvailableInSeconds: secondsUntil(otp.lastSentAt.getTime() + Otp.OTP_RESEND_COOLDOWN_SECONDS * 1000, now),
});

const rejectCooldown = (res, waitSeconds) => {
  res.status(429).set('Retry-After', String(waitSeconds));
  const err = new Error(`ახალი კოდის მოთხოვნა შესაძლებელია ${waitSeconds} წამში`);
  err.details = { code: 'RESEND_COOLDOWN', resendAvailableInSeconds: waitSeconds };
  throw err;
};

// @desc    ვერიფიკაციის კოდის გაგზავნა / ხელახლა გაგზავნა
// @route   POST /api/auth-verification-code-send
// @access  Public
const sendOtp = asyncHandler(async (req, res) => {
  const email = normalizeEmail(req.body.email);
  if (!EMAIL_RE.test(email)) {
    res.status(400);
    throw new Error('შეიყვანეთ სწორი ელ. ფოსტა');
  }

  if (await User.exists({ email })) {
    res.status(400);
    throw new Error('მომხმარებელი ამ ელ. ფოსტით უკვე არსებობს');
  }

  const now = Date.now();
  const code = String(crypto.randomInt(1000, 10000));

  // ატომური შემოწმება + ჩაწერა: ჩანაწერი განახლდება მხოლოდ მაშინ, თუ ლოდინის დრო გასულია.
  // თუ ბოლო გაგზავნა 30 წამზე ახალია, ფილტრს არაფერი ემთხვევა → upsert-ი unique email-ზე ეჯახება (E11000).
  let otp;
  try {
    otp = await Otp.findOneAndUpdate(
      {
        email,
        $or: [{ lastSentAt: { $lte: new Date(now - Otp.OTP_RESEND_COOLDOWN_SECONDS * 1000) } }, { lastSentAt: { $exists: false } }],
      },
      {
        $set: {
          codeHash: Otp.hashCode(email, code), // წინა კოდი ამით უქმდება
          expiresAt: new Date(now + Otp.OTP_TTL_SECONDS * 1000),
          lastSentAt: new Date(now),
          attempts: 0,
          purgeAt: new Date(now + Otp.OTP_PURGE_AFTER_SECONDS * 1000),
        },
        $unset: { verifiedAt: 1, code: 1, createdAt: 1 },
      },
      { upsert: true, returnDocument: 'after' }
    );
  } catch (err) {
    if (err.code !== 11000) throw err;
    const current = await Otp.findOne({ email }).select('lastSentAt').lean();
    const resendAt = current?.lastSentAt ? current.lastSentAt.getTime() + Otp.OTP_RESEND_COOLDOWN_SECONDS * 1000 : now;
    rejectCooldown(res, Math.max(1, secondsUntil(resendAt, now)));
  }

  // წარმატება ბრუნდება მხოლოდ მას შემდეგ, რაც პროვაიდერმა წერილი მიიღო
  const result = await sendVerificationEmail({
    to: email,
    code,
    expiresInMinutes: Math.round(Otp.OTP_TTL_SECONDS / 60),
  });
  if (!result.sent && !result.mock) {
    // წერილი არ გაიგზავნა — კოდი უქმდება, რომ მომხმარებელმა ლოდინის გარეშე სცადოს თავიდან
    await Otp.deleteOne({ _id: otp._id });
    res.status(502);
    throw Object.assign(new Error('ვერიფიკაციის კოდის გაგზავნა ვერ მოხერხდა. სცადეთ ცოტა ხანში.'), { details: { code: 'EMAIL_FAILED' } });
  }

  res.json({ message: 'ვერიფიკაციის კოდი გაიგზავნა', ...codeTimers(otp) });
});

// @desc    აქტიური კოდის ტაიმერები (გვერდის განახლების შემდეგ აღსადგენად). კოდს არ აბრუნებს.
// @route   GET /api/auth-verification-code-status?email=
// @access  Public
const otpStatus = asyncHandler(async (req, res) => {
  const email = normalizeEmail(req.query.email);
  const otp = EMAIL_RE.test(email) ? await Otp.findOne({ email }).select('expiresAt lastSentAt verifiedAt codeHash').lean() : null;
  if (!otp?.codeHash || !otp.lastSentAt) return res.json({ active: false, resendAvailableInSeconds: 0 });
  const timers = codeTimers(otp);
  res.json({ active: timers.expiresInSeconds > 0 && !otp.verifiedAt, ...timers });
});

// @desc    ვერიფიკაციის კოდის შემოწმება
// @route   POST /api/auth-verification-code-verify
// @access  Public
const verifyOtp = asyncHandler(async (req, res) => {
  const email = normalizeEmail(req.body.email);
  const code = String(req.body.code || '').trim();
  if (!email || !code) {
    res.status(400);
    throw new Error('ელ. ფოსტა და კოდი სავალდებულოა');
  }

  const otp = await Otp.findOne({ email });
  const fail = (status, message, reason) => {
    res.status(status);
    const err = new Error(message);
    err.details = { code: reason };
    throw err;
  };

  if (!otp?.codeHash) fail(400, 'ვერიფიკაციის კოდი ვერ მოიძებნა. გთხოვთ, მოითხოვოთ ახალი კოდი.', 'CODE_NOT_FOUND');
  if (otp.expiresAt.getTime() <= Date.now()) {
    fail(400, 'ვერიფიკაციის კოდის ვადა ამოიწურა. გთხოვთ, მოითხოვოთ ახალი კოდი.', 'CODE_EXPIRED');
  }
  if (otp.attempts >= Otp.OTP_MAX_ATTEMPTS) {
    fail(429, 'მცდელობების ლიმიტი ამოიწურა. გთხოვთ, მოითხოვოთ ახალი კოდი.', 'TOO_MANY_ATTEMPTS');
  }

  if (!otp.matches(code)) {
    const { attempts } = await Otp.findByIdAndUpdate(otp._id, { $inc: { attempts: 1 } }, { returnDocument: 'after' }).lean();
    const left = Math.max(0, Otp.OTP_MAX_ATTEMPTS - attempts);
    fail(400, left ? `კოდი არასწორია. დარჩენილი მცდელობა: ${left}` : 'კოდი არასწორია. მცდელობების ლიმიტი ამოიწურა - მოითხოვეთ ახალი კოდი.', 'CODE_INVALID');
  }

  // დადასტურებულია — რეგისტრაციის დასრულებას 30 წუთი აქვს (ფორმის შევსებას 3 წუთზე მეტი შეიძლება დასჭირდეს)
  const now = Date.now();
  otp.verifiedAt = new Date(now);
  otp.purgeAt = new Date(now + Otp.OTP_VERIFIED_WINDOW_SECONDS * 1000);
  await otp.save();

  res.json({ success: true, message: 'ელ. ფოსტა დადასტურდა' });
});

// @desc    მიმდინარე ავტორიზებული მომხმარებლის მონაცემები
// @route   GET /api/auth/me
// @access  Private
const getMe = asyncHandler(async (req, res) => {
  // hasPassword — Google-ით შესული მომხმარებელი პაროლს პირველად აყენებს
  const hasPassword = Boolean(await User.exists({ _id: req.user._id, password: { $exists: true } }));
  res.json({ ...sessionUser(req.user), hasPassword });
});

// @desc    მომხმარებლის პროფილის განახლება
// @route   PUT /api/auth/me
// @access  Private
const updateMe = asyncHandler(async (req, res) => {
  const { firstName, lastName, phone, address, notificationPreferences } = req.body;

  const user = await User.findById(req.user._id);
  if (!user) {
    res.status(404);
    throw new Error('მომხმარებელი ვერ მოიძებნა');
  }

  if (firstName !== undefined) {
    user.firstName = text(firstName, 100);
    if (!user.firstName) throw httpError(400, 'შეიყვანეთ სახელი', { fields: { firstName: 'შეიყვანეთ სახელი' } });
  }
  if (lastName !== undefined) user.lastName = text(lastName, 100);
  // ნომერი იცვლება მხოლოდ SMS კოდით — phone-verification-send / phone-verification-verify
  if (phone !== undefined && phone !== user.phone) {
    throw httpError(400, 'ტელეფონის ნომრის შესაცვლელად საჭიროა დადასტურება კოდით', { code: 'PHONE_VERIFICATION_REQUIRED' });
  }
  if (address !== undefined) user.address = { ...user.address.toObject(), ...Object.fromEntries(['city', 'street', 'postalCode'].filter((k) => address?.[k] !== undefined).map((k) => [k, text(address[k], 300)])) };

  if (notificationPreferences) {
    for (const key of ['orderUpdates', 'promotions', 'sms']) {
      if (typeof notificationPreferences[key] === 'boolean') user.notificationPreferences[key] = notificationPreferences[key];
    }
  }

  const updated = await user.save();
  res.json(sessionUser(updated));
});

// ---------------------------------------------------------------------------
// პაროლის აღდგენა და შეცვლა
// ---------------------------------------------------------------------------

const RESET_TTL_MINUTES = 30;
const hashToken = (token) => crypto.createHash('sha256').update(String(token)).digest('hex');

// @desc    პაროლის აღდგენის ბმული. პასუხი ყოველთვის ერთნაირია — არ ამჟღავნებს, არსებობს თუ არა ანგარიში
// @route   POST /api/auth-password-forgot   body: { email }
// @access  Public
const forgotPassword = asyncHandler(async (req, res) => {
  const email = normalizeEmail(req.body.email);
  if (!EMAIL_RE.test(email)) {
    res.status(400);
    throw new Error('შეიყვანეთ სწორი ელ. ფოსტა');
  }
  const user = await User.findOne({ email, isActive: true, ...User.CUSTOMERS });
  if (user) {
    const token = crypto.randomBytes(32).toString('base64url');
    await User.updateOne(
      { _id: user._id },
      { resetTokenHash: hashToken(token), resetTokenExpiresAt: new Date(Date.now() + RESET_TTL_MINUTES * 60 * 1000) }
    );
    // ფონურად — პასუხის დრო არ უნდა განსხვავდებოდეს
    sendPasswordResetEmail({
      to: email,
      url: `${process.env.CLIENT_URL || 'http://localhost:5173'}/reset-password?token=${token}`,
      expiresInMinutes: RESET_TTL_MINUTES,
    }).catch((err) => console.error('[email] password reset failed:', err.message));
  }
  res.json({ message: 'თუ ანგარიში არსებობს, აღდგენის ბმული გამოიგზავნა ელ. ფოსტაზე' });
});

// @desc    ახალი პაროლის დაყენება წერილის ბმულით (ერთჯერადი)
// @route   POST /api/auth-password-reset   body: { token, password }
// @access  Public
const resetPassword = asyncHandler(async (req, res) => {
  const { token, password } = req.body;
  if (!isStrongPassword(password)) {
    res.status(400);
    throw new Error(PASSWORD_MESSAGE);
  }
  // ტოკენი ატომურად უქმდება — მეორედ ვეღარ გამოიყენება
  const user = await User.findOneAndUpdate(
    { resetTokenHash: hashToken(token || ''), resetTokenExpiresAt: { $gt: new Date() }, isActive: true, ...User.CUSTOMERS },
    { $unset: { resetTokenHash: 1, resetTokenExpiresAt: 1 } },
    { returnDocument: 'after' }
  );
  if (!user) {
    res.status(400);
    throw new Error('ბმული არასწორია ან ვადა გაუვიდა. მოითხოვეთ ახალი.');
  }
  user.password = password;
  await user.save();
  res.json({ token: generateToken(user._id), user: sessionUser(user) });
});

// @desc    პაროლის შეცვლა. Google-ის ანგარიშს, რომელსაც პაროლი არ აქვს, მიმდინარე პაროლი არ სჭირდება
// @route   PUT /api/auth-password-change   body: { currentPassword?, newPassword }
// @access  Private
const changePassword = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  const user = await User.findById(req.user._id).select('+password');
  if (user.password && !(await user.matchPassword(currentPassword))) {
    res.status(400);
    throw new Error('მიმდინარე პაროლი არასწორია');
  }
  if (!isStrongPassword(newPassword)) {
    res.status(400);
    throw new Error(PASSWORD_MESSAGE);
  }
  user.password = newPassword;
  await user.save();
  // სხვა მოწყობილობებზე სესიები უქმდება; ეს მოწყობილობა იღებს ახალ ტოკენს
  res.json({ token: generateToken(user._id), message: 'პაროლი შეიცვალა' });
});

module.exports = { sessionUser, forgotPassword, resetPassword, changePassword, googleLogin, register, login, sendOtp, otpStatus, verifyOtp, getMe, updateMe };
