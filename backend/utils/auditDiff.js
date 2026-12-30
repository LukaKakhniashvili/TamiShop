const { stripHtml } = require('./sanitize');

const LIMIT = 160;
const short = (value) => {
  if (value === null || value === undefined) return '';
  if (typeof value === 'object') value = value._id || value.toHexString ? String(value._id || value) : JSON.stringify(value, (k, v) => (k === '_id' || v === '' ? undefined : v));
  if (typeof value !== 'string') return value;
  const plain = stripHtml(value.startsWith('data:') ? '[სურათი]' : value);
  return plain.length > LIMIT ? `${plain.slice(0, LIMIT)}…` : plain;
};
const same = (a, b) => JSON.stringify(a ?? '') === JSON.stringify(b ?? '');

/** რა შეიცვალა: { previous, next } მხოლოდ შეცვლილი ველებით და შემოკლებული ტექსტებით; ცვლილების გარეშე — null */
const auditDiff = (before, after, fields) => {
  const changed = fields.filter((f) => !same(before?.[f], after?.[f]));
  if (!changed.length) return null;
  const pick = (source) => Object.fromEntries(changed.map((f) => [f, short(source?.[f])]));
  return { previous: pick(before), next: pick(after) };
};

module.exports = { auditDiff };
