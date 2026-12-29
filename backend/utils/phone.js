// იგივე წესი, რაც შეკვეთის მიმღების ნომერზე მოქმედებს — მოძველებული ფორმატის ნომრებიც გადის
const PHONE_RE = /^[+\d][\d\s-]{7,}$/;

/**
 * ნომრის ერთიანი ფორმატი: +995599123456. ქართული მობილური კოდის გარეშეც მიიღება (599 12 34 56),
 * უცხოური — მხოლოდ + კოდით. არასწორი ნომერი → null
 */
const normalizePhone = (value) => {
  if (typeof value !== 'string') return null;
  const raw = value.trim().replace(/[\s()-]/g, '');
  const georgian = /^(?:\+?995|0)?(5\d{8})$/.exec(raw);
  if (georgian) return `+995${georgian[1]}`;
  return /^\+(?!995)[1-9]\d{7,14}$/.test(raw) ? raw : null;
};

/** ანგარიშზე ნომერი უკვე რეგისტრირებულია (ამ ფუნქციის დამატებამდე შენახულიც — ხელახლა დადასტურება არ სჭირდება) */
const hasRegisteredPhone = (user) => PHONE_RE.test(String(user?.phone || '').trim());

module.exports = { PHONE_RE, normalizePhone, hasRegisteredPhone };
