/* თანამშრომლების მართვა (staff.* უფლებები). როლები: roleController.js, კლიენტები: customerController.js */
const crypto = require('crypto');
const asyncHandler = require('express-async-handler');
const Role = require('../models/Role');
const StaffUser = require('../models/StaffUser');
const StaffSession = require('../models/StaffSession');
const StaffAudit = require('../models/StaffAudit');
const StaffMfaChallenge = require('../models/StaffMfaChallenge');
const StaffTrustedDevice = require('../models/StaffTrustedDevice');
const { revokeAccess } = require('../services/staffMfa');
const { assertPermission, hasPermission, recordAudit } = require('../middleware/auth');
const { isUsable, presentStaff, roleOf } = require('../services/staffAccess');
const { confirmOperation, staffConfirmations } = require('../services/confirmation');
const { assertManageable, keepLastAdmin } = require('../services/staffGuard');
const { httpError, isId, text } = require('../utils/helpers');
const { PASSWORD_MESSAGE, isStrongPassword } = require('../utils/password');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const findStaff = async (id) => {
  const staff = isId(id) ? await StaffUser.findById(id) : null;
  if (!staff) throw httpError(404, 'თანამშრომელი ვერ მოიძებნა');
  return staff;
};
const emailInput = async (value, exceptId) => {
  const email = text(value, 200).toLowerCase();
  if (!EMAIL_RE.test(email)) throw httpError(400, 'შეიყვანეთ სწორი ელ. ფოსტა');
  if (await StaffUser.exists({ email, _id: { $ne: exceptId } })) throw httpError(400, 'თანამშრომელი ამ ელ. ფოსტით უკვე არსებობს');
  return email;
};
/** ახალი მინიჭება მხოლოდ მოქმედ როლზე */
const roleInput = async (id) => {
  const role = isId(id) ? await Role.findById(id).lean() : null;
  if (!role || role.isDeleted) throw httpError(400, 'არასწორი როლი', { code: 'ROLE_INVALID' });
  if (!isUsable(role)) throw httpError(409, 'როლი გათიშულია — ჯერ გაააქტიურეთ ან აირჩიეთ სხვა', { code: 'ROLE_INACTIVE' });
  return role;
};
const roleRef = (role) => (role ? { key: role.key, name: role.name } : null);
const present = async (staff) => presentStaff(staff, await roleOf(staff));
const nameInput = (value) => {
  const name = text(value, 100);
  if (!name) throw httpError(400, 'შეიყვანეთ სახელი');
  return name;
};

const notSelf = (req, id, message) => {
  if (String(req.staff._id) === String(id)) throw httpError(409, message, { code: 'OWN_ACCOUNT' });
};

const rawStaff = (id) => StaffUser.collection.findOne({ _id: id });

// @route   GET /api/admin-user-list
const listStaff = asyncHandler(async (req, res) => {
  const [staff, roles] = await Promise.all([StaffUser.find().sort('-createdAt').populate('createdBy', 'firstName lastName'), Role.find().lean()]);
  const byId = new Map(roles.map((r) => [String(r._id), r]));
  res.json(staff.map((s) => presentStaff(s, byId.get(String(s.roleId)))));
});

// @desc    თანამშრომელი, მისი აქტიური სესიები და (audit.view უფლებით) ბოლო მოქმედებები
// @route   GET /api/admin-user-details/:id
const getStaff = asyncHandler(async (req, res) => {
  const staff = await findStaff(req.params.id);
  const [sessions, trustedDevices, activity] = await Promise.all([
    StaffSession.find({ staff: staff._id, expiresAt: { $gt: new Date() } }).sort('-createdAt').select('-_id ip userAgent createdAt').lean(),
    StaffTrustedDevice.countDocuments({ staff: staff._id, revokedAt: null, expiresAt: { $gt: new Date() } }),
    hasPermission(req, 'audit.view') ? StaffAudit.find({ $or: [{ staff: staff._id }, { target: String(staff._id) }] }).sort('-createdAt').limit(30).select('staff staffName action target details result createdAt').lean() : null,
  ]);
  const role = await roleOf(staff);
  res.json({ ...presentStaff(staff, role), sessions, trustedDevices, activity, confirmations: staffConfirmations(role) });
});

// @desc    ახალი თანამშრომელი. პაროლი დროებითია — პირველი შესვლისას იცვლება. კლიენტის ანგარიში არ იქმნება
// @route   POST /api/admin-user-create   body: { firstName, lastName, email, password, roleId, isActive?, stepUp? }
const createStaff = asyncHandler(async (req, res) => {
  const { firstName, lastName, email, password, roleId, isActive } = req.body;
  if (!isStrongPassword(password)) throw httpError(400, PASSWORD_MESSAGE);
  const fields = { firstName: nameInput(firstName), lastName: text(lastName, 100), email: await emailInput(email) };
  const role = await roleInput(roleId);
  await confirmOperation(req, 'admin-user-create', { next: role });
  const staff = await StaffUser.create({
    ...fields,
    password,
    roleId: role._id,
    role: role.key,
    isActive: isActive !== false,
    mustChangePassword: true,
    createdBy: req.staff._id,
  });
  // როლი ამასობაში შეიძლებოდა გათიშულიყო ან წაშლილიყო
  await roleInput(roleId).catch(async (err) => {
    await staff.deleteOne();
    throw err;
  });
  res.locals.audit = { target: staff._id };
  await recordAudit(req, req.staff, 'admin-user-role-assign', staff._id, '', { role: role._id, previous: null, next: roleRef(role) });
  res.status(201).json(await present(staff));
});

// @route   PUT /api/admin-user-update/:id   body: { firstName, lastName, email, stepUp? }
const updateStaff = asyncHandler(async (req, res) => {
  const staff = await findStaff(req.params.id);
  await assertManageable(req, staff);
  const { firstName, lastName, email } = req.body;
  if (firstName !== undefined) staff.firstName = nameInput(firstName);
  if (lastName !== undefined) staff.lastName = text(lastName, 100);
  if (email !== undefined) staff.email = await emailInput(email, staff._id);
  await confirmOperation(req, 'admin-user-update', { role: await roleOf(staff), emailChanged: staff.isModified('email') });
  res.json(await present(await staff.save()));
});

// @desc    როლის შეცვლა მაშინვე მოქმედებს მიმდინარე სესიებზეც
// @route   PUT /api/admin-user-role-update/:id   body: { roleId, stepUp? }
const updateStaffRole = asyncHandler(async (req, res) => {
  const staff = await findStaff(req.params.id);
  notSelf(req, staff._id, 'საკუთარი როლის შეცვლა შეუძლებელია');
  const role = await roleInput(req.body.roleId);
  const before = await rawStaff(staff._id);
  const previous = await roleOf(before);
  if (String(before.roleId) === String(role._id)) throw httpError(409, 'თანამშრომელს ეს როლი უკვე აქვს', { code: 'ROLE_UNCHANGED' });
  await confirmOperation(req, 'admin-user-role-update', { role: previous, next: role });
  const assign = (from, to) => StaffUser.updateOne({ _id: staff._id, roleId: from ?? null }, { $set: { roleId: to?._id ?? null, role: to?.key ?? before.role } });
  await keepLastAdmin(before, async () => {
    if (!(await assign(before.roleId, role)).modifiedCount) throw httpError(409, 'როლი ამასობაში შეიცვალა. განაახლეთ მონაცემები.', { code: 'ROLE_CONFLICT' });
  });
  // როლი ამასობაში შეიძლებოდა გათიშულიყო ან წაშლილიყო (roleController ასევე ცვლილების შემდეგ ამოწმებს)
  await roleInput(req.body.roleId).catch(async (err) => {
    await assign(role._id, previous);
    throw err;
  });
  res.locals.audit = { role: role._id, details: `${previous?.name || '—'} → ${role.name}`, previous: roleRef(previous), next: roleRef(role) };
  res.json(await present(await findStaff(req.params.id)));
});

// @desc    დეაქტივაცია ყველა სესიას მაშინვე აუქმებს
// @route   PUT /api/admin-user-status-update/:id   body: { isActive: boolean, stepUp? }
const updateStaffStatus = asyncHandler(async (req, res) => {
  const { isActive } = req.body;
  if (typeof isActive !== 'boolean') throw httpError(400, 'არასწორი სტატუსი');
  assertPermission(req, isActive ? 'staff.activate' : 'staff.deactivate');
  const staff = await findStaff(req.params.id);
  await assertManageable(req, staff);
  notSelf(req, staff._id, 'საკუთარი ანგარიშის გათიშვა შეუძლებელია');
  await confirmOperation(req, 'admin-user-status-update', { role: await roleOf(staff), isActive });
  await keepLastAdmin(await rawStaff(staff._id), () => StaffUser.updateOne({ _id: staff._id }, { $set: { isActive } }));
  if (!isActive) await revokeAccess(staff._id);
  res.locals.audit = { details: isActive ? 'გააქტიურდა' : 'გაითიშა' };
  res.json(await present(await findStaff(req.params.id)));
});

// @desc    ახალი დროებითი პაროლი. პასუხში ერთხელ ბრუნდება და სხვაგან არსად ჩანს; სესიები და სანდო მოწყობილობები უქმდება
// @route   POST /api/admin-user-password-reset/:id   body: { stepUp }
const resetStaffPassword = asyncHandler(async (req, res) => {
  const staff = await findStaff(req.params.id);
  notSelf(req, staff._id, 'საკუთარი პაროლი შეცვალეთ პროფილიდან');
  await assertManageable(req, staff);
  await confirmOperation(req, 'admin-user-password-reset');
  const temporaryPassword = `Aa1${crypto.randomBytes(9).toString('base64url')}`;
  staff.password = temporaryPassword;
  staff.mustChangePassword = true;
  await staff.save();
  await revokeAccess(staff._id);
  res.set('Cache-Control', 'no-store').json({ temporaryPassword });
});

// @desc    პაროლის შეცვლის მოთხოვნა — ძველი პაროლი მოქმედებს მხოლოდ ახლის დასაყენებლად
// @route   PUT /api/admin-user-password-expire/:id
const expireStaffPassword = asyncHandler(async (req, res) => {
  const staff = await findStaff(req.params.id);
  await assertManageable(req, staff);
  staff.mustChangePassword = true;
  res.json(await present(await staff.save()));
});

// @route   POST /api/admin-user-sessions-revoke/:id
const revokeStaffSessions = asyncHandler(async (req, res) => {
  const staff = await findStaff(req.params.id);
  await assertManageable(req, staff);
  await confirmOperation(req, 'admin-user-sessions-revoke', { role: await roleOf(staff) });
  const [{ deletedCount }] = await Promise.all([StaffSession.deleteMany({ staff: staff._id, _id: { $ne: req.staffSessionId } }), StaffMfaChallenge.deleteMany({ staff: staff._id })]);
  res.json({ revoked: deletedCount });
});

// @route   DELETE /api/admin-user-delete/:id — შეკვეთების ისტორიასა და აუდიტში სახელი რჩება
const deleteStaff = asyncHandler(async (req, res) => {
  const staff = await findStaff(req.params.id);
  notSelf(req, staff._id, 'საკუთარი ანგარიშის წაშლა შეუძლებელია');
  await assertManageable(req, staff);
  await confirmOperation(req, 'admin-user-delete', { role: await roleOf(staff) });
  await keepLastAdmin(await rawStaff(staff._id), () => staff.deleteOne());
  await revokeAccess(staff._id);
  res.json({ message: 'თანამშრომელი წაიშალა' });
});

module.exports = { listStaff, getStaff, createStaff, updateStaff, updateStaffRole, updateStaffStatus, resetStaffPassword, expireStaffPassword, revokeStaffSessions, deleteStaff };
