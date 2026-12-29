/*
 * HttpOnly cookie-ს პარამეტრები. onrender.com-ის ქვედომენები ბრაუზერისთვის სხვადასხვა საიტია, ამიტომ მათ შორის cookie
 * მხოლოდ SameSite=None + Partitioned-ით მუშაობს. ერთ დომენზე (ან proxy-ით) — SameSite=Strict.
 */
const cookieOptions = (req) => {
  const secure = req.secure || process.env.NODE_ENV === 'production';
  const sameSite = ['same-origin', 'same-site'].includes(req.get('Sec-Fetch-Site'));
  return { httpOnly: true, path: '/api', secure, ...(sameSite || !secure ? { sameSite: 'strict' } : { sameSite: 'none', partitioned: true }) };
};
const setCookie = (req, res, name, value, expires) => res.cookie(name, value, { ...cookieOptions(req), expires });
const dropCookie = (req, res, name) => res.clearCookie(name, cookieOptions(req));

module.exports = { setCookie, dropCookie };
