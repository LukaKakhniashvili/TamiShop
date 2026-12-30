const NotificationTemplate = require('../../models/NotificationTemplate');
const { CUSTOMER_EVENTS, PLACEHOLDERS } = require('../../constants/notifications');
const { httpError, text } = require('../../utils/helpers');
const { cleanHtml } = require('../../utils/sanitize');

/*
 * შაბლონი უბრალო ტექსტია ცვლადებით {{სახელი}}. გამოსახულება, პირობა ან კოდი არ სრულდება: ცვლადი ზუსტი დამთხვევით იცვლება,
 * HTML-ში მნიშვნელობა ყოველთვის ეკრანირდება. ადმინის HTML შენახვისას სუფთავდება (utils/sanitize.js).
 */
const FIELDS = ['subject', 'subjectEn', 'body', 'bodyEn'];
const TOKEN = /\{\{\s*([\w.]*)\s*\}\}/g;
const escapeHtml = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const plainLine = (v) => String(v ?? '').replace(/[\r\n]+/g, ' ').trim();

const render = (template, values, { html = false } = {}) => String(template || '').replace(TOKEN, (_, name) => (html ? escapeHtml(values[name]) : plainLine(values[name]))).replace(/[ \t]{2,}/g, ' ').trim();

const definition = (event, channel) => {
  const found = CUSTOMER_EVENTS[event]?.channels[channel];
  if (!found) throw httpError(404, 'შაბლონი ვერ მოიძებნა');
  return found;
};

/** მოქმედი ტექსტი: შენახული ცვლილება ან ნაგულისხმევი (version: 0) */
const effectiveTemplate = async (event, channel) => {
  const base = definition(event, channel);
  const stored = await NotificationTemplate.findOne({ event, channel }).lean();
  return stored ? { ...stored, isDefault: false } : { event, channel, ...base, isActive: true, version: 0, isDefault: true, history: [] };
};

/** რედაქტირების შემოწმება: უცნობი ცვლადი, ცარიელი ქართული ტექსტი, HTML მხოლოდ წერილში */
const cleanTemplate = (event, channel, body) => {
  definition(event, channel);
  const allowed = CUSTOMER_EVENTS[event].placeholders;
  const value = Object.fromEntries(FIELDS.map((f) => [f, channel === 'email' && f.startsWith('body') ? cleanHtml(String(body[f] ?? '').slice(0, 10000)) : text(body[f], f.startsWith('subject') ? 200 : 1000)]));
  for (const f of FIELDS) {
    const unknown = [...value[f].matchAll(TOKEN)].map((m) => m[1]).filter((name) => !allowed.includes(name));
    if (unknown.length) throw httpError(400, `უცნობი ცვლადი: ${unknown.map((n) => `{{${n}}}`).join(', ')}`, { code: 'PLACEHOLDER_UNKNOWN', field: f, unknown });
    if (/\{\{|\}\}/.test(value[f].replace(TOKEN, ''))) throw httpError(400, 'ცვლადი არასწორად არის ჩაწერილი', { code: 'PLACEHOLDER_INVALID', field: f });
  }
  if (!value.body.replace(/<[^>]*>|&nbsp;/g, '').trim() || (channel !== 'sms' && !value.subject)) throw httpError(400, 'ქართული სათაური და ტექსტი სავალდებულოა', { code: 'TEMPLATE_EMPTY' });
  return value;
};

/** ერთი ენის ტექსტი; ცარიელი ინგლისური — ქართული */
const localized = (template, language, field) => (language === 'en' && template[`${field}En`]) || template[field];

const sampleValues = (language) => Object.fromEntries(Object.entries(PLACEHOLDERS).map(([k, p]) => [k, language === 'en' && k === 'customerName' ? 'Nino' : language === 'en' && k === 'deliveryStatus' ? 'Handed to courier' : language === 'en' && k === 'pickupLocation' ? 'Test branch' : p.sample]));

module.exports = { FIELDS, render, effectiveTemplate, cleanTemplate, localized, sampleValues, escapeHtml };
