/*
 * ელ. ფოსტის პროვაიდერის არჩევა და კონფიგურაციის შემოწმება. პროვაიდერს მხოლოდ EMAIL_PROVIDER ირჩევს —
 * შეცდომისას სხვა პროვაიდერზე ან კონსოლზე ავტომატური გადართვა არ ხდება.
 */
const PROVIDERS = {
  smtp: require('./providers/smtp'),
  resend: require('./providers/resend'),
};

const providerName = () => (process.env.EMAIL_PROVIDER || '').trim().toLowerCase() || 'smtp';
const getProvider = () => (Object.hasOwn(PROVIDERS, providerName()) ? PROVIDERS[providerName()] : null);

/**
 * წერილის კონსოლში ბეჭდვა (კოდებით და ბმულებით) — მხოლოდ development/test გარემოში: როცა EMAIL_DELIVERY=log,
 * ან როცა პროვაიდერი საერთოდ არ არის არჩეული და SMTP ცარიელია.
 */
const isConsoleOnly = () =>
  ['development', 'test'].includes(process.env.NODE_ENV) &&
  (process.env.EMAIL_DELIVERY === 'log' || (!process.env.EMAIL_PROVIDER?.trim() && PROVIDERS.smtp.configErrors().length > 0));

/** რა აკლია არჩეულ პროვაიდერს. მხოლოდ ცვლადების სახელები — მნიშვნელობები არასდროს */
const configErrors = () => {
  if (isConsoleOnly()) return [];
  const provider = getProvider();
  if (!provider) return ['EMAIL_PROVIDER (smtp ან resend)'];
  return [...(process.env.EMAIL_DELIVERY === 'log' ? ['EMAIL_DELIVERY=log მოქმედებს მხოლოდ NODE_ENV=development-ზე'] : []), ...provider.configErrors()];
};

/** შეიძლება თუ არა წერილის გაგზავნა ამ კონფიგურაციით (მიმღებამდე მისვლას არ ნიშნავს) */
const canDeliver = () => configErrors().length === 0;

const warnEmailConfig = () => {
  const errors = configErrors();
  if (errors.length) console.error(`[email] კონფიგურაცია არასრულია — წერილები არ იგზავნება: ${errors.join(', ')}`);
};

module.exports = { providerName, getProvider, isConsoleOnly, configErrors, canDeliver, warnEmailConfig };
