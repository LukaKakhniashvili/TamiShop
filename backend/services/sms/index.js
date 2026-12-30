/*
 * SMS პროვაიდერები. რეალური პროვაიდერის დასამატებლად: შექმენით ფაილი ამ საქაღალდეში ფუნქციით
 * send({ to, text }) => Promise (შეცდომისას — reject), დაამატეთ PROVIDERS-ში და .env-ში მიუთითეთ SMS_PROVIDER.
 * სხვა კოდის შეცვლა საჭირო არ არის.
 */
const PROVIDERS = {};

/** SMS_PROVIDER=test: შეტყობინება არსად იგზავნება, მხოლოდ მეხსიერებაში რჩება. production-ში მიუწვდომელია */
const captured = [];
const testProvider = {
  isTest: true,
  send: async ({ to, text }) => {
    captured.push({ to, text, at: new Date() });
    if (captured.length > 200) captured.shift();
    if (process.env.SMS_TEST_LOG === 'true') console.log(`[MOCK SMS] ${text}`);
  },
};

const getSmsProvider = () => {
  const name = String(process.env.SMS_PROVIDER);
  if (name === 'test') return process.env.NODE_ENV === 'production' ? null : testProvider;
  return Object.hasOwn(PROVIDERS, name) ? PROVIDERS[name] : null;
};

module.exports = { PROVIDERS, getSmsProvider, captured };
