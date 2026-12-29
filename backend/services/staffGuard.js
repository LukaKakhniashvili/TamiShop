const StaffUser = require('../models/StaffUser');
const { auditDenial } = require('../middleware/auth');
const { httpError } = require('../utils/helpers');
const { administratorRole, isAdministrator, permissionsOf, roleOf } = require('./staffAccess');

/**
 * თანამშრომელს, რომელიც ადმინისტრატორი არ არის, შეუძლია მხოლოდ ისეთი ანგარიშის მართვა, რომლის როლს მასზე მეტი უფლება
 * არ აქვს. სხვაგვარად პაროლისა და 2FA-ს განულებით სხვის (მათ შორის ადმინისტრატორის) ანგარიშს დაეუფლებოდა.
 */
const assertManageable = async (req, target) => {
  if (req.access.isAdministrator) return;
  const role = await roleOf(target);
  if (!isAdministrator(role) && permissionsOf(role).every((p) => req.access.permissions.has(p))) return;
  auditDenial(req, [], 'ანგარიშს მეტი უფლება აქვს');
  throw httpError(403, 'ამ თანამშრომლის ანგარიშს მხოლოდ ადმინისტრატორი მართავს', { code: 'STAFF_PROTECTED' });
};

/**
 * ერთი აქტიური ადმინისტრატორი მაინც უნდა დარჩეს. შემოწმება ცვლილების შემდეგაა: თუ ორი ადმინისტრატორი
 * ერთდროულად თიშავს ერთმანეთს, ორივე ხედავს შედეგს და ცვლილება უკან ბრუნდება. before — ჩანაწერი ბაზიდან, უცვლელად.
 */
const keepLastAdmin = async (before, change) => {
  await change();
  const admin = await administratorRole();
  if (String(before.roleId) !== String(admin?._id) || !before.isActive) return;
  if (await StaffUser.exists({ roleId: admin._id, isActive: true, password: { $exists: true } })) return;
  await StaffUser.collection.replaceOne({ _id: before._id }, before, { upsert: true });
  throw httpError(409, 'ბოლო აქტიური ადმინისტრატორის გათიშვა, წაშლა ან როლის შეცვლა შეუძლებელია', { code: 'LAST_ADMIN' });
};

module.exports = { assertManageable, keepLastAdmin };
