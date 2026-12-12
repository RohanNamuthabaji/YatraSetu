# YatraSetu: your AI-powered companion throughout your pilgrimage

YatraSetu is a full-stack pilgrimage and temple-travel platform for Indian and international visitors. It helps people discover temples across India, plan multi-day yatras, talk to drivers and staff in local languages, read signboards, find help in an emergency, track lost belongings and save everything to a personal dashboard. Temple administrators and super administrators manage and verify the information.

> **Trust first.** Every piece of temple information carries a verification status (*Verified*, *Recently updated*, *Not yet verified* or *Reported outdated*) along with its source. The demo data is seeded as **not yet verified**: descriptions are general public knowledge, **timings are illustrative**, and coordinates are approximate. Emergency numbers marked *verified* were checked against Government of India pages on 7 December 2026.

---

## Features

| Module | What's implemented |
|---|---|
| **Home** | Hero search, travel tools, popular temples, browse by state, upcoming festivals, suggested pilgrimage routes, Yatra AI entry point, safety section, announcements |
| **Temple Explorer** | India → State/UT → City → Temple browsing. Text search; deity, family, elderly, wheelchair, facility and verification filters; "near me" distance filter (PostGIS or Haversine); sorting; pagination |
| **Temple profiles** | History, significance, architecture and traditions; timings (darshan, pooja, seva); rules (dress, photography, mobile, footwear, entry); facilities; directions and ride links; live nearby hospitals, police, hotels and ATMs; attractions; nearby temples; festivals; reviews; sources and verification; report outdated information; save, visited and offline download |
| **Yatra AI** | Assistant grounded in the database (temple, intent and place detection), with an Anthropic or OpenAI provider, or a clearly labelled demo engine. Plans trips from chat. History is saved per user |
| **Talk to Driver** | 8 audiences × 6 languages × 30 phrases. Each phrase shows the English, the translation and the pronunciation, with audio, copy, full-screen display and save. Custom sentences use the translation provider |
| **Smart Translator** | Text mode (language detection, pronunciation, TTS, voice input, copy and share), two-way conversation mode, travel phrase list |
| **Scan & Understand** | Camera or upload → OCR (Tesseract or Google Vision) → language detection → translation → plain-English explanation. Demo mode returns labelled sample output |
| **AI Yatra Planner** | Inputs: start, destination, date, days, travellers, budget, group, children, elderly, wheelchair, pace and preferred temples. Produces day-by-day stops with order, durations, estimated distances, transport, rest and meals, attractions and visitor notes. Plans can be edited, reordered, have stops added or removed, and be saved, deleted, reopened or shared by link |
| **Maps & transport** | Leaflet map of every temple; nearby services; route lines from OSRM (estimates); deep links to Google Maps, OSM, Uber, Ola and Rapido. Nothing is booked |
| **Lost & Found** | "I lost" and "I found" workflows, auto-generated case IDs, photo upload, automatic matching, status flow (Open → Under investigation → Possible match → Returned/Closed), messages, internal admin notes, return confirmation. Contact details stay private |
| **Emergency & safety** | Call 112 and 1363; an "I am lost" flow (share location, local-language help card, nearest police and hospitals); sourced emergency contacts; scam, fake-guide, booking-agent and donation guides; **Is This Official?** checker that catches look-alike domains |
| **Payment help** | UPI, cash and card guidance, ATM finder, payment phrases. No transactions |
| **Food helper** | Dish glossary with diet labels, menu scanning, vegetarian, vegan, no onion/garlic, less-spicy and allergy phrases, allergen disclaimer |
| **Family & accessibility** | Travel types in the profile drive planner defaults (pace, rest, wheelchair filtering) and explore filters. Only verified accessibility data is presented as confirmed |
| **Offline mode** | Installable PWA; service-worker caching; download temples, itineraries and an essentials pack (phrases, emergency numbers, guides) to IndexedDB; offline banner; list of features that need internet |
| **Festival calendar** | Filter by state, month and search; confirmed, approximate or awaiting-official date labels; save; reminders (in-app and optional email); .ics and Google Calendar links |
| **My Yatra dashboard** | Saved and visited temples, itineraries, upcoming trips, festival reminders, cases, saved phrases, AI history, recent activity, stats |
| **Temple admin portal** | Assigned temples only. Submit changes to details, timings, rules and facilities for verification; photos; announcements; festivals; reports; lost & found queue; submission history |
| **Super admin portal** | Analytics; verification queue (approve or reject with audit log); temple CRUD and verification status; states and cities; users, roles and temple assignments; reports; review moderation; lost & found; festivals; announcements; activity log |
| **Verification system** | Source, URL, verified by, verified date, last updated and status on every record. Users report, temple admins submit corrections, super admins approve |

## Technology stack
- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS 4, React Router 7, Lucide icons, Leaflet / react-leaflet, idb-keyval, vite-plugin-pwa
- **Backend:** Node.js (20+), Express 5, TypeScript, Zod validation, JWT (jsonwebtoken), bcryptjs, helmet, express-rate-limit, multer, nodemailer, tesseract.js (optional OCR)
- **Database:** PostgreSQL 16 with optional PostGIS 3 (Haversine fallback); SQL migrations and a JSON-driven seed
- **Tests:** Vitest and Supertest integration tests against a real PostgreSQL database

## Project structure
```
YatraSetu/
├── backend/
│   ├── src/
│   │   ├── app.ts, server.ts, config.ts
│   │   ├── db/            pool, migrate, seed, reset
│   │   ├── middleware/    auth (JWT + RBAC), validation, errors, uploads
│   │   ├── routes/        auth, temples, festivals, itineraries, lostFound, assistant, language, info (maps/safety/guides), me, admin, superAdmin
│   │   ├── services/      planner, assistant, temples, lostFound, core (activity, notifications, verification)
│   │   ├── providers/     ai, maps, integrations (translation, OCR, TTS, storage, email)
│   │   └── utils/         geo, transliterate, errors
│   ├── tests/             integration tests (35)
│   └── uploads/           local image storage
├── frontend/
│   ├── public/            favicon, PWA icons
│   └── src/
│       ├── components/    Layout, TempleArt, TempleCard, MapView, Phrase, ItineraryEditor, ui
│       ├── lib/           api client, auth context, hooks, utils (offline store, speech)
│       └── pages/         one page per module, plus admin/
├── database/
│   ├── migrations/        001_init.sql, 002_postgis.sql
│   └── seeds/             geography, temples, festivals, phrases, guides (JSON)
├── docs/                  API.md, ARCHITECTURE.md, TROUBLESHOOTING.md
├── .env.example
├── docker-compose.yml     PostgreSQL 16 + PostGIS
└── package.json           npm workspaces + root scripts
```

---

## Running it locally (VS Code)

### 1. Prerequisites
- **Node.js 20 or newer** (22 LTS recommended), from https://nodejs.org. Check with `node -v` and `npm -v`.
- **PostgreSQL 16.** Choose one:
  - **Docker (easiest, includes PostGIS):** install Docker Desktop, then run `docker compose up -d` in the project folder.
  - **Local install:** https://www.postgresql.org/download/. On Windows, the installer's StackBuilder can add *PostGIS* under Spatial Extensions. On macOS: `brew install postgresql@16 postgis`. On Ubuntu: `sudo apt install postgresql postgresql-16-postgis-3`. PostGIS is optional.

### 2. Open the project
Extract the ZIP, then in VS Code choose **File → Open Folder… → YatraSetu**. Open a terminal with **Terminal → New Terminal**.

### 3. Configure the environment
```bash
cp .env.example .env          # Windows PowerShell: Copy-Item .env.example .env
```
Edit `.env`:
- `DATABASE_URL`: the default works with the Docker setup (`postgres:postgres@localhost:5432/yatrasetu`).
- `JWT_SECRET`: generate one with `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`

### 4. Create the database
With Docker, it's created for you. With a local install:
```bash
createdb -U postgres yatrasetu        # or in psql:  CREATE DATABASE yatrasetu;
```

### 5. Install, migrate and seed
```bash
npm install          # installs root, backend and frontend (npm workspaces)
npm run db:migrate   # applies database/migrations/*.sql
npm run db:seed      # loads the demo data (clears existing data first)
```
`npm run setup` does all three. `npm run db:reset` drops everything and rebuilds.

### 6. Start the app
```bash
npm run dev          # starts the API and the web app together
```
- Web app: **http://localhost:5173**
- API: **http://localhost:4000/api** (health check: http://localhost:4000/api/health)

To run them separately: `npm run dev -w backend` and `npm run dev -w frontend`.

### 7. Demo login credentials (development only)
| Role | Email | Password |
|---|---|---|
| Regular user (pilgrim) | `pilgrim@yatrasetu.dev` | `Pilgrim@123` |
| Second user (international traveller) | `traveller@yatrasetu.dev` | `Traveller@123` |
| Temple administrator (Kashi Vishwanath and Meenakshi Amman) | `templeadmin@yatrasetu.dev` | `TempleAdmin@123` |
| Super administrator | `superadmin@yatrasetu.dev` | `SuperAdmin@123` |

In development, the login page has one-click buttons that fill these in. Change or remove these accounts before any public deployment.

**Things to try:** log in as the pilgrim to see the dashboard, the sample Kashi itinerary and a lost-bag case that already has a possible match. As the temple admin, submit a timing change. As the super admin, approve it in **Verification** and watch the temple page switch to "Verified".

---

## Tests and builds
```bash
npm test                     # backend integration tests (creates/uses <db>_test)
npm run typecheck            # backend + frontend TypeScript
npm run build                # backend → backend/dist, frontend → frontend/dist
npm start                    # run the compiled API (NODE_ENV=production also serves frontend/dist)
npm run preview              # build and preview the production frontend on :4173
```
The tests cover authentication, logout invalidation, RBAC (user, temple admin and super admin isolation), temple filters and geo search, the verification workflow, report and dismiss with status restoration, the itinerary lifecycle and sharing, lost & found matching, privacy, uploads and returns, Yatra AI, translation, scanning, transliteration, festivals and .ics export, the Is This Official? checker, emergency-contact sources and the dashboard.

## External API keys (all optional)
The app runs fully without paid subscriptions. Each integration is switched on through `.env`:

| Feature | Without keys (default) | To enable |
|---|---|---|
| Yatra AI | Demo engine that composes answers from database records (labelled) | `AI_PROVIDER=anthropic` + `ANTHROPIC_API_KEY`, or `AI_PROVIDER=openai` + `OPENAI_API_KEY` (an OpenAI-compatible `OPENAI_BASE_URL` also works) |
| Translation | Phrasebook sentences only | `TRANSLATION_PROVIDER=google` + `GOOGLE_TRANSLATE_API_KEY`, or `libretranslate` + `LIBRETRANSLATE_URL` (free, self-hostable) |
| OCR | Labelled sample text | `OCR_PROVIDER=tesseract` (free; needs internet on first run), or `google` + `GOOGLE_VISION_API_KEY` |
| Text-to-speech | Browser and device voices | `TTS_PROVIDER=google` + `GOOGLE_TTS_API_KEY` |
| Maps | OpenStreetMap tiles, Overpass nearby search, OSRM routes (free, need internet) | `MAPS_PROVIDER=google` + `GOOGLE_MAPS_API_KEY` (Places), or `mapbox` + `MAPBOX_TOKEN` (tiles) |
| Image storage | Local `backend/uploads/` | `STORAGE_PROVIDER=cloudinary` + Cloudinary credentials |
| Email | Printed to the API terminal | `EMAIL_PROVIDER=smtp` + `SMTP_*` |

Keys are read only by the backend and never sent to the browser. `GET /api/system/providers` shows which providers are live.

## API documentation
See **[docs/API.md](docs/API.md)** for every endpoint, its auth requirement and its parameters, and **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)** for design decisions.

## Security summary
bcrypt password hashing (cost 12); JWTs with server-side invalidation (`token_version`); role checks on every admin route, with temple-scoped access for temple admins; Zod validation on all inputs; helmet security headers; CORS allow-list; rate limiting (global, auth, AI, heavy endpoints); upload checks on MIME type, magic bytes and size; parameterised SQL throughout; centralised error handling that hides internals in production; secrets only in `.env`.

## Troubleshooting
See **[docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md)**. The usual problems are PostgreSQL not running, a wrong `DATABASE_URL`, a port already in use, or missing PostGIS (which is optional).

## Data and content notes
- **Temple photos:** none are bundled, because we only use imagery we have the rights to. Each temple shows a generated architectural illustration labelled "Illustration — not a photograph". Temple admins can upload real photos.
- **Phrasebook:** translations for Hindi, Tamil, Telugu, Kannada, Malayalam and Bengali are marked *unreviewed* until a native speaker checks them.
- **Festival dates:** dates from the lunar calendar are marked approximate or awaiting official confirmation.
- **Official websites:** these are included only where the domain is widely known to be official, and they stay pending until an admin verifies them.
