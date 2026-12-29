// იგივე წესები, რასაც სერვერი ამოწმებს (backend/utils/phone.js)
export const PHONE_RE = /^[+\d][\d\s-]{7,}$/;

/** ანგარიშზე ნომერი რეგისტრირებულია — შეკვეთისას დადასტურება აღარ არის საჭირო */
export const hasPhone = (user) => PHONE_RE.test((user?.phone || '').trim());

/** ახალი ნომერი: ქართული მობილური (კოდით ან მის გარეშე) ან უცხოური + კოდით */
export const isNewPhoneValid = (value) => {
  const raw = value.replace(/[\s()-]/g, '');
  return /^(?:\+?995|0)?5\d{8}$/.test(raw) || /^\+(?!995)[1-9]\d{7,14}$/.test(raw);
};
