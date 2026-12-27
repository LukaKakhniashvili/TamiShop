import { lang } from '../i18n';

// ბრაუზერების ნაწილს ქართული ლოკალი არ აქვს, ამიტომ თარიღს თავად ვაწყობთ
const MONTHS = {
  ka: ['იანვარი', 'თებერვალი', 'მარტი', 'აპრილი', 'მაისი', 'ივნისი', 'ივლისი', 'აგვისტო', 'სექტემბერი', 'ოქტომბერი', 'ნოემბერი', 'დეკემბერი'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
};
const pad = (n) => String(n).padStart(2, '0');

/** 27.12.2026 */
export const shortDate = (value) => {
  const d = new Date(value);
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
};

/** 27 დეკემბერი, 2026 */
export const longDate = (value) => {
  const d = new Date(value);
  return `${d.getDate()} ${(MONTHS[lang] || MONTHS.ka)[d.getMonth()]}, ${d.getFullYear()}`;
};

const time = (value) => {
  const d = new Date(value);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/** 27 დეკემბერი, 2026, 14:05 */
export const longDateTime = (value) => `${longDate(value)}, ${time(value)}`;
