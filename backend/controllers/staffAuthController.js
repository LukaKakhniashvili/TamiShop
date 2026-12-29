const crypto = require('crypto');
const asyncHandler = require('express-async-handler');
const jwt = require('jsonwebtoken');
const StaffUser = require('../models/StaffUser');
const StaffSession = require('../models/StaffSession');
const { recordAudit } = require('../middleware/auth');
const { canDeliver } = require('../services/email/mailer');
const { presentStaff, resolveAccess } = require('../services/staffAccess');
const mfa = require('../services/staffMfa');
const { signStaffToken } = require('../services/tokens');
const devices = require('../services/trustedDevices');
const { httpError, text } = require('../utils/helpers');
const { PASSWORD_MESSAGE, isStrongPassword } = require('../utils/password');

const profile = (staff, access) => ({ ...presentStaff(staff, access.role), permissions: [...access.permissions] });
/** როლი, რომელიც არ არსებობს, გათიშულია ან წაშლილია, შესვლას არ უშვებს */
const requireAccess = async (staff) => {
  const access = await resolveAccess(staff);
  if (!access) throw httpError(403, 'თქვენი როლი არ არის აქტიური. მიმართეთ ადმინისტრატორს.', { code: 'ROLE_INACTIVE' });
  return access;
};

/** შესვლის ბოლო ნაბიჯი — ერთადერთი ადგილი, სადაც პანელის ტოკენი გაიცემა. method: totp | recovery | device | enroll */
const finishLogin = async (req, res, staffId, method) => {
  const now = new Date();
  const staff = await StaffUser.findOneAndUpdate({ _id: staffId, isActive: true, mfaEnabled: true }, { $set: { lastLoginAt: now } }, { returnDocument: 'after' });
  if (!staff) throw httpError(403, 'თქვენი ანგარიში დეაქტივირებულია');
  const access = await requireAccess(staff);
  const sid = crypto.randomUUID();
  const token = signStaffToken(staff._id, sid);
  await StaffSession.create({ _id: sid, staff: staff._id, ip: req.ip, userAgent: text(req.get('User-Agent'), 300), mfaVerifiedAt: now, mfaMethod: method, expiresAt: new Date(jwt.decode(token).exp * 1000) });
  await recordAudit(req, staff, 'admin-auth-login', '', method);
  res.set('Cache-Control', 'no-store');
  return { token, staff: profile(staff, access) };
};

// @desc    პირველი ეტაპი: პაროლი. სრული ტოკენი ბრუნდება მხოლოდ სანდო მოწყობილობაზე, სხვაგან — შეზღუდული ეტაპი (mfa).
//          კლიენტის ანგარიში აქ არ მოქმედებს
// @route   POST /api/admin-auth-login   body: { email, password }
const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) throw httpError(400, 'ელ. ფოსტა და პაროლი სავალდებულოა');
  mfa.assertConfigured();
  const staff = await StaffUser.findOne({ email: email.trim().toLowerCase() }).select('+password');
  if (!(await StaffUser.passwordMatches(staff, password))) {
    if (staff) await recordAudit(req, staff, 'admin-auth-login-failed');
    throw httpError(401, 'ელ. ფოსტა ან პაროლი არასწორია');
  }
  if (!staff.isActive) throw httpError(403, 'თქვენი ანგარიში დეაქტივირებულია');
  await requireAccess(staff);

  const device = staff.mfaEnabled ? await devices.use(req, staff) : null;
  if (device) {
    await recordAudit(req, staff, 'admin-auth-device-used', '', devices.label(device));
    return res.json(await finishLogin(req, res, staff._id, 'device'));
  }
  const step = staff.mfaEnabled ? 'verify' : 'enroll';
  const challenge = await mfa.createChallenge(staff, step);
  return res.set('Cache-Control', 'no-store').json({ mfa: { step, ...challenge, trustedDeviceDays: devices.ttlDays(), ...(step === 'enroll' ? { emailAvailable: canDeliver() } : {}) } });
});

// @desc    მხოლოდ მიმდინარე სესია. სანდო მოწყობილობა რჩება, თუ მისი დავიწყება აშკარად არ მოითხოვეს
// @route   POST /api/admin-auth-logout   body: { forgetDevice?: boolean }
const logout = asyncHandler(async (req, res) => {
  await StaffSession.deleteOne({ _id: req.staffSessionId });
  if (req.body.forgetDevice === true) {
    const device = await devices.forget(req, res, req.staff);
    if (device) await recordAudit(req, req.staff, 'admin-auth-device-revoke', '', devices.label(device));
  }
  res.json({ message: 'სესია დასრულდა' });
});

// @route   GET /api/admin-auth-profile
const getProfile = asyncHandler(async (req, res) => res.set('Cache-Control', 'no-store').json(profile(req.staff, req.access)));

// @desc    საკუთარი პაროლის შეცვლა; სხვა სესიები და ყველა სანდო მოწყობილობა უქმდება
// @route   POST /api/admin-auth-password-change   body: { currentPassword, newPassword }
const changePassword = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  const staff = await StaffUser.findById(req.staff._id).select('+password');
  if (typeof currentPassword !== 'string' || !(await StaffUser.passwordMatches(staff, currentPassword))) throw httpError(400, 'მიმდინარე პაროლი არასწორია');
  if (!isStrongPassword(newPassword)) throw httpError(400, PASSWORD_MESSAGE);
  if (newPassword === currentPassword) throw httpError(400, 'ახალი პაროლი უნდა განსხვავდებოდეს მიმდინარისგან');
  staff.password = newPassword;
  staff.mustChangePassword = false;
  await staff.save();
  await mfa.revokeAccess(staff._id, { keepSession: req.staffSessionId });
  await recordAudit(req, staff, 'admin-auth-password-change');
  res.json(profile(staff, req.access));
});

module.exports = { finishLogin, login, logout, getProfile, changePassword };
