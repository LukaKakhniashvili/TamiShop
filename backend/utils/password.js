const PASSWORD_RE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/;
const PASSWORD_MESSAGE = 'პაროლი უნდა შეიცავდეს მინიმუმ 8 სიმბოლოს, ერთ დიდ ასოს და ერთ ციფრს';
const isStrongPassword = (v) => typeof v === 'string' && PASSWORD_RE.test(v);

module.exports = { PASSWORD_MESSAGE, isStrongPassword };
