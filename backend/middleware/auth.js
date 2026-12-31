const crypto = require('crypto');
const asyncHandler = require('express-async-handler');
const User = require('../models/User');
const StaffUser = require('../models/StaffUser');
const StaffSession = require('../models/StaffSession');
const StaffAudit = require('../models/StaffAudit');
const { REGISTRY, isPermission } = require('../constants/permissions');
const { resolveAccess } = require('../services/staffAccess');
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

const ACTIVITY_MS = 60 * 60 * 1000;
const loadCustomer = async (req) => {
  const token = bearer(req);
  const decoded = token && decode(verifyCustomerToken, token);
  const user = decoded ? await User.findOne({ _id: decoded.id, ...User.CUSTOMERS }).select('-__v') : null;
  if (!user?.isActive) return null;
  // პაროლის შეცვლის შემდეგ მანამდე გაცემული ტოკენები უქმდება
  if (user.passwordChangedAt && decoded.iat * 1000 < user.passwordChangedAt.getTime() - 1000) return null;
  // ბოლო აქტივობა საათში ერთხელ იწერება
  if (!(Date.now() - user.lastActiveAt < ACTIVITY_MS)) await User.updateOne({ _id: user._id }, { $set: { lastActiveAt: new Date() } }, { timestamps: false });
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

/** მოქმედი სესია, რომელიც ორეტაპიანი ავტორიზაციით გაიხსნა, და მოქმედი როლი; სხვა შემთხვევაში null */
const loadStaffSession = async (req) => {
  const token = bearer(req);
  const decoded = token && decode(verifyStaffToken, token);
  if (!decoded) return null;
  const [staff, session] = await Promise.all([StaffUser.findById(decoded.id), StaffSession.findOne({ _id: String(decoded.sid), staff: decoded.id }).lean()]);
  if (!staff?.isActive || !staff.mfaEnabled || !session?.mfaVerifiedAt) return null;
  // როლის გარეშე (წაშლილი, გათიშული, მიუნიჭებელი) ანგარიში ისეთივე უმოქმედოა, როგორც გათიშული
  const access = await resolveAccess(staff);
  return access && { staff, session, access };
};

/** მხოლოდ სესია: პროფილი, პაროლის შეცვლა და გასვლა ხელმისაწვდომია დროებითი პაროლითაც */
const authenticateStaffSession = asyncHandler(async (req, res, next) => {
  const loaded = await loadStaffSession(req);
  if (!loaded) throw unauthorized();
  req.staff = loaded.staff;
  req.staffSessionId = loaded.session._id;
  req.access = loaded.access;
  next();
});

const requirePasswordChanged = (req, res, next) =>
  next(req.staff.mustChangePassword ? httpError(403, 'გასაგრძელებლად შეცვალეთ დროებითი პაროლი', { code: 'PASSWORD_CHANGE_REQUIRED' }) : undefined);
const authenticateStaff = [authenticateStaffSession, requirePasswordChanged];

const staffName = (staff) => `${staff.firstName || ''} ${staff.lastName || ''}`.trim() || staff.email;
/** extra: { role, previous, next, result, confirmation } — როლებისა და უფლებების ცვლილებები. ერთი მოთხოვნის ჩანაწერებს საერთო requestId აქვს */
const recordAudit = (req, staff, action, target = '', details = '', extra = {}) => {
  req.auditId ||= crypto.randomUUID();
  return StaffAudit.create({
    result: action.endsWith('-failed') ? 'failed' : 'success',
    ...(req.confirmation ? { confirmation: req.confirmation } : {}),
    ...extra,
    staff: staff._id,
    staffName: staffName(staff),
    action,
    target: String(target || ''),
    details: String(details || '').slice(0, 300),
    ip: req.ip,
    requestId: req.auditId,
  }).catch((err) => console.error('[audit]', err.message));
};

// ---------------------------------------------------------------- უფლებები → req.access

const hasPermission = (req, permission) => Boolean(req.access?.permissions.has(permission));

// ერთი და იგივე უარყოფილი მცდელობა აუდიტში წუთში ერთხელ იწერება — ჟურნალის გავსება რომ ვერ შეძლონ
const DENIED_WINDOW_MS = 60 * 1000;
const recentDenials = new Map();
const auditDenial = (req, permissions, details = '') => {
  const action = req.path.split('/')[1];
  const id = `${req.staff._id}|${action}|${permissions}`;
  const now = Date.now();
  if (recentDenials.size > 1000) for (const [key, at] of recentDenials) if (now - at > DENIED_WINDOW_MS) recentDenials.delete(key);
  if (now - (recentDenials.get(id) || 0) < DENIED_WINDOW_MS) return;
  recentDenials.set(id, now);
  recordAudit(req, req.staff, action, req.params.id, details || `საჭიროა: ${permissions.join(', ')}`, { result: 'denied', role: req.access.role._id });
};
const forbidden = (req, permissions) => {
  if (permissions.some((p) => REGISTRY.get(p).trackDenied)) auditDenial(req, permissions);
  return httpError(403, 'წვდომა აკრძალულია - არასაკმარისი უფლებები', { code: 'FORBIDDEN' });
};
const known = (permissions) => {
  const unknown = permissions.filter((p) => !isPermission(p));
  if (!permissions.length || unknown.length) throw new Error(`უცნობი უფლება: ${unknown.join(', ') || '(ცარიელი)'}`);
  return permissions;
};
/** permissions/mode მიბმულია ფუნქციაზე, რომ ტესტმა შეამოწმოს: დაუფარავი endpoint არ არსებობს */
const guard = (mode, permissions) => {
  known(permissions);
  const check = (req, res, next) => next(req.access && permissions[mode]((p) => hasPermission(req, p)) ? undefined : req.access ? forbidden(req, permissions) : unauthorized());
  return Object.assign(check, { permissions, mode });
};
const requireAllPermissions = (...permissions) => guard('every', permissions);
const requireAnyPermission = (...permissions) => guard('some', permissions);
const requirePermission = (permission) => guard('every', [permission]);

/** შემოწმება controller-ში, როცა საჭირო უფლება მოთხოვნის შინაარსზეა დამოკიდებული (სტატუსი, ფასი, მარაგი) */
const assertPermission = (req, ...permissions) => {
  const missing = known(permissions).filter((p) => !hasPermission(req, p));
  if (missing.length) throw forbidden(req, missing);
};
/**
 * isActive ველის ცვლილება: ჩართვა და გამორთვა ცალკე უფლებებია. ახალი ჩანაწერი (before === undefined) ჩართვის უფლების
 * გარეშე გამორთული იქმნება, აშკარა isActive: true კი უარყოფილია. აბრუნებს საბოლოო მნიშვნელობას.
 */
const authorizeActivation = (req, module, before, after, requested) => {
  if (before === undefined && after && requested === undefined && !hasPermission(req, `${module}.activate`)) return false;
  if (Boolean(before) !== Boolean(after)) assertPermission(req, `${module}.${after ? 'activate' : 'deactivate'}`);
  return after;
};

/** წარმატებული ცვლილებები და ექსპორტი აუდიტში იწერება; ნახვა — არა */
const auditStaffAction = (req, res, next) => {
  const action = req.path.split('/')[1];
  if (req.method !== 'GET' || action.endsWith('-export')) {
    // controller-ს შეუძლია ჩანაწერის შევსება: res.locals.audit = { action, target, details, role, previous, next }
    res.on('finish', () => {
      if (res.statusCode >= 400 || res.locals.audit === false) return; // false — მოქმედება ბიზნესმონაცემს არ ცვლის (გადახედვა, წაკითხვის ნიშანი)
      const { action: name = action, target = req.params.id, details, ...extra } = res.locals.audit || {};
      recordAudit(req, req.staff, name, target, details, extra);
    });
  }
  next();
};

/** ადმინისტრაციული endpoint-ის დაცვა ერთი ხაზით: staff('orders.view'); რამდენიმე უფლებიდან ყველა ან ერთ-ერთი — staff.any(...) */
const staff = (...permissions) => [...authenticateStaff, requireAllPermissions(...permissions), auditStaffAction];
staff.any = (...permissions) => [...authenticateStaff, requireAnyPermission(...permissions), auditStaffAction];

module.exports = {
  authenticateCustomer, optionalCustomer, loadStaffSession, authenticateStaffSession, authenticateStaff,
  requirePermission, requireAllPermissions, requireAnyPermission, hasPermission, assertPermission, authorizeActivation, auditDenial, staff, staffName, recordAudit,
};
