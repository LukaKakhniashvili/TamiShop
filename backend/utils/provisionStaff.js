// პირველი ადმინისტრატორის შექმნა ცარიელ გარემოში. მონაცემები მხოლოდ გარემოს ცვლადებიდან; საჯარო endpoint არ არსებობს.
//
//   STAFF_ADMIN_EMAIL=... STAFF_ADMIN_PASSWORD=... npm run staff:provision -- --confirm-db=<ბაზა>
//
// პაროლის მინიჭება არსებული თანამშრომლისთვის, რომელსაც ის არასდროს ჰქონია (Google-ით შედიოდა):
//
//   npm run staff:provision -- --set-password --email=<ელ. ფოსტა> --confirm-db=<ბაზა>
//
// პაროლი იკითხება დამალული შეყვანით (ან STAFF_ADMIN_PASSWORD-დან) და დროებითია. არსებულ პაროლს ეს რეჟიმი არ ცვლის.
//
// თუ აქტიური ადმინისტრატორი პაროლით უკვე არსებობს, სკრიპტი არაფერს აკეთებს. თუ მითითებული ელ. ფოსტით არსებობს
// ადმინისტრატორი პაროლის გარეშე (Google-ით შედიოდა), მას დროებითი პაროლი ენიჭება.
require('dotenv').config();
const readline = require('readline');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const StaffUser = require('../models/StaffUser');
const { confirmWriteTarget } = require('./dbTarget');
const { PASSWORD_MESSAGE, isStrongPassword } = require('./password');

const provision = async (env = process.env) => {
  const email = String(env.STAFF_ADMIN_EMAIL || '').trim().toLowerCase();
  const password = env.STAFF_ADMIN_PASSWORD;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('მიუთითეთ STAFF_ADMIN_EMAIL');
  if (!isStrongPassword(password)) throw new Error(`STAFF_ADMIN_PASSWORD: ${PASSWORD_MESSAGE}`);
  if (await StaffUser.exists({ role: 'admin', isActive: true, password: { $exists: true } })) throw new Error('აქტიური ადმინისტრატორი უკვე არსებობს — ახალი თანამშრომელი დაამატეთ პანელიდან');

  const existing = await StaffUser.findOne({ email });
  if (existing && (existing.role !== 'admin' || !existing.isActive)) throw new Error('ამ ელ. ფოსტით არსებობს სხვა თანამშრომელი');
  const staff = existing || new StaffUser({ email, role: 'admin', firstName: env.STAFF_ADMIN_FIRST_NAME || 'ადმინისტრატორი', lastName: env.STAFF_ADMIN_LAST_NAME || '' });
  staff.password = password;
  staff.mustChangePassword = true;
  await staff.save();
  return { email, created: !existing };
};

const setPassword = async (rawEmail, password) => {
  const email = String(rawEmail || '').trim().toLowerCase();
  if (!isStrongPassword(password)) throw new Error(PASSWORD_MESSAGE);
  // პირობა ბაზაშივე მოწმდება — არსებული პაროლი ვერ გადაიწერება
  const staff = await StaffUser.findOneAndUpdate(
    { email, isActive: true, password: { $in: [null, ''] } },
    { $set: { password: await bcrypt.hash(password, 10), mustChangePassword: true } }
  );
  if (!staff) throw new Error('აქტიური თანამშრომელი პაროლის გარეშე ამ ელ. ფოსტით ვერ მოიძებნა');
  return { email };
};

/** შეყვანილი სიმბოლოები ეკრანზე და ბრძანებების ისტორიაში არ რჩება */
const askHidden = (question) =>
  new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write('\n');
      resolve(answer);
    });
    rl._writeToOutput = () => {};
  });
const readPassword = async () => {
  if (process.env.STAFF_ADMIN_PASSWORD) return process.env.STAFF_ADMIN_PASSWORD;
  if (!process.stdin.isTTY) throw new Error('გაუშვით ტერმინალში ან მიუთითეთ STAFF_ADMIN_PASSWORD');
  const password = await askHidden('დროებითი პაროლი: ');
  if (password !== (await askHidden('გაიმეორეთ პაროლი: '))) throw new Error('პაროლები არ ემთხვევა');
  return password;
};

if (require.main === module) {
  mongoose
    .connect(process.env.MONGO_URI, { autoIndex: false, autoCreate: false })
    .then(async () => {
      confirmWriteTarget(mongoose.connection);
      if (process.argv.includes('--set-password')) {
        const email = process.argv.find((a) => a.startsWith('--email='))?.slice('--email='.length);
        if (!email) throw new Error('მიუთითეთ --email=<ელ. ფოსტა>');
        await setPassword(email, await readPassword());
        console.log(`პაროლი მიენიჭა: ${email}. პირველი შესვლისას შეიცვლება.`);
        return;
      }
      await StaffUser.createIndexes();
      const { email, created } = await provision();
      console.log(`${created ? 'შეიქმნა ადმინისტრატორი' : 'პაროლი მიენიჭა ადმინისტრატორს'}: ${email}. პირველი შესვლისას პაროლი შეიცვლება. წაშალეთ STAFF_ADMIN_PASSWORD გარემოდან.`);
    })
    .catch((err) => {
      console.error(err.message);
      process.exitCode = 1;
    })
    .finally(() => mongoose.disconnect());
}

module.exports = { provision, setPassword };
