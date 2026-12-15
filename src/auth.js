const crypto = require('crypto');

const SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const WEEK = 7 * 24 * 60 * 60 * 1000;

const sign = (text) => crypto.createHmac('sha256', SECRET).update(text).digest('hex');
const same = (a, b) => crypto.timingSafeEqual(
  crypto.createHash('sha256').update(String(a)).digest(),
  crypto.createHash('sha256').update(String(b)).digest());

function cookie(value, maxAge) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `kaya_session=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure}`;
}

function login(res, password) {
  if (!same(password, process.env.ADMIN_PASSWORD)) return false;
  const expires = String(Date.now() + WEEK);
  res.setHeader('Set-Cookie', cookie(`${expires}.${sign(expires)}`, WEEK / 1000));
  return true;
}

const logout = (res) => res.setHeader('Set-Cookie', cookie('', 0));

function requireAdmin(req, res, next) {
  const m = /(?:^|;\s*)kaya_session=(\d+)\.([a-f0-9]{64})/.exec(req.headers.cookie || '');
  if (m && Number(m[1]) > Date.now() && same(m[2], sign(m[1]))) return next();
  res.status(401).json({ error: 'Please log in' });
}

// at most `max` requests per visitor in each time window
function limit(max, minutes) {
  const hits = new Map();
  return (req, res, next) => {
    const now = Date.now();
    if (hits.size > 5000) hits.clear();
    const list = (hits.get(req.ip) || []).filter((t) => now - t < minutes * 60000);
    if (list.length >= max) return res.status(429).json({ error: 'Too many tries. Please wait a few minutes.' });
    list.push(now);
    hits.set(req.ip, list);
    next();
  };
}

module.exports = { login, logout, requireAdmin, limit };
