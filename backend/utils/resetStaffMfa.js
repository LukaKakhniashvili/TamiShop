// ორეტაპიანი ავტორიზაციის აღდგენა სერვერიდან — როცა პანელით განულება შეუძლებელია (ბოლო ადმინისტრატორმა დაკარგა
// authenticator და აღდგენის კოდები) ან წერილით დადასტურება მიუწვდომელია. საჭიროა ბაზასთან პირდაპირი წვდომა (MONGO_URI).
//
//   npm run staff:mfa-reset -- --email=<ელ. ფოსტა> --reason="<მიზეზი>"                              მხოლოდ შემოწმება
//   npm run staff:mfa-reset -- --email=<ელ. ფოსტა> --reason="<მიზეზი>" --apply --confirm-db=<ბაზა>  შესრულება
//
// პაროლს არ ცვლის და შესვლას არ ხსნის: იბეჭდება ერთჯერადი კოდი (24 საათი), რომელიც პაროლთან ერთად ახალი
// authenticator-ის ჩასართავად არის საჭირო. სესიები, სანდო მოწყობილობები და აღდგენის კოდები უქმდება; იწერება აუდიტში.
require('dotenv').config();
const os = require('os');
const mongoose = require('mongoose');
const StaffAudit = require('../models/StaffAudit');
const StaffUser = require('../models/StaffUser');
const { reset } = require('../services/staffMfa');
const { confirmWriteTarget } = require('./dbTarget');

const AUTHORIZED_DB = 'tamishop_dev';
const option = (args, name) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3).trim();

const run = async (args, connection = mongoose.connection) => {
  const email = option(args, 'email')?.toLowerCase();
  const reason = option(args, 'reason');
  if (!email || !reason || reason.length < 5) throw new Error('მიუთითეთ --email=<ელ. ფოსტა> და --reason="<მიზეზი>"');
  const staff = await StaffUser.findOne({ email, isActive: true }).lean();
  if (!staff) throw new Error('აქტიური თანამშრომელი ამ ელ. ფოსტით ვერ მოიძებნა');
  if (!args.includes('--apply')) return { applied: false, role: staff.role, mfaEnabled: Boolean(staff.mfaEnabled) };
  confirmWriteTarget(connection, args, { authorizedDb: AUTHORIZED_DB });
  const audit = (action) => StaffAudit.create({ staff: staff._id, staffName: 'სერვერის ბრძანება', action, target: String(staff._id), details: `${reason} (${os.userInfo().username})`.slice(0, 300) });
  await audit('admin-user-mfa-reset-requested');
  const result = await reset(staff._id);
  await audit('admin-user-mfa-reset');
  return { applied: true, ...result };
};

if (require.main === module) {
  mongoose
    .connect(process.env.MONGO_URI, { autoIndex: false, autoCreate: false })
    .then(async () => {
      const r = await run(process.argv);
      if (!r.applied) return console.log(`შემოწმება: როლი ${r.role}, ორეტაპიანი ავტორიზაცია ${r.mfaEnabled ? 'ჩართულია' : 'ჩართული არ არის'}. არაფერი შეცვლილა. შესასრულებლად: --apply --confirm-db=${mongoose.connection.db.databaseName}`);
      return console.log(`ერთჯერადი კოდი (მხოლოდ ახლა ჩანს, ვადა ${r.expiresAt.toLocaleString('ka-GE')}): ${r.enrollmentCode}`);
    })
    .catch((err) => {
      console.error(err.message);
      process.exitCode = 1;
    })
    .finally(() => mongoose.disconnect());
}

module.exports = { run };
