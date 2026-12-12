# Troubleshooting

### `npm install` fails or shows engine warnings
- Use **Node.js 20 or newer** (check with `node -v`); 22 LTS is recommended.
- Run `npm install` from the project root, not inside `frontend/` or `backend/`, because the repo uses npm workspaces.
- On a corporate network, set `npm config set proxy …` if needed.
- `npm audit` reports a few *moderate* advisories in build-time tooling (glob/minimatch inside the PWA build plugin). They don't ship to the browser or the API server.

### `ECONNREFUSED 127.0.0.1:5432`, or "Database is unavailable"
PostgreSQL isn't running, or `DATABASE_URL` is wrong.
- With Docker: `docker compose up -d`, then `docker compose ps` should show `healthy`.
- With a local install: start the PostgreSQL service (Windows: Services → postgresql; macOS: `brew services start postgresql@16`; Linux: `sudo systemctl start postgresql`).
- Check the user, password, port and database name in `.env`.

### `password authentication failed for user "postgres"`
The password in `DATABASE_URL` doesn't match your PostgreSQL user. Either update `.env`, or reset it with `ALTER USER postgres PASSWORD 'postgres';` in psql.

### `database "yatrasetu" does not exist`
Create it: `createdb -U postgres yatrasetu`, or in psql run `CREATE DATABASE yatrasetu;`. The Docker setup creates it for you.

### Migration prints "PostGIS extension not available"
This isn't an error. The app falls back to Haversine distance calculations, and every feature still works. To enable PostGIS, install it (Docker image `postgis/postgis` includes it; Windows: StackBuilder → Spatial Extensions; Ubuntu: `sudo apt install postgresql-16-postgis-3`), then run `npm run db:reset`.
If PostGIS is installed but your database user isn't a superuser, run `CREATE EXTENSION postgis;` once as a superuser.

### `relation "…" does not exist` when seeding
Run migrations first: `npm run db:migrate`, then `npm run db:seed`. Or run both with `npm run db:setup`.

### I want to start over with fresh demo data
`npm run db:reset` drops the schema, re-runs every migration and seeds again. It is disabled when `NODE_ENV=production`.

### Port 4000 or 5173 is already in use
Change `PORT` in `.env` (and `VITE_API_PROXY_TARGET` to match), or stop the other process: `npx kill-port 4000 5173`.

### Frontend shows "Cannot reach the YatraSetu server"
The backend isn't running, or it crashed at startup. Check the terminal for `YatraSetu API running on http://localhost:4000`. `npm run dev` starts both servers. If you changed `PORT`, update `VITE_API_PROXY_TARGET`.

### Login says "Your session has expired"
Tokens are invalidated after logout, a password change or a role change. Log in again. If you changed `JWT_SECRET`, every existing token becomes invalid.

### `npm test` fails to connect
The tests use a separate database: `DATABASE_URL` with `_test` appended (or `TEST_DATABASE_URL`). The test setup creates it automatically, which requires a user with `CREATEDB` permission. Otherwise create it yourself: `createdb -U postgres yatrasetu_test`.

### Maps show no tiles, or "Live lookup unavailable"
Map tiles come from OpenStreetMap and nearby services from the Overpass API, so both need internet access. Overpass is a free public service and is sometimes busy; the app then shows a "Search on Google Maps" fallback link. You can disable live lookups with `NEARBY_LIVE_LOOKUP=false`.

### Translator only translates some sentences
`TRANSLATION_PROVIDER=demo` only translates sentences in the built-in phrasebook. Set `TRANSLATION_PROVIDER=google` with `GOOGLE_TRANSLATE_API_KEY`, or point `LIBRETRANSLATE_URL` at a LibreTranslate server (self-hostable and free).

### Scan & Understand returns the same sample text every time
`OCR_PROVIDER=demo` doesn't read images. Set `OCR_PROVIDER=tesseract` (free; it downloads language data the first time it runs, which needs internet) or `OCR_PROVIDER=google` with `GOOGLE_VISION_API_KEY`.

### Audio ("Listen") plays nothing or the wrong accent
Audio uses your device's built-in voices. Many desktops don't ship voices for Tamil, Telugu, Kannada, Malayalam or Bengali. Install the language voice in your OS settings, try Chrome on Android, or set `TTS_PROVIDER=google`.

### The PWA shows an old version
The service worker caches the app. Hard-refresh (Ctrl/Cmd + Shift + R) or unregister it in DevTools → Application → Service Workers. In `npm run dev`, the service worker is disabled.

### Windows: `'cp' is not recognized`
Use `copy .env.example .env` in Command Prompt, or `Copy-Item .env.example .env` in PowerShell.
