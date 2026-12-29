const crypto = require('crypto');
const { Secret, TOTP } = require('otpauth');
const qrcode = require('qrcode-generator');
const StaffUser = require('../models/StaffUser');
const StaffSession = require('../models/StaffSession');
const StaffMfaChallenge = require('../models/StaffMfaChallenge');
const StaffTrustedDevice = require('../models/StaffTrustedDevice');
const { httpError } = require('../utils/helpers');

/*
 * თანამშრომლის ორეტაპიანი ავტორიზაცია (TOTP). კლიენტის SMS კოდთან საერთო არაფერი აქვს და სატესტო კოდი არ არსებობს.
 * საიდუმლო ინახება AES-256-GCM-ით დაშიფრული (STAFF_MFA_ENCRYPTION_KEY); კოდები და ტოკენები — მხოლოდ ჰეშით.
 */
const ISSUER = 'Arigato';
const PERIOD = 30;
const MINUTE = 60 * 1000;
const RECOVERY_CODES = 10;
const EMAIL_CODE_MINUTES = 10;
const EMAIL_COOLDOWN_SECONDS = 30;
const EMAIL_MAX_SENDS = 5;
const ENROLL_MINUTES = 15;
const ENROLLMENT_CODE_HOURS = 24;
// ანგარიშის საერთო ლიმიტი: ახალი შესვლით მცდელობების მთვლელი არ ნულდება
const THROTTLE = { limit: 10, minutes: 15 };

const intEnv = (name, fallback, min, max) => {
  const n = Number(process.env[name] || fallback);
  return Number.isInteger(n) && n >= min && n <= max ? n : fallback;
};
const maxAttempts = () => intEnv('STAFF_MFA_MAX_ATTEMPTS', 5, 1, 10);
const challengeMinutes = () => intEnv('STAFF_MFA_CHALLENGE_TTL_MINUTES', 5, 1, 15);
/** რამდენი მეზობელი 30-წამიანი ინტერვალი მიიღება (საათების მცირე სხვაობა) */
const totpWindow = () => (process.env.STAFF_MFA_TOTP_WINDOW === '0' ? 0 : intEnv('STAFF_MFA_TOTP_WINDOW', 1, 1, 2));

// ---------------------------------------------------------------- შიფრაცია და ჰეშები

const encryptionKey = () => {
  const raw = String(process.env.STAFF_MFA_ENCRYPTION_KEY || '').trim();
  if (/^[0-9a-f]{64}$/i.test(raw)) return Buffer.from(raw, 'hex');
  const key = /^[A-Za-z0-9+/_-]{43}=?$/.test(raw) ? Buffer.from(raw, 'base64') : null;
  return key?.length === 32 ? key : null;
};
const isConfigured = () => Boolean(encryptionKey());
const unavailable = () => httpError(503, 'ორეტაპიანი ავტორიზაცია არ არის კონფიგურირებული. მიმართეთ ადმინისტრატორს.', { code: 'MFA_UNAVAILABLE' });
const assertConfigured = () => {
  if (!isConfigured()) throw unavailable();
};

/** AAD თანამშრომლის ID-ია — ერთი ანგარიშის ჩანაწერი მეორეში გადატანით არ გაიშიფრება */
const encrypt = (staffId, text) => {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', encryptionKey(), iv).setAAD(Buffer.from(String(staffId)));
  const data = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  return ['v1', iv, cipher.getAuthTag(), data].map((v) => (Buffer.isBuffer(v) ? v.toString('base64url') : v)).join('.');
};
const decrypt = (staffId, value) => {
  assertConfigured();
  try {
    const [version, iv, tag, data] = String(value).split('.');
    if (version !== 'v1') throw new Error('version');
    const decipher = crypto.createDecipheriv('aes-256-gcm', encryptionKey(), Buffer.from(iv, 'base64url'), { authTagLength: 16 }).setAAD(Buffer.from(String(staffId))).setAuthTag(Buffer.from(tag, 'base64url'));
    return Buffer.concat([decipher.update(Buffer.from(data, 'base64url')), decipher.final()]).toString('utf8');
  } catch {
    console.error('[mfa] საიდუმლო ვერ გაიშიფრა — შეამოწმეთ STAFF_MFA_ENCRYPTION_KEY');
    throw unavailable();
  }
};

const randomToken = () => crypto.randomBytes(32).toString('base64url');
const sha256 = (value) => crypto.createHash('sha256').update(String(value)).digest('hex');
/** მოკლე კოდი უბრალო ჰეშით ადვილი გამოსაცნობია — ჰეში გასაღებზეა მიბმული */
const keyedHash = (staffId, kind, value) => crypto.createHmac('sha256', encryptionKey()).update(`${kind}:${staffId}:${value}`).digest('hex');
const sameHash = (a, b) => Boolean(a && b) && a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

// მსგავსი სიმბოლოების გარეშე (0/O, 1/I); 32 სიმბოლო — ყოველი ზუსტად 5 ბიტია
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const randomCode = (groups, size) => Array.from({ length: groups }, () => [...crypto.randomBytes(size)].map((b) => ALPHABET[b % 32]).join('')).join('-');
const normalizeCode = (value) => (typeof value === 'string' ? value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 40) : '');

// ---------------------------------------------------------------- TOTP

const totp = (secret, label = '') => new TOTP({ issuer: ISSUER, label, algorithm: 'SHA1', digits: 6, period: PERIOD, secret: Secret.fromBase32(secret) });
/** დროის ინტერვალის ნომერი, რომელსაც კოდი ეკუთვნის; null — არასწორია */
const matchTotp = (secret, code) => {
  if (typeof code !== 'string' || !/^\d{6}$/.test(code)) return null;
  const timestamp = Date.now();
  const delta = totp(secret).validate({ token: code, window: totpWindow(), timestamp });
  return delta === null ? null : Math.floor(timestamp / 1000 / PERIOD) + delta;
};
/** სწორი კოდი ერთხელ მიიღება: ინტერვალი ატომურად ინიშნება, ამიტომ იგივე ან უფრო ძველი კოდი აღარ მუშაობს */
const consumeTotp = async (staffId, code) => {
  const staff = await StaffUser.findOne({ _id: staffId, mfaEnabled: true }).select('+mfaSecretEncrypted').lean();
  if (!staff?.mfaSecretEncrypted) return false;
  const counter = matchTotp(decrypt(staffId, staff.mfaSecretEncrypted), code);
  if (counter === null) return false;
  const { modifiedCount } = await StaffUser.updateOne(
    { _id: staffId, isActive: true, mfaSecretEncrypted: staff.mfaSecretEncrypted, mfaLastCounter: { $lt: counter } },
    { $set: { mfaLastCounter: counter, mfaLastVerifiedAt: new Date() } }
  );
  return modifiedCount === 1;
};

const setupPayload = (staff, secret) => {
  const qr = qrcode(0, 'M');
  qr.addData(totp(secret, staff.email).toString());
  qr.make();
  const svg = qr.createSvgTag({ scalable: true, margin: 4 });
  return { secret: secret.match(/.{1,4}/g).join(' '), qr: `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`, account: staff.email, issuer: ISSUER };
};

// ---------------------------------------------------------------- მცდელობების ლიმიტი ანგარიშზე

const locked = (until) =>
  httpError(429, 'ძალიან ბევრი მცდელობა. სცადეთ მოგვიანებით.', { code: 'MFA_LOCKED', retryAfterSeconds: Math.max(1, Math.ceil((until - Date.now()) / 1000)) });
/** მცდელობა შემოწმებამდე ითვლება, რომ პარალელურმა მოთხოვნებმა ლიმიტი არ გადააჭარბოს */
const reserveAttempt = async (staffId, field = 'mfaThrottle') => {
  const now = new Date();
  const opts = { timestamps: false };
  await StaffUser.updateOne({ _id: staffId, $or: [{ [`${field}.until`]: null }, { [`${field}.until`]: { $lte: now } }] }, { $set: { [field]: { count: 0, until: new Date(+now + THROTTLE.minutes * MINUTE) } } }, opts);
  const { modifiedCount } = await StaffUser.updateOne({ _id: staffId, [`${field}.count`]: { $lt: THROTTLE.limit } }, { $inc: { [`${field}.count`]: 1 } }, opts);
  if (modifiedCount) return;
  const staff = await StaffUser.findById(staffId).select(`+${field}`).lean();
  throw locked(staff?.[field]?.until || +now + THROTTLE.minutes * MINUTE);
};
const clearAttempts = (staffId, field = 'mfaThrottle') => StaffUser.updateOne({ _id: staffId }, { $unset: { [field]: 1 } }, { timestamps: false });

// ---------------------------------------------------------------- შეზღუდული ეტაპი (challenge)

const expired = () => httpError(400, 'ავტორიზაციის სესიის ვადა ამოიწურა. გთხოვთ, ხელახლა გაიაროთ ავტორიზაცია.', { code: 'MFA_CHALLENGE_EXPIRED' });

const createChallenge = async (staff, purpose, fields = {}) => {
  const token = randomToken();
  const minutes = purpose === 'enroll' ? ENROLL_MINUTES : challengeMinutes();
  await StaffMfaChallenge.create({ ...fields, _id: sha256(token), staff: staff._id, purpose, expiresAt: new Date(Date.now() + minutes * MINUTE) });
  return { challenge: token, expiresInSeconds: minutes * 60 };
};
const live = (id) => ({ _id: id, expiresAt: { $gt: new Date() } });
/** მოქმედი ეტაპი და მისი აქტიური თანამშრომელი */
const loadChallenge = async (token, purpose) => {
  const challenge = typeof token === 'string' && token ? await StaffMfaChallenge.findOne({ ...live(sha256(token)), purpose }).lean() : null;
  const staff = challenge && (await StaffUser.findOne({ _id: challenge.staff, isActive: true }));
  if (!staff) throw expired();
  return { challenge, staff };
};
/** ერთი მცდელობა ეტაპზეც და ანგარიშზეც ითვლება */
const attemptChallenge = async (challenge) => {
  const { modifiedCount } = await StaffMfaChallenge.updateOne({ ...live(challenge._id), attempts: { $lt: maxAttempts() } }, { $inc: { attempts: 1 } });
  if (!modifiedCount) {
    await StaffMfaChallenge.deleteOne({ _id: challenge._id });
    throw expired();
  }
  await reserveAttempt(challenge.staff);
};
/** ეტაპი ერთჯერადია: წაშლა მხოლოდ ერთ პარალელურ მოთხოვნას გამოუვა */
const consumeChallenge = async (challenge) => {
  const { deletedCount } = await StaffMfaChallenge.deleteOne(live(challenge._id));
  if (!deletedCount) throw expired();
};

// ---------------------------------------------------------------- ვინაობის დადასტურება ჩართვამდე

/** ერთჯერადი კოდი თანამშრომლის ელ. ფოსტაზე — მხოლოდ პაროლის ცოდნა authenticator-ის დასამატებლად საკმარისი არ არის */
const createEmailCode = async (challenge) => {
  const now = Date.now();
  const code = String(crypto.randomInt(0, 1e6)).padStart(6, '0');
  const { modifiedCount } = await StaffMfaChallenge.updateOne(
    { ...live(challenge._id), emailSends: { $lt: EMAIL_MAX_SENDS }, $or: [{ emailSentAt: null }, { emailSentAt: { $lte: new Date(now - EMAIL_COOLDOWN_SECONDS * 1000) } }] },
    { $set: { emailCodeHash: keyedHash(challenge.staff, 'email', code), emailCodeExpiresAt: new Date(now + EMAIL_CODE_MINUTES * MINUTE), emailSentAt: new Date(now) }, $inc: { emailSends: 1 } }
  );
  if (!modifiedCount) throw httpError(429, 'კოდი უკვე გაიგზავნა. სცადეთ ცოტა ხანში.', { code: 'RESEND_COOLDOWN', resendAvailableInSeconds: EMAIL_COOLDOWN_SECONDS });
  return code;
};
/** @returns {'email'|'enrollment-code'|null} */
const verifyIdentity = async (challenge, input) => {
  const code = normalizeCode(input);
  if (/^\d{6}$/.test(code) && challenge.emailCodeExpiresAt > new Date() && sameHash(challenge.emailCodeHash, keyedHash(challenge.staff, 'email', code))) return 'email';
  if (code.length !== 12) return null;
  // ერთჯერადია: ჩართვისას იშლება (enable), რომ შეწყვეტილი პროცესი თავიდან დაიწყოს
  const valid = await StaffUser.exists({ _id: challenge.staff, 'mfaEnrollmentCode.hash': sha256(code), 'mfaEnrollmentCode.expiresAt': { $gt: new Date() } });
  return valid ? 'enrollment-code' : null;
};

// ---------------------------------------------------------------- აღდგენა

const newRecoveryCodes = (staffId) => {
  const codes = Array.from({ length: RECOVERY_CODES }, () => randomCode(2, 5));
  return { codes, hashes: codes.map((c) => keyedHash(staffId, 'recovery', normalizeCode(c))) };
};
const consumeRecoveryCode = async (staffId, input) => {
  const code = normalizeCode(input);
  if (code.length !== 10) return false;
  const hash = keyedHash(staffId, 'recovery', code);
  const { modifiedCount } = await StaffUser.updateOne({ _id: staffId, mfaEnabled: true, mfaRecoveryCodeHashes: hash }, { $pull: { mfaRecoveryCodeHashes: hash } });
  return modifiedCount === 1;
};

/** authenticator-ის ჩართვა ან შეცვლა. აბრუნებს აღდგენის კოდებს — ბაზაში მხოლოდ ჰეშები რჩება; null — კოდი არასწორია */
const enable = async (challenge, code) => {
  const counter = matchTotp(decrypt(challenge.staff, challenge.secretEncrypted), code);
  if (counter === null) return null;
  await consumeChallenge(challenge);
  const { codes, hashes } = newRecoveryCodes(challenge.staff);
  const now = new Date();
  const { modifiedCount } = await StaffUser.updateOne(
    // ეტაპი, რომელიც სხვა ფანჯარაში ჩართვამდე დაიწყო, მოქმედ authenticator-ს ვერ ჩაანაცვლებს
    { _id: challenge.staff, isActive: true, mfaEnabled: challenge.replace ? true : { $ne: true } },
    { $set: { mfaEnabled: true, mfaSecretEncrypted: challenge.secretEncrypted, mfaLastCounter: counter, mfaEnrolledAt: now, mfaLastVerifiedAt: now, mfaRecoveryCodeHashes: hashes }, $unset: { mfaEnrollmentCode: 1 } }
  );
  if (!modifiedCount) throw expired();
  return codes;
};

const revokeDevices = (staffId, filter = {}) => StaffTrustedDevice.updateMany({ staff: staffId, revokedAt: null, ...filter }, { $set: { revokedAt: new Date() } });
/** პაროლის ან 2FA-ს შეცვლა, გათიშვა, წაშლა: სანდო მოწყობილობები, დაუსრულებელი შესვლები და სესიები უქმდება */
const revokeAccess = (staffId, { keepSession } = {}) =>
  Promise.all([StaffSession.deleteMany({ staff: staffId, ...(keepSession ? { _id: { $ne: keepSession } } : {}) }), StaffMfaChallenge.deleteMany({ staff: staffId }), revokeDevices(staffId)]);

/** 2FA-ს განულება: ძველი აღარ მოქმედებს, ახლის ჩართვა მხოლოდ პაროლით და ვინაობის დადასტურებით. აბრუნებს ერთჯერად კოდს */
const reset = async (staffId) => {
  const enrollmentCode = randomCode(3, 4);
  const expiresAt = new Date(Date.now() + ENROLLMENT_CODE_HOURS * 60 * MINUTE);
  await StaffUser.updateOne(
    { _id: staffId },
    { $set: { mfaEnabled: false, mfaEnrollmentCode: { hash: sha256(normalizeCode(enrollmentCode)), expiresAt } }, $unset: { mfaSecretEncrypted: 1, mfaRecoveryCodeHashes: 1, mfaLastCounter: 1, mfaEnrolledAt: 1, mfaThrottle: 1 } }
  );
  await revokeAccess(staffId);
  return { enrollmentCode, expiresAt };
};

const warnMfaConfig = () => {
  if (!isConfigured()) console.error('[mfa] STAFF_MFA_ENCRYPTION_KEY არ არის ან არასწორია — პანელში შესვლა დაბლოკილია (npm run mfa:key)');
};

module.exports = {
  isConfigured, assertConfigured, warnMfaConfig, encrypt, decrypt, randomToken, sha256, consumeTotp, setupPayload, reserveAttempt, clearAttempts,
  createChallenge, loadChallenge, attemptChallenge, consumeChallenge, createEmailCode, verifyIdentity, newRecoveryCodes, consumeRecoveryCode,
  enable, revokeDevices, revokeAccess, reset, live, EMAIL_CODE_MINUTES, EMAIL_COOLDOWN_SECONDS, newSecret: () => new Secret({ size: 20 }).base32,
};
