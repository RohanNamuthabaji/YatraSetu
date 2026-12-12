# YatraSetu REST API

Base URL in development: `http://localhost:4000/api`. The frontend reaches it through the Vite proxy at `/api`.

- **Auth:** send `Authorization: Bearer <token>`. Tokens come from `/auth/login` or `/auth/register`. Logout and password changes invalidate every earlier token on the server.
- **Errors:** errors are always JSON: `{ "error": { "code": "BAD_REQUEST", "message": "…", "details": [{ "path": "email", "message": "…" }] } }`. The codes are `BAD_REQUEST` (400), `UNAUTHORIZED` (401), `FORBIDDEN` (403), `NOT_FOUND` (404), `CONFLICT` (409), `RATE_LIMITED` (429), `PROVIDER_ERROR` (502), `DB_UNAVAILABLE` (503) and `INTERNAL` (500).
- **Validation:** every body, query and path parameter is validated with Zod on the server.
- **Rate limits:** 300 requests per minute per IP across the API; 30 per 15 minutes on login and register; 20 per minute for AI chat; 30 per minute for translation, scan and TTS.
- **Roles:** `USER`, `TEMPLE_ADMIN` and `SUPER_ADMIN`. "Auth" below means any logged-in user. *TA* = temple admin (only for assigned temples) or super admin. *SA* = super admin only.

## System
| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/health` | — | Database and PostGIS status |
| GET | `/system/providers` | — | Active integration providers (no secrets) |
| GET | `/announcements?templeId=` | — | Active platform-wide announcements, or one temple's |

## Authentication & profile
| Method | Path | Auth | Description |
|---|---|---|---|
| POST | `/auth/register` | — | `{fullName, email, password, homeCountry?, travelTypes?}` → `{token, user}` |
| POST | `/auth/login` | — | `{email, password}` → `{token, user}` |
| POST | `/auth/logout` | Auth | Invalidates every token for the user |
| GET | `/auth/me` | Auth | Profile, preferences and assigned temples |
| PATCH | `/auth/me` | Auth | Update name, phone, country, travel types, dietary, phrase language, email notifications |
| POST | `/auth/change-password` | Auth | `{currentPassword, newPassword}` → new token |

## Geography & temples
| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/geo/states` | — | States/UTs with city and temple counts |
| GET | `/geo/states/:slug` | — | State with its cities |
| GET | `/geo/cities?state=` | — | Cities (optionally for one state) |
| GET | `/geo/cities/:stateSlug/:citySlug` | — | City detail |
| GET | `/geo/deities` | — | Deity tags with counts |
| GET | `/temples` | — | Search and filter. Query: `q, state, city, deity, family, elderly, wheelchair, facilities=PARKING,LOCKER, verification=STATUS,…, verifiedOnly, lat, lng, radiusKm, sort=popular\|name\|distance\|rating, page, pageSize` |
| GET | `/temples/featured` | — | Most-visited temples |
| GET | `/temples/nearby?lat&lng&radiusKm` | — | Uses PostGIS when installed, Haversine otherwise |
| GET | `/temples/:slug` | optional | Full profile: timings, rules, facilities, festivals, announcements, places, nearby temples and direction links. Logged-in users also get saved, visited and review state |
| GET | `/temples/:id/reviews` | — | Visible reviews |
| POST | `/temples/:id/reviews` | Auth | `{rating 1-5, comment?}` (one review per user, which can be updated) |
| PUT/DELETE | `/temples/:id/save` | Auth | Save or unsave |
| PUT/DELETE | `/temples/:id/visited` | Auth | Mark or unmark as visited `{visitedOn?, notes?}` |
| POST | `/temples/:id/reports` | Auth | Report outdated information `{entityType: TEMPLE\|TIMING\|RULE\|FACILITY…, entityId?, reason, details}`. An OUTDATED or INCORRECT report flags the record `REPORTED_OUTDATED` |

## Festivals
| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/festivals?state&month=YYYY-MM&templeId&q&includePast` | optional | Upcoming festivals with `date_status`. Logged-in users also get saved and reminder state |
| GET | `/festivals/:slug` | — | One festival |
| GET | `/festivals/:id/ics` | — | Calendar file download |
| PUT | `/festivals/:id/reminder` | Auth | Save, with optional reminder `{remindDaysBefore: 0-60 \| null}` |
| DELETE | `/festivals/:id/reminder` | Auth | Remove |

## Itineraries (AI Yatra Planner)
| Method | Path | Auth | Description |
|---|---|---|---|
| POST | `/itineraries/generate` | — | Preview a plan; nothing is saved. Body: `destination, days, travellers, startLocation?, startDate?, budget?, travelGroup?, withChildren?, withElderly?, wheelchair?, pace?, includeAttractions?, preferredTempleIds?` |
| GET | `/itineraries` | Auth | My itineraries |
| POST | `/itineraries` | Auth | Save (with edited `items`, or let the planner generate them) |
| GET | `/itineraries/:id` | Owner | Itinerary and its items |
| PUT | `/itineraries/:id` | Owner | Update title, date, notes, days, and the full ordered `items` list |
| DELETE | `/itineraries/:id` | Owner | Delete |
| POST | `/itineraries/:id/share` | Owner | `{enabled}` → `{shareToken}` |
| GET | `/itineraries/shared/:token` | — | Read-only shared view |

## Lost & found
| Method | Path | Auth | Description |
|---|---|---|---|
| POST | `/lost-found` | Auth | multipart/form-data: `caseType LOST\|FOUND, itemName, category, description, templeId?, locationText?, occurredOn, approxTime?, contactName, contactPhone?/contactEmail?, photo?`. Returns the case and possible matches (no contact data) |
| GET | `/lost-found/mine` | Auth | My cases |
| GET | `/lost-found/code/:code` | Owner/TA | Look up a case by its ID |
| GET | `/lost-found/:id` | Owner/TA | Case, updates (internal notes only for admins), matches (contacts only for admins) |
| POST | `/lost-found/:id/messages` | Owner/TA | `{message, internal?}` |
| POST | `/lost-found/:id/confirm-return` | Owner | Marks the case and any linked case RETURNED |
| POST | `/lost-found/:id/close` | Owner/TA | `{reason?}` |
| PATCH | `/lost-found/:id/status` | TA | `{status, message?, matchedCaseId?}` |
| GET | `/lost-found/admin/cases?status&type&q` | TA | Case queue (assigned temples only for temple admins) |

## Yatra AI
| Method | Path | Auth | Description |
|---|---|---|---|
| POST | `/ai/chat` | optional | `{message, conversationId?, templeId?}` → `{conversationId, reply:{content, actions[], provider, isDemo, contextTemples}}`. History is saved for logged-in users |
| GET | `/ai/conversations` | Auth | List conversations |
| GET | `/ai/conversations/:id` | Auth | Messages in a conversation |
| DELETE | `/ai/conversations/:id` | Auth | Delete a conversation |

## Language tools
| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/language/languages` | — | Languages, with a `has_phrasebook` flag |
| GET | `/language/phrases?lang&audience&category` | — | Phrasebook with translations and phonetics |
| POST | `/language/translate` | — | `{text, source?, target}`. Checks the phrasebook first, then the configured provider. In demo mode it is explicit that free text cannot be translated |
| POST | `/language/detect` | — | Language guess based on script |
| POST | `/language/tts` | — | `{text, locale}` → MP3 (Google), or `{provider:"browser"}` |
| POST | `/language/scan` | — | multipart `image`, `langHint?`, `target?` → OCR text, translation and explanation |
| GET/POST | `/language/saved-phrases` | Auth | List or save phrases |
| DELETE | `/language/saved-phrases/:id` | Auth | Remove a saved phrase |

## Maps, safety & guides
| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/maps/markers` | — | Every temple marker |
| GET | `/maps/nearby?lat&lng&category&radiusM` | — | Curated DB places plus live OpenStreetMap or Google results. Categories: HOSPITAL, POLICE, ATM, HOTEL, RESTAURANT, TEMPLE, PHARMACY, TOILETS |
| GET | `/maps/route?fromLat&fromLng&toLat&toLng&name` | — | Route geometry (OSRM, falling back to a straight line) plus deep links |
| GET | `/maps/links?lat&lng&name` | — | Google Maps, OSM, Uber, Ola and Rapido links |
| GET | `/safety/emergency-contacts` | — | Numbers with source and verification status |
| POST | `/safety/is-official` | — | `{value}` (URL, domain, phone or UPI ID) → verdict, match, look-alikes, flags |
| GET | `/safety/registry` | — | Registry of known official sources |
| GET | `/guides?category=` | — | Safety, scam, payment, etiquette and accessibility guides |
| GET | `/guides/food?q&diet` | — | Food glossary |
| GET | `/guides/offline-bundle?lang=` | — | Phrases, emergency numbers and guides for offline use |

## My Yatra
| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/me/dashboard` | Auth | Saved and visited temples, itineraries, upcoming trips, festival reminders, cases, phrases, AI history, activity, stats |
| GET | `/me/notifications` | Auth | Notifications and unread count |
| POST | `/me/notifications/read-all` · `/me/notifications/:id/read` | Auth | Mark as read |

## Temple admin portal (`/admin`, role TEMPLE_ADMIN or SUPER_ADMIN)
| Method | Path | Description |
|---|---|---|
| GET | `/admin/temples` | Assigned temples (all temples for a super admin), with pending, report and case counts |
| GET | `/admin/temples/:id` | Full temple plus change requests, reports, announcements, festivals, images |
| POST | `/admin/temples/:id/change-requests` | Submit for verification: `{entityType: TEMPLE_INFO\|TIMINGS\|RULES\|FACILITIES, payload, summary, source?, sourceUrl?}` |
| GET | `/admin/change-requests` | Submissions |
| POST/DELETE | `/admin/temples/:id/images[/:imageId]` | Upload a photo (multipart `image`, `caption`, `credit`, `isPrimary`) or delete one |
| GET/POST/DELETE | `/admin/announcements[/:id]` | Temple announcements. Platform-wide announcements are super admin only |
| GET/POST/PUT/DELETE | `/admin/festivals[/:id]` | Festival management |
| GET | `/admin/reports` | Reports for assigned temples |
| POST | `/admin/reports/:id/respond` | `{response, status: IN_REVIEW\|RESOLVED}` |

## Super admin (`/super-admin`, SUPER_ADMIN only)
| Method | Path | Description |
|---|---|---|
| GET | `/super-admin/stats` | Totals, 14-day activity, top temples and searches, actions, roles, lost & found by status |
| GET | `/super-admin/activity?userId&action` | Activity log |
| GET/POST/PATCH | `/super-admin/users[/:id]` | List, create (with temple assignments), change role or activate. Changing a role invalidates that user's tokens |
| POST/DELETE | `/super-admin/assignments` | `{userId, templeId}` |
| POST/PUT/DELETE | `/super-admin/states[/:id]`, `/super-admin/cities[/:id]` | Geography management |
| GET/POST/PUT/DELETE | `/super-admin/temples[/:id]` | Temple management |
| PATCH | `/super-admin/verification/:entityType/:id` | Set status `{status, source?, sourceUrl?, note?, cascade?}`. Entity types: TEMPLE, TIMING, RULE, FACILITY, FESTIVAL |
| GET | `/super-admin/verification-events` | Verification audit log |
| POST | `/super-admin/change-requests/:id/approve` | `{markAs: VERIFIED_OFFICIAL\|RECENTLY_UPDATED}` applies the change |
| POST | `/super-admin/change-requests/:id/reject` | `{note}` |
| POST | `/super-admin/reports/:id/resolve` | `{action: RESOLVE\|DISMISS, response, restoreStatus?}`. DISMISS restores the record's previous status |
| GET/PATCH | `/super-admin/reviews[/:id]` | Review moderation (VISIBLE, HIDDEN, FLAGGED) |
