const mongoose = require('mongoose');

const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const slugify = (str, prefix = 'item') => {
  const slug = String(str)
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return slug || `${prefix}-${Date.now().toString(36)}`;
};

/** უნიკალური slug მოდელში: name, name-2, name-3 ... */
const uniqueSlug = async (Model, text, excludeId) => {
  const base = slugify(text);
  for (let i = 1; ; i++) {
    const slug = i === 1 ? base : `${base}-${i}`;
    if (!(await Model.exists({ slug, ...(excludeId ? { _id: { $ne: excludeId } } : {}) }))) return slug;
  }
};

const isId = (v) => typeof v === 'string' && /^[0-9a-fA-F]{24}$/.test(v);
const toId = (v) => new mongoose.Types.ObjectId(String(v));

/** HTTP სტატუსიანი შეცდომა; details პასუხში ემატება (მაგ. { code: 'PRICE_CHANGED' }) */
const httpError = (statusCode, message, details) => Object.assign(new Error(message), { statusCode, details });

const text = (v, max = 500) => (typeof v === 'string' || typeof v === 'number' ? String(v).trim().slice(0, max) : '');

module.exports = { round2, escapeRegex, slugify, uniqueSlug, isId, toId, httpError, text };
