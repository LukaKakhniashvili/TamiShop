// localStorage შეიძლება მიუწვდომელი იყოს (private რეჟიმი) ან დაზიანებულ JSON-ს შეიცავდეს
export const readStore = (key, fallback) => {
  try {
    const value = JSON.parse(localStorage.getItem(key));
    return value === null || typeof value !== typeof fallback || Array.isArray(value) !== Array.isArray(fallback) ? fallback : value;
  } catch {
    return fallback;
  }
};
export const writeStore = (key, value) => {
  try {
    if (value === null || value === undefined) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* მონაცემი უბრალოდ არ შეინახება */
  }
};
