// იგივე წესი, რასაც სერვერი ამოწმებს (backend/utils/password.js)
export const PASSWORD_HINT = 'მინიმუმ 8 სიმბოლო, დიდი და პატარა ლათინური ასო და ციფრი';
export const isStrongPassword = (v) => /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/.test(v);

export const generatePassword = () => {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  // 224 = 56 × 4 — უფრო დიდი ბაიტები გამოტოვებულია, რომ ყველა სიმბოლო თანაბარი ალბათობით შეირჩეს
  let password = '';
  while (password.length < 14 || !isStrongPassword(password)) {
    if (password.length >= 14) password = '';
    password += [...crypto.getRandomValues(new Uint8Array(14))].filter((b) => b < 224).map((b) => alphabet[b % alphabet.length]).join('');
    password = password.slice(0, 14);
  }
  return password;
};
