const path = require('path');
try { process.loadEnvFile(path.join(__dirname, '.env')); } catch { /* no .env file */ }

const express = require('express');

const password = process.env.ADMIN_PASSWORD || '';
if (password.length < 8) {
  console.error('Set ADMIN_PASSWORD (8 characters or more) in the .env file. See .env.example.');
  process.exit(1);
}

const store = require('./src/store');
const app = express();
// Single-flight DB connection that retries after a failure: one transient
// MongoDB blip at cold start must not wedge this instance returning 503 for
// every request until it is recycled.
let dbReady = null;
function ensureDb() {
  if (!dbReady) {
    dbReady = store.connect()
      .then(() => console.log('MongoDB connected'))
      .catch((e) => { console.error('MongoDB connection failed:', e.message); dbReady = null; throw e; });
  }
  return dbReady;
}
ensureDb().catch(() => { /* next DB-backed request retries */ });
app.use(async (req, res, next) => {
  // login/logout only check the env password, and the static page shell
  // needs no database either -- neither should 503 while MongoDB is down.
  // Read-only catalog/wilayas also skip the DB check; their route handlers
  // serve static fallback data when MongoDB is unavailable.
  const readOnlyCatalog = req.method === 'GET' && (req.path === '/api/catalog' || req.path === '/api/wilayas');
  const needsDb = req.path.startsWith('/api/') && !readOnlyCatalog && req.path !== '/api/admin/login' && req.path !== '/api/admin/logout' && req.path !== '/api/admin/data';
  if (!needsDb) return next();
  try { await ensureDb(); next(); } catch (e) { res.status(503).json({ error: 'Database unavailable' }); }
});
app.disable('x-powered-by');
if (process.env.TRUST_PROXY === '1') app.set('trust proxy', 1);

app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin) { res.setHeader('Access-Control-Allow-Origin', origin); res.setHeader('Access-Control-Allow-Credentials', 'true'); }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Content-Security-Policy',
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; " +
    "font-src https://fonts.gstatic.com; img-src 'self' data: blob: https:; frame-ancestors 'none'");
  next();
});

app.use('/api/admin', require('./src/routes/admin'));
app.use('/api', require('./src/routes/public'));
// uploads served via Cloudinary; legacy /uploads route removed
app.use(express.static(path.join(__dirname, 'public')));
app.get('/admin', (req, res) => res.sendFile(path.join(__dirname, 'public', 'admin.html')));

app.use((req, res) => res.status(404).json({ error: 'Not found' }));
app.use((err, req, res, next) => {
  const status = err.status || 500;
  if (status === 500) console.error(err);
  res.status(status).json({ error: status === 500 ? 'Something went wrong on the server' : err.message });
});

const port = Number(process.env.PORT) || 3000;
if (require.main === module) { app.listen(port, () => console.log(`Shop:      http://localhost:${port}\nDashboard: http://localhost:${port}/admin`)); }
module.exports = app;
