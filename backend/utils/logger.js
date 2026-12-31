/*
 * სტრუქტურირებული ლოგი: ერთი ხაზი — ერთი JSON. ტექსტი, მისამართი, ტოკენი და მოთხოვნის შინაარსი აქ არ იწერება;
 * მსგავსი დასახელების ველი შემთხვევით რომც მოხვდეს, იშლება.
 */
const SECRET = /pass|secret|token|authorization|cookie|otp|recovery|api_?key|card(?!s)|email|phone|address/i;
const clean = (fields) => Object.fromEntries(Object.entries(fields).filter(([k, v]) => v !== undefined && v !== '' && !SECRET.test(k)).map(([k, v]) => [k, typeof v === 'string' ? v.slice(0, 200) : v]));

const enabled = () => process.env.NODE_ENV !== 'test' || process.env.TEST_LOGS === 'true';
const log = (level, event, fields = {}) => {
  if (!enabled()) return;
  const line = JSON.stringify({ level, event, ...clean(fields), at: new Date().toISOString() });
  (level === 'error' ? console.error : level === 'warn' ? console.warn : console.log)(line);
};

module.exports = { log, clean };
