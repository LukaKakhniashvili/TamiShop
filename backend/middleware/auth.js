const asyncHandler = require('express-async-handler');
const User = require('../models/User');
const StaffUser = require('../models/StaffUser');
const StaffSession = require('../models/StaffSession');
const StaffAudit = require('../models/StaffAudit');
const { permissionsOf } = require('../constants/staff');
const { verifyCustomerToken, verifyStaffToken } = require('../services/tokens');
const { httpError } = require('../utils/helpers');

const bearer = (req) => /^Bearer (\S+)$/.exec(req.headers.authorization || '')?.[1];
const unauthorized = () => httpError(401, 'სესია არ არის აქტიური. გაიარეთ ავტორიზაცია თავიდან.', { code: 'UNAUTHORIZED' });
const decode = (verify, token) => {
  try {
    return verify(token);
  } catch {
    return null; // არასწორი, ვადაგასული ან სხვა აპლიკაციის ტოკენი
  }
};

// ---------------------------------------------------------------- კლიენტი → req.user

const loadCustomer = async (req) => {
  const token = bearer(req);
  const decoded = token && decode(verifyCustomerToken, token);
  const user = decoded ? await User.findOne({ _id: decoded.id, ...User.CUSTOMERS }).select('-__v') : null;
  if (!user?.isActive) return null;
  // პაროლის შეცვლის შემდეგ მანამდე გაცემული ტოკენები უქმდება
  if (user.passwordChangedAt && decoded.iat * 1000 < user.passwordChangedAt.getTime() - 1000) return null;
  return user;
};

const authenticateCustomer = asyncHandler(async (req, res, next) => {
  req.user = await loadCustomer(req);
  if (!req.user) throw unauthorized();
  next();
});

/** საჯარო endpoint: ვალიდური ტოკენი ავსებს req.user-ს, დანარჩენი — ანონიმური */
const optionalCustomer = asyncHandler(async (req, res, next) => {
  req.user = (await loadCustomer(req)) || undefined;
  next();
});

// ---------------------------------------------------------------- თანამშრომელი → req.staff

/** მოქმედი სესია, რომელიც ორეტაპიანი ავტორიზაციით გაიხსნა; სხვა შემთხვევაში null */
const loadStaffSession = async (req) => {
  const token = bearer(req);
  const decoded = token && decode(verifyStaffToken, token);
  if (!decoded) return null;
  const [staff, session] = await Promise.all([StaffUser.findById(decoded.id), StaffSession.findOne({ _id: String(decoded.sid), staff: decoded.id }).lean()]);
  return staff?.isActive && staff.mfaEnabled && session?.mfaVerifiedAt ? { staff, session } : null;
};

/** მხოლოდ სესია: პროფილი, პაროლის შეცვლა და გასვლა ხელმისაწვდომია დროებითი პაროლითაც */
const authenticateStaffSession = asyncHandler(async (req, res, next) => {
  const loaded = await loadStaffSession(req);
  if (!loaded) throw unauthorized();
  req.staff = loaded.staff;
  req.staffSessionId = loaded.session._id;
  next();
});

const requirePasswordChanged = (req, res, next) =>
  next(req.staff.mustChangePassword ? httpError(403, 'გასაგრძელებლად შეცვალეთ დროებითი პაროლი', { code: 'PASSWORD_CHANGE_REQUIRED' }) : undefined);
const authenticateStaff = [authenticateStaffSession, requirePasswordChanged];

const authorizeStaffPermissions = (...required) => (req, res, next) => {
  const granted = permissionsOf(req.staff?.role);
  next(required.every((p) => granted.includes(p)) ? undefined : httpError(403, 'წვდომა აკრძალულია - არასაკმარისი უფლებები', { code: 'FORBIDDEN' }));
};

const staffName = (staff) => `${staff.firstName || ''} ${staff.lastName || ''}`.trim() || staff.email;
const recordAudit = (req, staff, action, target = '', details = '') =>
  StaffAudit.create({ staff: staff._id, staffName: staffName(staff), action, target: String(target || ''), details: String(details || '').slice(0, 300), ip: req.ip }).catch((err) => console.error('[audit]', err.message));

/** წარმატებული ცვლილებები და ექსპორტი აუდიტში იწერება; ნახვა — არა */
const auditStaffAction = (req, res, next) => {
  const action = req.path.split('/')[1];
  if (req.method !== 'GET' || action.endsWith('-export')) {
    res.on('finish', () => res.statusCode < 400 && recordAudit(req, req.staff, action, req.params.id || res.locals.auditTarget, res.locals.auditDetails));
  }
  next();
};

/** ადმინისტრაციული endpoint-ის დაცვა ერთი ხაზით: staff('orders.manage') */
const staff = (...permissions) => [...authenticateStaff, authorizeStaffPermissions(...permissions), auditStaffAction];

module.exports = { authenticateCustomer, optionalCustomer, loadStaffSession, authenticateStaffSession, authenticateStaff, authorizeStaffPermissions, staff, staffName, recordAudit };
