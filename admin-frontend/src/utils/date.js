// ბრაუზერების ნაწილს ქართული ლოკალი არ აქვს, ამიტომ თარიღს თავად ვაწყობთ
const MONTHS = ['იანვარი', 'თებერვალი', 'მარტი', 'აპრილი', 'მაისი', 'ივნისი', 'ივლისი', 'აგვისტო', 'სექტემბერი', 'ოქტომბერი', 'ნოემბერი', 'დეკემბერი'];
const pad = (n) => String(n).padStart(2, '0');

/** 27.12.2026 */
export const shortDate = (value) => {
  const d = new Date(value);
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
};

/** 27 დეკემბერი, 2026 */
export const longDate = (value) => {
  const d = new Date(value);
  return `${d.getDate()} ${MONTHS[d.getMonth()]}, ${d.getFullYear()}`;
};

const time = (value) => {
  const d = new Date(value);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/** 27 დეკემბერი, 2026, 14:05 */
export const longDateTime = (value) => `${longDate(value)}, ${time(value)}`;
