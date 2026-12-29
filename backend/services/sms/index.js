/*
 * SMS პროვაიდერები. რეალური პროვაიდერის დასამატებლად: შექმენით ფაილი ამ საქაღალდეში ფუნქციით
 * send({ to, text }) => Promise (შეცდომისას — reject), დაამატეთ PROVIDERS-ში და .env-ში მიუთითეთ SMS_PROVIDER.
 * სხვა კოდის შეცვლა საჭირო არ არის.
 */
const PROVIDERS = {};

const getSmsProvider = () => (Object.hasOwn(PROVIDERS, String(process.env.SMS_PROVIDER)) ? PROVIDERS[process.env.SMS_PROVIDER] : null);

module.exports = { PROVIDERS, getSmsProvider };
