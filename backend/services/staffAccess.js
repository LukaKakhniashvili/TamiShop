const Role = require('../models/Role');
const { ALL_PERMISSIONS, isDelegable } = require('../constants/permissions');

/*
 * თანამშრომლის უფლებების გამოთვლა — ერთადერთი ადგილი. ყოველ მოთხოვნაზე ბაზიდან იკითხება: ქეში და ტოკენში ჩაწერილი
 * უფლებები არ არსებობს, ამიტომ როლის ცვლილება მაშინვე მოქმედებს. როლი, რომელიც არ არსებობს, გათიშულია ან წაშლილია,
 * წვდომას არ იძლევა; ძველი staff_users.role ველი წვდომისთვის არასდროს იკითხება.
 */
const ADMIN_KEY = 'admin';
const isAdministrator = (role) => Boolean(role?.isProtected && role.key === ADMIN_KEY);
const isUsable = (role) => Boolean(role && role.isActive && !role.isDeleted);

/** როლის უფლებები სტატუსის მიუხედავად. ბაზაში მოხვედრილი უცნობი ან მხოლოდ ადმინისტრატორის უფლება იგნორირდება */
const permissionsOf = (role) => (isAdministrator(role) ? ALL_PERMISSIONS : ALL_PERMISSIONS.filter((p) => isDelegable(p) && role?.permissions?.includes(p)));

const roleOf = (staff) => (staff.roleId ? Role.findById(staff.roleId).lean() : null);

/** { role, isAdministrator, permissions: Set } ან null, თუ როლი წვდომას არ იძლევა */
const resolveAccess = async (staff) => {
  const role = await roleOf(staff);
  return isUsable(role) ? { role, isAdministrator: isAdministrator(role), permissions: new Set(permissionsOf(role)) } : null;
};

const administratorRole = () => Role.findOne({ key: ADMIN_KEY, isProtected: true }).lean();

const roleSummary = (role) =>
  role ? { _id: role._id, key: role.key, name: role.name, nameEn: role.nameEn, isActive: role.isActive, isDeleted: Boolean(role.isDeleted), isSystem: Boolean(role.isSystem), isProtected: Boolean(role.isProtected) } : null;
/** თანამშრომელი პასუხისთვის: role — როლის მიმდინარე მონაცემები და არა ძველი ტექსტური ველი */
const presentStaff = (staff, role) => {
  const { roleId, ...rest } = staff.toJSON ? staff.toJSON() : staff;
  return { ...rest, role: roleSummary(role) };
};

module.exports = { isAdministrator, isUsable, permissionsOf, roleOf, resolveAccess, administratorRole, roleSummary, presentStaff };
