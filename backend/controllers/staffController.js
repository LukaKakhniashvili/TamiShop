/* თანამშრომლების მართვა — მხოლოდ staff.manage უფლებით (ადმინისტრატორი). კლიენტები: customerController.js */
const crypto = require('crypto');
const asyncHandler = require('express-async-handler');
const StaffUser = require('../models/StaffUser');
const StaffSession = require('../models/StaffSession');
const StaffAudit = require('../models/StaffAudit');
const StaffMfaChallenge = require('../models/StaffMfaChallenge');
const StaffTrustedDevice = require('../models/StaffTrustedDevice');
const { revokeAccess } = require('../services/staffMfa');
const { STAFF_ROLES } = require('../constants/staff');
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
const roleInput = (role) => {
  if (!STAFF_ROLES.includes(role)) throw httpError(400, 'არასწორი როლი');
  return role;
};
const nameInput = (value) => {
  const name = text(value, 100);
  if (!name) throw httpError(400, 'შეიყვანეთ სახელი');
  return name;
};

const notSelf = (req, id, message) => {
  if (String(req.staff._id) === String(id)) throw httpError(409, message, { code: 'OWN_ACCOUNT' });
};

/**
 * ერთი აქტიური ადმინისტრატორი მაინც უნდა დარჩეს. შემოწმება ცვლილების შემდეგაა: თუ ორი ადმინისტრატორი
 * ერთდროულად თიშავს ერთმანეთს, ორივე ხედავს შედეგს და ცვლილება უკან ბრუნდება.
 */
const keepLastAdmin = async (before, change) => {
  await change();
  if (before.role !== 'admin' || !before.isActive) return;
  if (await StaffUser.exists({ role: 'admin', isActive: true, password: { $exists: true } })) return;
  await StaffUser.collection.replaceOne({ _id: before._id }, before, { upsert: true });
  throw httpError(409, 'ბოლო აქტიური ადმინისტრატორის გათიშვა, წაშლა ან როლის შეცვლა შეუძლებელია', { code: 'LAST_ADMIN' });
};
const rawStaff = (id) => StaffUser.collection.findOne({ _id: id });

// @route   GET /api/admin-user-list
const listStaff = asyncHandler(async (req, res) => res.json(await StaffUser.find().sort('-createdAt').populate('createdBy', 'firstName lastName')));

// @desc    თანამშრომელი, მისი აქტიური სესიები და ბოლო მოქმედებები
// @route   GET /api/admin-user-details/:id
const getStaff = asyncHandler(async (req, res) => {
  const staff = await findStaff(req.params.id);
  const [sessions, trustedDevices, activity] = await Promise.all([
    StaffSession.find({ staff: staff._id, expiresAt: { $gt: new Date() } }).sort('-createdAt').select('-_id ip userAgent createdAt').lean(),
    StaffTrustedDevice.countDocuments({ staff: staff._id, revokedAt: null, expiresAt: { $gt: new Date() } }),
    StaffAudit.find({ $or: [{ staff: staff._id }, { target: String(staff._id) }] }).sort('-createdAt').limit(30).select('staff staffName action target details createdAt').lean(),
  ]);
  res.json({ ...staff.toJSON(), sessions, trustedDevices, activity });
});

// @desc    ახალი თანამშრომელი. პაროლი დროებითია — პირველი შესვლისას იცვლება. კლიენტის ანგარიში არ იქმნება
// @route   POST /api/admin-user-create   body: { firstName, lastName, email, password, role, isActive? }
const createStaff = asyncHandler(async (req, res) => {
  const { firstName, lastName, email, password, role, isActive } = req.body;
  if (!isStrongPassword(password)) throw httpError(400, PASSWORD_MESSAGE);
  const staff = await StaffUser.create({
    firstName: nameInput(firstName),
    lastName: text(lastName, 100),
    email: await emailInput(email),
    password,
    role: roleInput(role),
    isActive: isActive !== false,
    mustChangePassword: true,
    createdBy: req.staff._id,
  });
  res.locals.auditTarget = staff._id;
  res.status(201).json(staff);
});

// @route   PUT /api/admin-user-update/:id   body: { firstName, lastName, email }
const updateStaff = asyncHandler(async (req, res) => {
  const staff = await findStaff(req.params.id);
  const { firstName, lastName, email } = req.body;
  if (firstName !== undefined) staff.firstName = nameInput(firstName);
  if (lastName !== undefined) staff.lastName = text(lastName, 100);
  if (email !== undefined) staff.email = await emailInput(email, staff._id);
  res.json(await staff.save());
});

// @route   PUT /api/admin-user-role-update/:id   body: { role }
const updateStaffRole = asyncHandler(async (req, res) => {
  const role = roleInput(req.body.role);
  const staff = await findStaff(req.params.id);
  notSelf(req, staff._id, 'საკუთარი როლის შეცვლა შეუძლებელია');
  await keepLastAdmin(await rawStaff(staff._id), () => StaffUser.updateOne({ _id: staff._id }, { $set: { role } }));
  res.json(await findStaff(req.params.id));
});

// @desc    დეაქტივაცია ყველა სესიას მაშინვე აუქმებს
// @route   PUT /api/admin-user-status-update/:id   body: { isActive: boolean }
const updateStaffStatus = asyncHandler(async (req, res) => {
  const { isActive } = req.body;
  if (typeof isActive !== 'boolean') throw httpError(400, 'არასწორი სტატუსი');
  const staff = await findStaff(req.params.id);
  notSelf(req, staff._id, 'საკუთარი ანგარიშის გათიშვა შეუძლებელია');
  await keepLastAdmin(await rawStaff(staff._id), () => StaffUser.updateOne({ _id: staff._id }, { $set: { isActive } }));
  if (!isActive) await revokeAccess(staff._id);
  res.json(await findStaff(req.params.id));
});

// @desc    ახალი დროებითი პაროლი. პასუხში ერთხელ ბრუნდება და სხვაგან არსად ჩანს; სესიები და სანდო მოწყობილობები უქმდება
// @route   POST /api/admin-user-password-reset/:id
const resetStaffPassword = asyncHandler(async (req, res) => {
  const staff = await findStaff(req.params.id);
  notSelf(req, staff._id, 'საკუთარი პაროლი შეცვალეთ პროფილიდან');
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
  staff.mustChangePassword = true;
  res.json(await staff.save());
});

// @route   POST /api/admin-user-sessions-revoke/:id
const revokeStaffSessions = asyncHandler(async (req, res) => {
  const staff = await findStaff(req.params.id);
  const [{ deletedCount }] = await Promise.all([StaffSession.deleteMany({ staff: staff._id, _id: { $ne: req.staffSessionId } }), StaffMfaChallenge.deleteMany({ staff: staff._id })]);
  res.json({ revoked: deletedCount });
});

// @route   DELETE /api/admin-user-delete/:id — შეკვეთების ისტორიასა და აუდიტში სახელი რჩება
const deleteStaff = asyncHandler(async (req, res) => {
  const staff = await findStaff(req.params.id);
  notSelf(req, staff._id, 'საკუთარი ანგარიშის წაშლა შეუძლებელია');
  await keepLastAdmin(await rawStaff(staff._id), () => staff.deleteOne());
  await revokeAccess(staff._id);
  res.json({ message: 'თანამშრომელი წაიშალა' });
});

module.exports = { listStaff, getStaff, createStaff, updateStaff, updateStaffRole, updateStaffStatus, resetStaffPassword, expireStaffPassword, revokeStaffSessions, deleteStaff };
