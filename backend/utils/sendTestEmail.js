// ელ. ფოსტის საცდელი გაგზავნა. ბაზას არ უკავშირდება; წერილში კოდი ან პერსონალური მონაცემი არ არის.
//
//   npm run email:test -- --to=<მისამართი>          — მხოლოდ კონფიგურაციის შემოწმება, არაფერი იგზავნება
//   npm run email:test -- --to=<მისამართი> --send   — ერთი რეალური წერილი
const { providerName, getProvider, isConsoleOnly, configErrors } = require('../services/email/config');
const { sendTestEmail } = require('../services/email/emailService');

const run = async (args) => {
  const to = args.find((a) => a.startsWith('--to='))?.slice(5).trim();
  if (!to) throw new Error('მიუთითეთ --to=<მისამართი>');
  const errors = configErrors();
  if (errors.length) throw new Error(`კონფიგურაცია არასრულია: ${errors.join(', ')}`);
  if (isConsoleOnly()) throw new Error('წერილები კონსოლში იბეჭდება და არ იგზავნება. მიუთითეთ EMAIL_PROVIDER და წაშალეთ EMAIL_DELIVERY=log');
  const { name, address } = getProvider().sender();
  const info = { provider: providerName(), from: `${name} <${address}>` };
  if (!args.includes('--send')) return { ...info, applied: false };
  const result = await sendTestEmail({ to });
  if (!result.sent) throw new Error(`წერილი ვერ გაიგზავნა: ${result.error}`);
  return { ...info, applied: true, messageId: result.messageId };
};

if (require.main === module) {
  require('dotenv').config();
  run(process.argv)
    .then((r) => {
      console.log(`პროვაიდერი: ${r.provider}; გამგზავნი: ${r.from}`);
      console.log(r.applied ? `პროვაიდერმა წერილი მიიღო (${r.messageId}). შეამოწმეთ შემოსულები და სპამი.` : 'კონფიგურაცია სწორია. არაფერი გაგზავნილა. გასაგზავნად დაამატეთ --send');
    })
    .catch((err) => {
      console.error(err.message);
      process.exitCode = 1;
    });
}

module.exports = { run };
