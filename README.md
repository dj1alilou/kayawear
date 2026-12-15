# KAYA wear: shop and dashboard

## Run it
1. Install Node 20.12 or newer.
2. `npm install`
3. Copy `.env.example` to `.env`, then set `ADMIN_PASSWORD` (8+ characters) and `SESSION_SECRET` (long random text).
4. `npm start`
5. Shop: http://localhost:3000   Dashboard: http://localhost:3000/admin

## Files
- `server.js` starts Express, security headers and routes
- `src/store.js` JSON database (`data/db.json`) and photo uploads
- `src/auth.js` login cookie and rate limit
- `src/routes/public.js` catalog and order API
- `src/routes/admin.js` dashboard API
- `public/index.html`, `public/js/site.js` the shop
- `public/admin.html`, `public/js/admin.js` the dashboard
- `styles/input.css` Tailwind source, compiled to `public/css/app.css`

## Tailwind
`public/css/app.css` is already built. After you change classes, run `npm run build:css`.

## Backup
Copy the `data/` folder (database and uploaded photos). On a host such as Render or Railway, mount a persistent disk on it, and set `TRUST_PROXY=1` and `NODE_ENV=production`.
