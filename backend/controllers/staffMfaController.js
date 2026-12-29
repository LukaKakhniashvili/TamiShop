const asyncHandler = require('express-async-handler');
const StaffMfaChallenge = require('../models/StaffMfaChallenge');
const StaffUser = require('../models/StaffUser');
const { recordAudit } = require('../middleware/auth');
const { canDeliver } = require('../services/email/mailer');
const { sendStaffIdentityEmail } = require('../services/email/emailService');
const mfa = require('../services/staffMfa');
const devices = require('../services/trustedDevices');
const { httpError, isId, text } = require('../utils/helpers');
const { finishLogin } = require('./staffAuthController');

/*
 * თანამშრომლის ორეტაპიანი ავტორიზაცია. შესვლისას საჭიროა challenge — პაროლის შემოწმების შემდეგ გაცემული
 * შეზღუდული, ერთჯერადი ტოკენი. 2FA-ს გათიშვის ან გვერდის ავლის საჯარო endpoint არ არსებობს.
 */
const wrongCode = () => httpError(400, 'მითითებული კოდი არასწორია.', { code: 'MFA_CODE_INVALID' });
const failed = async (req, staff, details) => {
  await recordAudit(req, staff, 'admin-auth-mfa-failed', '', details);
  throw wrongCode();
};

/** შესვლა კოდით ან აღდგენის კოდით */
const complete = async (req, res, method, check) => {
  mfa.assertConfigured();
  const { challenge, staff } = await mfa.loadChallenge(req.body.challenge, 'verify');
  await mfa.attemptChallenge(challenge);
  if (!(await check(staff._id))) await failed(req, staff, method);
  await mfa.consumeChallenge(challenge);
  await mfa.clearAttempts(staff._id);
  await recordAudit(req, staff, method === 'recovery' ? 'admin-auth-mfa-recovery' : 'admin-auth-mfa-verify');
  return staff;
};

// @desc    მეორე ეტაპი: Authenticator-ის კოდი. rememberDevice — ამ ბრაუზერზე კოდი 30 დღე აღარ მოითხოვება
// @route   POST /api/admin-auth-mfa-verify   body: { challenge, code, rememberDevice? }
const verify = asyncHandler(async (req, res) => {
  const staff = await complete(req, res, 'totp', (id) => mfa.consumeTotp(id, req.body.code));
  const body = await finishLogin(req, res, staff._id, 'totp');
  if (req.body.rememberDevice !== true) return res.json(body);
  const device = await devices.trust(req, res, staff);
  await recordAudit(req, staff, 'admin-auth-device-created', '', devices.label(device));
  return res.json({ ...body, trustedDeviceId: device._id });
});

// @desc    შესვლა ერთჯერადი აღდგენის კოდით. მოწყობილობის დამახსოვრება ამ გზით შეუძლებელია
// @route   POST /api/admin-auth-mfa-recovery   body: { challenge, recoveryCode }
const recover = asyncHandler(async (req, res) => {
  const staff = await complete(req, res, 'recovery', (id) => mfa.consumeRecoveryCode(id, req.body.recoveryCode));
  const { mfaRecoveryCodeHashes = [] } = await StaffUser.findById(staff._id).select('+mfaRecoveryCodeHashes').lean();
  res.json({ ...(await finishLogin(req, res, staff._id, 'recovery')), recoveryCodesLeft: mfaRecoveryCodeHashes.length });
});

// @desc    ჩართვამდე ვინაობის დადასტურება: ერთჯერადი კოდი თანამშრომლის ელ. ფოსტაზე
// @route   POST /api/admin-auth-mfa-identity-send   body: { challenge }
const sendIdentityCode = asyncHandler(async (req, res) => {
  mfa.assertConfigured();
  const { challenge, staff } = await mfa.loadChallenge(req.body.challenge, 'enroll');
  if (!canDeliver()) throw httpError(503, 'წერილის გაგზავნა მიუწვდომელია. გამოიყენეთ ადმინისტრატორისგან მიღებული კოდი.', { code: 'EMAIL_UNAVAILABLE' });
  const code = await mfa.createEmailCode(challenge);
  const { sent, mock } = await sendStaffIdentityEmail({ to: staff.email, code, expiresInMinutes: mfa.EMAIL_CODE_MINUTES });
  if (!sent && !mock) throw httpError(502, 'წერილი ვერ გაიგზავნა. სცადეთ მოგვიანებით ან გამოიყენეთ ადმინისტრატორისგან მიღებული კოდი.', { code: 'EMAIL_FAILED' });
  res.json({ resendAvailableInSeconds: mfa.EMAIL_COOLDOWN_SECONDS, expiresInMinutes: mfa.EMAIL_CODE_MINUTES });
});

// @desc    QR კოდი და გასაღები. identityCode (წერილიდან ან ადმინისტრატორისგან) სავალდებულოა, სანამ ვინაობა არ დადასტურდება
// @route   POST /api/admin-auth-mfa-setup   body: { challenge, identityCode? }
const setup = asyncHandler(async (req, res) => {
  mfa.assertConfigured();
  const { challenge, staff } = await mfa.loadChallenge(req.body.challenge, 'enroll');
  let source = 'reauth';
  if (!challenge.identityVerified) {
    await mfa.attemptChallenge(challenge);
    source = await mfa.verifyIdentity(challenge, req.body.identityCode);
    if (!source) await failed(req, staff, 'identity');
  }
  let encrypted = challenge.secretEncrypted;
  if (!encrypted) {
    encrypted = mfa.encrypt(staff._id, mfa.newSecret());
    const { modifiedCount } = await StaffMfaChallenge.updateOne(
      { ...mfa.live(challenge._id), secretEncrypted: { $exists: false } },
      { $set: { identityVerified: true, attempts: 0, secretEncrypted: encrypted }, $unset: { emailCodeHash: 1, emailCodeExpiresAt: 1 } }
    );
    // პარალელური მოთხოვნა: მოქმედებს პირველად შენახული საიდუმლო
    if (!modifiedCount) encrypted = (await mfa.loadChallenge(req.body.challenge, 'enroll')).challenge.secretEncrypted;
    else await recordAudit(req, staff, 'admin-auth-mfa-enroll-started', '', source);
  }
  res.set('Cache-Control', 'no-store').json(mfa.setupPayload(staff, mfa.decrypt(staff._id, encrypted)));
});

// @desc    ჩართვა (ან შეცვლა) პირველი კოდით. აღდგენის კოდები მხოლოდ ამ პასუხშია; ძველი სესიები და მოწყობილობები უქმდება
// @route   POST /api/admin-auth-mfa-enable   body: { challenge, code }
const enable = asyncHandler(async (req, res) => {
  mfa.assertConfigured();
  const { challenge, staff } = await mfa.loadChallenge(req.body.challenge, 'enroll');
  if (!challenge.identityVerified || !challenge.secretEncrypted) throw httpError(409, 'ჯერ დაადასტურეთ ვინაობა', { code: 'MFA_IDENTITY_REQUIRED' });
  await mfa.attemptChallenge(challenge);
  const recoveryCodes = await mfa.enable(challenge, req.body.code);
  if (!recoveryCodes) await failed(req, staff, 'enroll');
  await Promise.all([mfa.revokeAccess(staff._id), mfa.clearAttempts(staff._id)]);
  await recordAudit(req, staff, 'admin-auth-mfa-enable', '', challenge.replace ? 'replace' : '');
  res.json({ ...(await finishLogin(req, res, staff._id, 'enroll')), recoveryCodes });
});

/** მგრძნობიარე მოქმედება სესიიდან: ხელახლა პაროლი და ახალი კოდი */
const stepUp = async (req, { allowRecovery = false } = {}) => {
  mfa.assertConfigured();
  const { password, code } = req.body;
  await mfa.reserveAttempt(req.staff._id);
  const staff = await StaffUser.findById(req.staff._id).select('+password');
  if (typeof password !== 'string' || !(await StaffUser.passwordMatches(staff, password))) throw httpError(400, 'პაროლი არასწორია', { code: 'PASSWORD_INVALID' });
  const viaTotp = await mfa.consumeTotp(staff._id, code);
  const viaRecovery = !viaTotp && allowRecovery && (await mfa.consumeRecoveryCode(staff._id, code));
  if (!viaTotp && !viaRecovery) await failed(req, req.staff, 'reauth');
  if (viaRecovery) await recordAudit(req, req.staff, 'admin-auth-mfa-recovery');
  await mfa.clearAttempts(staff._id);
};

// @desc    authenticator-ის შეცვლის დაწყება. მოქმედი authenticator ძალაში რჩება, სანამ ახალი არ დადასტურდება
// @route   POST /api/admin-auth-mfa-replace   body: { password, code } — code: Authenticator-ის ან აღდგენის კოდი
const replace = asyncHandler(async (req, res) => {
  await stepUp(req, { allowRecovery: true });
  await StaffMfaChallenge.deleteMany({ staff: req.staff._id, purpose: 'enroll' });
  res.set('Cache-Control', 'no-store').json(await mfa.createChallenge(req.staff, 'enroll', { replace: true, identityVerified: true }));
});

// @desc    ახალი აღდგენის კოდები; ძველები უქმდება
// @route   POST /api/admin-auth-mfa-recovery-codes   body: { password, code }
const regenerateRecoveryCodes = asyncHandler(async (req, res) => {
  await stepUp(req);
  const { codes, hashes } = mfa.newRecoveryCodes(req.staff._id);
  await StaffUser.updateOne({ _id: req.staff._id, mfaEnabled: true }, { $set: { mfaRecoveryCodeHashes: hashes } });
  await recordAudit(req, req.staff, 'admin-auth-mfa-recovery-codes');
  res.set('Cache-Control', 'no-store').json({ recoveryCodes: codes });
});

// @route   GET /api/admin-auth-device-list
const listDevices = asyncHandler(async (req, res) => {
  const [list, staff] = await Promise.all([devices.list(req, req.staff), StaffUser.findById(req.staff._id).select('+mfaRecoveryCodeHashes').lean()]);
  res.json({ devices: list, recoveryCodesLeft: staff?.mfaRecoveryCodeHashes?.length || 0, trustedDeviceDays: devices.ttlDays() });
});

// @desc    მხოლოდ საკუთარი მოწყობილობა
// @route   DELETE /api/admin-auth-device-revoke/:id
const revokeDevice = asyncHandler(async (req, res) => {
  const { modifiedCount } = isId(req.params.id) ? await mfa.revokeDevices(req.staff._id, { _id: req.params.id }) : {};
  if (!modifiedCount) throw httpError(404, 'მოწყობილობა ვერ მოიძებნა');
  await recordAudit(req, req.staff, 'admin-auth-device-revoke', req.params.id);
  res.json({ revoked: modifiedCount });
});

// @route   DELETE /api/admin-auth-device-revoke-all
const revokeAllDevices = asyncHandler(async (req, res) => {
  const { modifiedCount } = await mfa.revokeDevices(req.staff._id);
  await recordAudit(req, req.staff, 'admin-auth-device-revoke-all');
  res.json({ revoked: modifiedCount });
});

// @desc    სხვა თანამშრომლის 2FA-ს განულება: ადმინისტრატორი ხელახლა ადასტურებს ვინაობას და უთითებს მიზეზს.
//          პასუხში ერთჯერადი კოდია, რომლითაც (პაროლთან ერთად) თანამშრომელი ახალ authenticator-ს ჩართავს
// @route   POST /api/admin-user-mfa-reset/:id   body: { reason, password, code }
const resetStaffMfa = asyncHandler(async (req, res) => {
  const reason = text(req.body.reason, 300);
  if (reason.length < 5) throw httpError(400, 'მიუთითეთ განულების მიზეზი');
  const staff = isId(req.params.id) ? await StaffUser.findById(req.params.id) : null;
  if (!staff) throw httpError(404, 'თანამშრომელი ვერ მოიძებნა');
  if (String(staff._id) === String(req.staff._id)) throw httpError(409, 'საკუთარი authenticator შეცვალეთ პროფილიდან', { code: 'OWN_ACCOUNT' });
  await recordAudit(req, req.staff, 'admin-user-mfa-reset-requested', staff._id, reason);
  await stepUp(req);
  const result = await mfa.reset(staff._id);
  res.locals.auditDetails = reason;
  res.set('Cache-Control', 'no-store').json(result);
});

module.exports = { verify, recover, sendIdentityCode, setup, enable, replace, regenerateRecoveryCodes, listDevices, revokeDevice, revokeAllDevices, resetStaffMfa };
