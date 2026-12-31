/*
 * TRUST_PROXY: რომელ პროქსის ვენდობით X-Forwarded-For-ის წაკითხვისას. მისგან გამოითვლება req.ip, რომელსაც ლიმიტები და აუდიტი იყენებს.
 *   ცარიელი          არცერთს; IP — პირდაპირი კავშირის მისამართი
 *   1-10             მარჯვნიდან რამდენი პროქსი ამატებს მისამართს ჩვენს წინ. კლიენტის მიწერილი მნიშვნელობა უფრო მარცხნივ რჩება და არ გამოიყენება
 *   მისამართები      მძიმით: IP, CIDR ან loopback, linklocal, uniquelocal
 * true დაუშვებელია: მაშინ ნებისმიერი კლიენტი თავის IP-ს თვითონ მიუთითებდა.
 */
const net = require('net');

const NAMES = ['loopback', 'linklocal', 'uniquelocal'];
const isAddress = (v) => {
  const [ip, bits, ...rest] = v.split('/');
  const version = net.isIP(ip);
  return Boolean(version) && !rest.length && (bits === undefined || (/^\d{1,3}$/.test(bits) && Number(bits) >= 1 && Number(bits) <= (version === 4 ? 32 : 128)));
};
/** @returns {{ value: false | number | string[], error?: string }} */
const parseTrustProxy = (raw) => {
  const text = String(raw ?? '').trim();
  if (!text || text === '0' || text.toLowerCase() === 'false') return { value: false };
  if (/^\d+$/.test(text)) return Number(text) <= 10 ? { value: Number(text) } : { value: false, error: 'TOO_MANY_HOPS' };
  const list = text.split(',').map((v) => v.trim()).filter(Boolean);
  return list.every((v) => NAMES.includes(v) || isAddress(v)) ? { value: list } : { value: false, error: 'INVALID' };
};

const PRIVATE = /^(?:::ffff:)?(?:10\.|127\.|169\.254\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)|^::1$|^f[cde]/i;
const isPrivateAddress = (ip) => PRIVATE.test(String(ip || ''));

/** ადმინისტრატორისთვის: როგორ ხედავს სერვერი მის საკუთარ მოთხოვნას. სხვისი მისამართი აქ არ ჩანს */
const describeProxy = (req) => {
  const parsed = parseTrustProxy(process.env.TRUST_PROXY);
  const forwarded = String(req.get('X-Forwarded-For') || '').split(',').map((v) => v.trim()).filter(Boolean);
  const detected = req.ip;
  return {
    configured: parsed.value === false ? 'off' : typeof parsed.value === 'number' ? 'hops' : 'addresses',
    hops: typeof parsed.value === 'number' ? parsed.value : null,
    error: parsed.error || null,
    forwardedCount: forwarded.length,
    detectedIp: detected,
    detectedIsPrivate: isPrivateAddress(detected),
    // პროქსი არსებობს, მაგრამ მისამართი შიდაა: მითითებული რაოდენობა რეალურზე ნაკლებია
    needsReview: Boolean(parsed.error) || (forwarded.length > 0 && isPrivateAddress(detected)),
    // თუ რიცხვი სწორია, detectedIp თანამშრომლის საჯარო მისამართს ემთხვევა
    candidates: forwarded.map((ip, i) => ({ hops: forwarded.length - i, ip })),
  };
};

module.exports = { parseTrustProxy, describeProxy, isPrivateAddress };
