# Architecture

```
Browser (React PWA)  ──/api──▶  Express API (TypeScript)  ──▶  PostgreSQL 16 (+ PostGIS)
  │ IndexedDB offline store          │ providers/
  │ Service worker cache             │   ai.ts           Anthropic / OpenAI / demo
  │ Web Speech (TTS, voice input)    │   integrations.ts translation, OCR, TTS, storage, email
  └ Leaflet + OSM tiles              │   maps.ts         Overpass (OSM) / Google Places, OSRM routes, ride deep links
                                     └ services/         planner, assistant, lost-found matching, verification
```

## Monorepo
- `backend/`: Express 5 and TypeScript, run in development with `tsx`, built with `tsc`. Raw SQL through `pg`, with no ORM, so the queries are easy to read and tune.
- `frontend/`: React 19, Vite, Tailwind CSS 4 and React Router 7. Pages are lazy-loaded, and `vite-plugin-pwa` builds the service worker.
- `database/migrations/`: plain SQL files. The runner applies them in order and records them in `schema_migrations`.
- `database/seeds/`: JSON demo content (geography, temples, festivals, phrasebook, guides). `backend/src/db/seed.ts` loads it.

## Key design decisions
1. **Verification metadata on every information record.** Temples, timings, rules, facilities, festivals, places, emergency contacts and official sources each carry `verification_status`, `source`, `source_url`, `verified_by` and `verified_at`. The UI shows a badge for each record.
2. **Corrections are change requests.** Temple admins never write published data directly. Timings, rules, facilities and details become `change_requests`, and super admins approve them as `VERIFIED_OFFICIAL` or `RECENTLY_UPDATED`. Each decision is logged in `verification_events`.
3. **Reports flag data immediately.** An "outdated" or "incorrect" report sets the record to `REPORTED_OUTDATED` so other visitors see a warning. Dismissing the report restores the previous status from the audit log.
4. **Security on the server.** Every protected route checks the JWT, then reloads the user from the database, so deactivation, role changes and logout take effect at once through `token_version`. Temple scoping uses `assertTempleAccess()`. Uploads are checked by MIME type and by magic bytes.
5. **Optional PostGIS.** If PostGIS is present, migration 002 adds `geography` columns kept in sync by triggers, plus GiST indexes, and distance queries use `ST_DWithin` and `ST_Distance`. Without it, the same endpoints use Haversine SQL.
6. **Honest demo modes.** Each provider reports whether it is live or demo (`/api/system/providers`). The demo AI composes answers only from database records. Demo OCR returns sample text that is clearly labelled as a sample. Demo translation refuses free text instead of guessing.
7. **Estimates are labelled.** Planner distances are straight-line distance × 1.3, and route times come from OSRM without live traffic.
8. **Contact privacy in lost & found.** Contact details are visible only to the reporter and to authorised admins. Match results shown to users never include them.

## Data model (main tables)
`roles, users, user_preferences, states, cities, temples, temple_timings, temple_rules, temple_facilities, temple_images, verification_events, change_requests, admin_assignments, places, festivals, festival_reminders, itineraries, itinerary_items, saved_temples, visited_temples, lost_found_cases, lost_found_updates, announcements, notifications, reviews, reports, ai_conversations, ai_messages, languages, phrases, phrase_translations, saved_phrases, guide_articles, food_items, emergency_contacts, official_sources, activity_log`

See `database/migrations/001_init.sql` for the columns, constraints and indexes.
