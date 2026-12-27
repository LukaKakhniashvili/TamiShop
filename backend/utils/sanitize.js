const sanitizeHtml = require('sanitize-html');

// ადმინის რედაქტორი (RichTextEditor) იყენებს მხოლოდ ამ ტეგებს; დანარჩენი (script, iframe, on* ...) იშლება
const OPTIONS = {
  allowedTags: ['p', 'br', 'div', 'span', 'b', 'strong', 'i', 'em', 'u', 's', 'small', 'ul', 'ol', 'li', 'h2', 'h3', 'h4', 'a', 'img', 'font', 'blockquote', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'hr'],
  allowedAttributes: { a: ['href', 'target', 'rel'], img: ['src', 'alt'], font: ['size', 'color'], span: ['style'], p: ['style'], div: ['style'] },
  allowedStyles: { '*': { color: [/^#[0-9a-f]{3,8}$/i, /^rgb\([\d\s,]+\)$/], 'text-align': [/^(left|right|center|justify)$/], 'font-weight': [/^\w+$/] } },
  allowedSchemes: ['http', 'https', 'mailto', 'tel'],
  transformTags: { a: sanitizeHtml.simpleTransform('a', { rel: 'noopener noreferrer' }) },
};

const cleanHtml = (html) => sanitizeHtml(String(html ?? ''), OPTIONS);
const stripHtml = (html) =>
  sanitizeHtml(String(html ?? '').replace(/<\/(p|li|div|h\d)>|<br\s*\/?>/gi, ' '), { allowedTags: [], allowedAttributes: {} })
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();

/** ბმული: შიდა ბილიკი ან http(s). javascript:, data: და //evil.com უარყოფილია */
const safeUrl = (v) => {
  const url = String(v ?? '').trim();
  return /^\/(?!\/)/.test(url) || /^https?:\/\//i.test(url) ? url : '';
};
/** სურათი: ატვირთული (/api/image/...), http(s) ან ძველი base64 */
const safeImage = (v) => {
  const src = String(v ?? '').trim();
  return safeUrl(src) || (/^data:image\/(png|jpe?g|webp|gif|avif);base64,/i.test(src) ? src : '');
};

module.exports = { cleanHtml, stripHtml, safeUrl, safeImage };
