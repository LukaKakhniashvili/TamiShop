import { tr } from './i18n';

// ბრაუზერების ნაწილს ქართული ლოკალი არ აქვს, ამიტომ თარიღს თავად ვაწყობთ
const MONTHS = ['იანვარი', 'თებერვალი', 'მარტი', 'აპრილი', 'მაისი', 'ივნისი', 'ივლისი', 'აგვისტო', 'სექტემბერი', 'ოქტომბერი', 'ნოემბერი', 'დეკემბერი'];
const MONTHS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const pad = (n) => String(n).padStart(2, '0');

/* მაღაზია თბილისის დროით მუშაობს (Asia/Tbilisi, UTC+4, ზაფხულის დროის გარეშე) - თანამშრომლის კომპიუტერის სარტყელზე დამოუკიდებლად */
const OFFSET = 4 * 60 * 60 * 1000;
const tbilisi = (value) => new Date(new Date(value).getTime() + OFFSET);

/** 27.12.2026 */
export const shortDate = (value) => {
  const d = tbilisi(value);
  return `${pad(d.getUTCDate())}.${pad(d.getUTCMonth() + 1)}.${d.getUTCFullYear()}`;
};

/** 27 დეკემბერი, 2026 */
export const longDate = (value) => {
  const d = tbilisi(value);
  return `${d.getUTCDate()} ${tr(MONTHS, MONTHS_EN)[d.getUTCMonth()]}, ${d.getUTCFullYear()}`;
};

const time = (value) => {
  const d = tbilisi(value);
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
};

/** 27 დეკემბერი, 2026, 14:05 */
export const longDateTime = (value) => `${longDate(value)}, ${time(value)}`;
/** 27.12.2026, 14:05 */
export const shortDateTime = (value) => `${shortDate(value)}, ${time(value)}`;

/** <input type="datetime-local"> ↔ ISO (UTC) */
export const toDateTimeInput = (iso) => (iso ? tbilisi(iso).toISOString().slice(0, 16) : '');
export const fromDateTimeInput = (value) => (value ? new Date(`${value}:00+04:00`).toISOString() : '');
