const crypto = require('crypto');
const asyncHandler = require('express-async-handler');
const jwt = require('jsonwebtoken');
const StaffUser = require('../models/StaffUser');
const StaffSession = require('../models/StaffSession');
const { permissionsOf } = require('../constants/staff');
const { recordAudit } = require('../middleware/auth');
const { signStaffToken } = require('../services/tokens');
const { httpError, text } = require('../utils/helpers');
const { PASSWORD_MESSAGE, isStrongPassword } = require('../utils/password');

const profile = (staff) => ({ ...staff.toJSON(), permissions: permissionsOf(staff.role) });

const startSession = async (req, staff) => {
  const sid = crypto.randomUUID();
  const token = signStaffToken(staff._id, sid);
  await StaffSession.create({ _id: sid, staff: staff._id, ip: req.ip, userAgent: text(req.get('User-Agent'), 300), expiresAt: new Date(jwt.decode(token).exp * 1000) });
  return token;
};

// @desc    შესვლა პანელში — მხოლოდ თანამშრომლის ანგარიშით. კლიენტის ანგარიში აქ არ მოქმედებს
// @route   POST /api/admin-auth-login   body: { email, password }
const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) throw httpError(400, 'ელ. ფოსტა და პაროლი სავალდებულოა');
  const staff = await StaffUser.findOne({ email: email.trim().toLowerCase() }).select('+password');
  if (!(await StaffUser.passwordMatches(staff, password))) {
    if (staff) await recordAudit(req, staff, 'admin-auth-login-failed');
    throw httpError(401, 'ელ. ფოსტა ან პაროლი არასწორია');
  }
  if (!staff.isActive) throw httpError(403, 'თქვენი ანგარიში დეაქტივირებულია');
  staff.lastLoginAt = new Date();
  await staff.save();
  const token = await startSession(req, staff);
  await recordAudit(req, staff, 'admin-auth-login');
  res.json({ token, staff: profile(staff) });
});

// @route   POST /api/admin-auth-logout — მხოლოდ მიმდინარე სესია
const logout = asyncHandler(async (req, res) => {
  await StaffSession.deleteOne({ _id: req.staffSessionId });
  res.json({ message: 'სესია დასრულდა' });
});

// @route   GET /api/admin-auth-profile
const getProfile = asyncHandler(async (req, res) => res.json(profile(req.staff)));

// @desc    საკუთარი პაროლის შეცვლა; სხვა მოწყობილობებზე სესიები უქმდება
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
  await StaffSession.deleteMany({ staff: staff._id, _id: { $ne: req.staffSessionId } });
  await recordAudit(req, staff, 'admin-auth-password-change');
  res.json(profile(staff));
});

module.exports = { login, logout, getProfile, changePassword };
