-- YatraSetu core schema
-- Verification statuses used across information records:
--   VERIFIED_OFFICIAL | RECENTLY_UPDATED | PENDING_VERIFICATION | REPORTED_OUTDATED

CREATE TABLE roles (
  id          SMALLSERIAL PRIMARY KEY,
  name        TEXT NOT NULL UNIQUE CHECK (name IN ('USER','TEMPLE_ADMIN','SUPER_ADMIN')),
  description TEXT
);

CREATE TABLE users (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email              TEXT NOT NULL,
  password_hash      TEXT NOT NULL,
  full_name          TEXT NOT NULL,
  role_id            SMALLINT NOT NULL REFERENCES roles(id),
  phone              TEXT,
  home_country       TEXT,
  preferred_language TEXT NOT NULL DEFAULT 'en',
  is_active          BOOLEAN NOT NULL DEFAULT TRUE,
  token_version      INTEGER NOT NULL DEFAULT 0,
  last_login_at      TIMESTAMPTZ,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_email_lower_uq ON users (lower(email));
CREATE INDEX users_role_idx ON users (role_id);

CREATE TABLE user_preferences (
  user_id             UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  travel_types        TEXT[] NOT NULL DEFAULT '{}',   -- SOLO, FRIENDS, FAMILY, CHILDREN, ELDERLY, WHEELCHAIR, INTERNATIONAL
  accessibility_needs TEXT[] NOT NULL DEFAULT '{}',
  dietary             TEXT,
  phrase_language     TEXT NOT NULL DEFAULT 'hi',
  notify_email        BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE states (
  id          SERIAL PRIMARY KEY,
  name        TEXT NOT NULL UNIQUE,
  slug        TEXT NOT NULL UNIQUE,
  code        TEXT NOT NULL UNIQUE,
  kind        TEXT NOT NULL DEFAULT 'STATE' CHECK (kind IN ('STATE','UT')),
  region      TEXT NOT NULL,
  description TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE cities (
  id              SERIAL PRIMARY KEY,
  state_id        INTEGER NOT NULL REFERENCES states(id) ON DELETE RESTRICT,
  name            TEXT NOT NULL,
  slug            TEXT NOT NULL,
  latitude        DOUBLE PRECISION NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude       DOUBLE PRECISION NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  description     TEXT,
  food_notes      TEXT,
  transport_notes TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (state_id, slug)
);
CREATE INDEX cities_state_idx ON cities (state_id);

CREATE TABLE temples (
  id                    SERIAL PRIMARY KEY,
  slug                  TEXT NOT NULL UNIQUE,
  name                  TEXT NOT NULL,
  alt_names             TEXT,
  main_deity            TEXT NOT NULL,
  deity_tags            TEXT[] NOT NULL DEFAULT '{}',
  tradition             TEXT,
  city_id               INTEGER NOT NULL REFERENCES cities(id) ON DELETE RESTRICT,
  address               TEXT,
  latitude              DOUBLE PRECISION NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude             DOUBLE PRECISION NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  coordinates_note      TEXT,
  short_description     TEXT NOT NULL,
  description           TEXT,
  history               TEXT,
  significance          TEXT,
  architecture          TEXT,
  traditions            TEXT,
  transport_info        TEXT,
  best_time_to_visit    TEXT,
  typical_visit_minutes INTEGER NOT NULL DEFAULT 90 CHECK (typical_visit_minutes > 0),
  family_friendly       BOOLEAN NOT NULL DEFAULT TRUE,
  elderly_friendly      BOOLEAN NOT NULL DEFAULT FALSE,
  wheelchair_access     TEXT NOT NULL DEFAULT 'UNKNOWN' CHECK (wheelchair_access IN ('YES','PARTIAL','NO','UNKNOWN')),
  art_style             TEXT NOT NULL DEFAULT 'north' CHECK (art_style IN ('north','south','east','hill','heritage','modern')),
  official_website      TEXT,
  official_phone        TEXT,
  official_email        TEXT,
  is_demo               BOOLEAN NOT NULL DEFAULT FALSE,
  is_published          BOOLEAN NOT NULL DEFAULT TRUE,
  view_count            INTEGER NOT NULL DEFAULT 0,
  -- verification
  info_source           TEXT,
  source_url            TEXT,
  verification_status   TEXT NOT NULL DEFAULT 'PENDING_VERIFICATION'
                        CHECK (verification_status IN ('VERIFIED_OFFICIAL','RECENTLY_UPDATED','PENDING_VERIFICATION','REPORTED_OUTDATED')),
  verified_by           UUID REFERENCES users(id) ON DELETE SET NULL,
  verified_at           TIMESTAMPTZ,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  search_vector         tsvector GENERATED ALWAYS AS (
                          to_tsvector('simple', coalesce(name,'') || ' ' || coalesce(alt_names,'') || ' ' ||
                                                coalesce(main_deity,'') || ' ' || coalesce(short_description,''))
                        ) STORED
);
CREATE INDEX temples_city_idx ON temples (city_id);
CREATE INDEX temples_verif_idx ON temples (verification_status);
CREATE INDEX temples_deity_tags_idx ON temples USING GIN (deity_tags);
CREATE INDEX temples_search_idx ON temples USING GIN (search_vector);
CREATE INDEX temples_latlng_idx ON temples (latitude, longitude);

-- Shared verification columns are repeated on every information table on purpose
-- so each record carries its own provenance.
CREATE TABLE temple_timings (
  id                  SERIAL PRIMARY KEY,
  temple_id           INTEGER NOT NULL REFERENCES temples(id) ON DELETE CASCADE,
  kind                TEXT NOT NULL CHECK (kind IN ('GENERAL','DARSHAN','POOJA','SEVA','FESTIVAL')),
  label               TEXT NOT NULL,
  days                TEXT NOT NULL DEFAULT 'Daily',
  start_time          TIME,
  end_time            TIME,
  notes               TEXT,
  sort_order          INTEGER NOT NULL DEFAULT 0,
  source              TEXT,
  source_url          TEXT,
  verification_status TEXT NOT NULL DEFAULT 'PENDING_VERIFICATION'
                      CHECK (verification_status IN ('VERIFIED_OFFICIAL','RECENTLY_UPDATED','PENDING_VERIFICATION','REPORTED_OUTDATED')),
  verified_by         UUID REFERENCES users(id) ON DELETE SET NULL,
  verified_at         TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX temple_timings_temple_idx ON temple_timings (temple_id);

CREATE TABLE temple_rules (
  id                  SERIAL PRIMARY KEY,
  temple_id           INTEGER NOT NULL REFERENCES temples(id) ON DELETE CASCADE,
  category            TEXT NOT NULL CHECK (category IN ('DRESS_CODE','PHOTOGRAPHY','MOBILE','FOOTWEAR','ENTRY','OTHER')),
  title               TEXT NOT NULL,
  description         TEXT NOT NULL,
  sort_order          INTEGER NOT NULL DEFAULT 0,
  source              TEXT,
  source_url          TEXT,
  verification_status TEXT NOT NULL DEFAULT 'PENDING_VERIFICATION'
                      CHECK (verification_status IN ('VERIFIED_OFFICIAL','RECENTLY_UPDATED','PENDING_VERIFICATION','REPORTED_OUTDATED')),
  verified_by         UUID REFERENCES users(id) ON DELETE SET NULL,
  verified_at         TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX temple_rules_temple_idx ON temple_rules (temple_id);

CREATE TABLE temple_facilities (
  id                  SERIAL PRIMARY KEY,
  temple_id           INTEGER NOT NULL REFERENCES temples(id) ON DELETE CASCADE,
  facility            TEXT NOT NULL CHECK (facility IN ('PARKING','RESTROOM','DRINKING_WATER','WHEELCHAIR','CLOAKROOM','PRASADAM','MEDICAL','WAITING_AREA','ELDER_ASSIST','LOCKER')),
  availability        TEXT NOT NULL DEFAULT 'UNKNOWN' CHECK (availability IN ('AVAILABLE','NOT_AVAILABLE','UNKNOWN')),
  details             TEXT,
  source              TEXT,
  source_url          TEXT,
  verification_status TEXT NOT NULL DEFAULT 'PENDING_VERIFICATION'
                      CHECK (verification_status IN ('VERIFIED_OFFICIAL','RECENTLY_UPDATED','PENDING_VERIFICATION','REPORTED_OUTDATED')),
  verified_by         UUID REFERENCES users(id) ON DELETE SET NULL,
  verified_at         TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (temple_id, facility)
);
CREATE INDEX temple_facilities_lookup_idx ON temple_facilities (facility, availability);

CREATE TABLE temple_images (
  id           SERIAL PRIMARY KEY,
  temple_id    INTEGER NOT NULL REFERENCES temples(id) ON DELETE CASCADE,
  url          TEXT NOT NULL,
  caption      TEXT,
  credit       TEXT,
  license      TEXT,
  is_primary   BOOLEAN NOT NULL DEFAULT FALSE,
  status       TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','REJECTED')),
  uploaded_by  UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX temple_images_temple_idx ON temple_images (temple_id);

-- Audit trail of every verification decision (Module 20)
CREATE TABLE verification_events (
  id          BIGSERIAL PRIMARY KEY,
  temple_id   INTEGER REFERENCES temples(id) ON DELETE CASCADE,
  entity_type TEXT NOT NULL,
  entity_id   INTEGER,
  action      TEXT NOT NULL,
  status_from TEXT,
  status_to   TEXT,
  actor_id    UUID REFERENCES users(id) ON DELETE SET NULL,
  note        TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX verification_events_temple_idx ON verification_events (temple_id, created_at DESC);

-- Corrections submitted by temple admins, approved/rejected by super admins
CREATE TABLE change_requests (
  id           SERIAL PRIMARY KEY,
  temple_id    INTEGER NOT NULL REFERENCES temples(id) ON DELETE CASCADE,
  submitted_by UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  entity_type  TEXT NOT NULL CHECK (entity_type IN ('TEMPLE_INFO','TIMINGS','RULES','FACILITIES')),
  payload      JSONB NOT NULL,
  summary      TEXT NOT NULL,
  source       TEXT,
  source_url   TEXT,
  status       TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','REJECTED')),
  reviewed_by  UUID REFERENCES users(id) ON DELETE SET NULL,
  review_note  TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  reviewed_at  TIMESTAMPTZ
);
CREATE INDEX change_requests_status_idx ON change_requests (status, created_at DESC);

CREATE TABLE admin_assignments (
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  temple_id   INTEGER NOT NULL REFERENCES temples(id) ON DELETE CASCADE,
  assigned_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, temple_id)
);
CREATE INDEX admin_assignments_temple_idx ON admin_assignments (temple_id);

-- Nearby attractions / services that are curated in the DB.
-- Live hospitals / police / ATMs come from the maps provider (OpenStreetMap by default).
CREATE TABLE places (
  id                  SERIAL PRIMARY KEY,
  city_id             INTEGER REFERENCES cities(id) ON DELETE CASCADE,
  temple_id           INTEGER REFERENCES temples(id) ON DELETE SET NULL,
  name                TEXT NOT NULL,
  category            TEXT NOT NULL CHECK (category IN ('ATTRACTION','HOTEL','RESTAURANT','HOSPITAL','POLICE','HELP_DESK','ATM','TRANSPORT')),
  description         TEXT,
  latitude            DOUBLE PRECISION NOT NULL,
  longitude           DOUBLE PRECISION NOT NULL,
  address             TEXT,
  phone               TEXT,
  website             TEXT,
  is_demo             BOOLEAN NOT NULL DEFAULT FALSE,
  source              TEXT,
  verification_status TEXT NOT NULL DEFAULT 'PENDING_VERIFICATION'
                      CHECK (verification_status IN ('VERIFIED_OFFICIAL','RECENTLY_UPDATED','PENDING_VERIFICATION','REPORTED_OUTDATED')),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX places_city_cat_idx ON places (city_id, category);

CREATE TABLE festivals (
  id                  SERIAL PRIMARY KEY,
  slug                TEXT NOT NULL UNIQUE,
  name                TEXT NOT NULL,
  temple_id           INTEGER REFERENCES temples(id) ON DELETE SET NULL,
  city_id             INTEGER REFERENCES cities(id) ON DELETE SET NULL,
  state_id            INTEGER REFERENCES states(id) ON DELETE SET NULL,
  start_date          DATE NOT NULL,
  end_date            DATE,
  date_status         TEXT NOT NULL DEFAULT 'APPROXIMATE' CHECK (date_status IN ('CONFIRMED','APPROXIMATE','AWAITING_OFFICIAL')),
  description         TEXT NOT NULL,
  special_timings     TEXT,
  image_url           TEXT,
  is_demo             BOOLEAN NOT NULL DEFAULT FALSE,
  source              TEXT,
  source_url          TEXT,
  verification_status TEXT NOT NULL DEFAULT 'PENDING_VERIFICATION'
                      CHECK (verification_status IN ('VERIFIED_OFFICIAL','RECENTLY_UPDATED','PENDING_VERIFICATION','REPORTED_OUTDATED')),
  created_by          UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (end_date IS NULL OR end_date >= start_date)
);
CREATE INDEX festivals_date_idx ON festivals (start_date);
CREATE INDEX festivals_temple_idx ON festivals (temple_id);

CREATE TABLE festival_reminders (
  id                 SERIAL PRIMARY KEY,
  user_id            UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  festival_id        INTEGER NOT NULL REFERENCES festivals(id) ON DELETE CASCADE,
  remind_days_before INTEGER CHECK (remind_days_before IS NULL OR remind_days_before BETWEEN 0 AND 60),
  notified_at        TIMESTAMPTZ,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, festival_id)
);

CREATE TABLE itineraries (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title          TEXT NOT NULL,
  start_location TEXT,
  destination    TEXT NOT NULL,
  start_date     DATE,
  days           INTEGER NOT NULL CHECK (days BETWEEN 1 AND 30),
  travellers     INTEGER NOT NULL DEFAULT 1 CHECK (travellers BETWEEN 1 AND 100),
  budget         TEXT,
  travel_group   TEXT,
  preferences    JSONB NOT NULL DEFAULT '{}'::jsonb,
  notes          TEXT,
  generated_by   TEXT NOT NULL DEFAULT 'RULES',
  share_token    TEXT UNIQUE,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX itineraries_user_idx ON itineraries (user_id, created_at DESC);

CREATE TABLE itinerary_items (
  id                   SERIAL PRIMARY KEY,
  itinerary_id         UUID NOT NULL REFERENCES itineraries(id) ON DELETE CASCADE,
  day_number           INTEGER NOT NULL CHECK (day_number >= 1),
  position             INTEGER NOT NULL DEFAULT 0,
  item_type            TEXT NOT NULL DEFAULT 'TEMPLE' CHECK (item_type IN ('TEMPLE','ATTRACTION','MEAL','REST','TRAVEL','CUSTOM')),
  temple_id            INTEGER REFERENCES temples(id) ON DELETE SET NULL,
  place_name           TEXT NOT NULL,
  start_time           TEXT,
  duration_minutes     INTEGER,
  distance_km_estimate NUMERIC(8,1),
  transport_suggestion TEXT,
  notes                TEXT
);
CREATE INDEX itinerary_items_order_idx ON itinerary_items (itinerary_id, day_number, position);

CREATE TABLE saved_temples (
  user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  temple_id  INTEGER NOT NULL REFERENCES temples(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, temple_id)
);

CREATE TABLE visited_temples (
  user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  temple_id  INTEGER NOT NULL REFERENCES temples(id) ON DELETE CASCADE,
  visited_on DATE NOT NULL DEFAULT CURRENT_DATE,
  notes      TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, temple_id)
);

CREATE TABLE lost_found_cases (
  id                  SERIAL PRIMARY KEY,
  case_code           TEXT NOT NULL UNIQUE,
  case_type           TEXT NOT NULL CHECK (case_type IN ('LOST','FOUND')),
  user_id             UUID REFERENCES users(id) ON DELETE SET NULL,
  item_name           TEXT NOT NULL,
  category            TEXT NOT NULL CHECK (category IN ('BAG','WALLET','PHONE','DOCUMENTS','JEWELLERY','FOOTWEAR','CLOTHING','ELECTRONICS','KEYS','CHILD_ITEM','OTHER')),
  description         TEXT NOT NULL,
  temple_id           INTEGER REFERENCES temples(id) ON DELETE SET NULL,
  location_text       TEXT,
  occurred_on         DATE NOT NULL,
  approx_time         TEXT,
  photo_url           TEXT,
  contact_name        TEXT NOT NULL,
  contact_phone       TEXT,
  contact_email       TEXT,
  status              TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','UNDER_INVESTIGATION','POSSIBLE_MATCH','RETURNED','CLOSED')),
  matched_case_id     INTEGER REFERENCES lost_found_cases(id) ON DELETE SET NULL,
  is_demo             BOOLEAN NOT NULL DEFAULT FALSE,
  return_confirmed_at TIMESTAMPTZ,
  closed_at           TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (contact_phone IS NOT NULL OR contact_email IS NOT NULL)
);
CREATE INDEX lf_cases_user_idx ON lost_found_cases (user_id);
CREATE INDEX lf_cases_match_idx ON lost_found_cases (case_type, category, status);
CREATE INDEX lf_cases_temple_idx ON lost_found_cases (temple_id);

CREATE TABLE lost_found_updates (
  id          SERIAL PRIMARY KEY,
  case_id     INTEGER NOT NULL REFERENCES lost_found_cases(id) ON DELETE CASCADE,
  author_id   UUID REFERENCES users(id) ON DELETE SET NULL,
  kind        TEXT NOT NULL CHECK (kind IN ('STATUS','MESSAGE','MATCH','SYSTEM')),
  message     TEXT NOT NULL,
  status_to   TEXT,
  is_internal BOOLEAN NOT NULL DEFAULT FALSE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX lf_updates_case_idx ON lost_found_updates (case_id, created_at);

CREATE TABLE announcements (
  id           SERIAL PRIMARY KEY,
  temple_id    INTEGER REFERENCES temples(id) ON DELETE CASCADE,   -- NULL = platform-wide
  title        TEXT NOT NULL,
  body         TEXT NOT NULL,
  priority     TEXT NOT NULL DEFAULT 'INFO' CHECK (priority IN ('INFO','IMPORTANT','URGENT')),
  starts_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  ends_at      TIMESTAMPTZ,
  is_published BOOLEAN NOT NULL DEFAULT TRUE,
  created_by   UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX announcements_temple_idx ON announcements (temple_id, starts_at DESC);

CREATE TABLE notifications (
  id         BIGSERIAL PRIMARY KEY,
  user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title      TEXT NOT NULL,
  body       TEXT,
  link       TEXT,
  is_read    BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX notifications_user_idx ON notifications (user_id, is_read, created_at DESC);

CREATE TABLE reviews (
  id         SERIAL PRIMARY KEY,
  temple_id  INTEGER NOT NULL REFERENCES temples(id) ON DELETE CASCADE,
  user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  rating     SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment    TEXT,
  status     TEXT NOT NULL DEFAULT 'VISIBLE' CHECK (status IN ('VISIBLE','HIDDEN','FLAGGED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (temple_id, user_id)
);

CREATE TABLE reports (
  id           SERIAL PRIMARY KEY,
  temple_id    INTEGER REFERENCES temples(id) ON DELETE CASCADE,
  user_id      UUID REFERENCES users(id) ON DELETE SET NULL,
  entity_type  TEXT NOT NULL CHECK (entity_type IN ('TEMPLE','TIMING','RULE','FACILITY','FESTIVAL','REVIEW','OTHER')),
  entity_id    INTEGER,
  reason       TEXT NOT NULL CHECK (reason IN ('OUTDATED','INCORRECT','INAPPROPRIATE','SAFETY','OTHER')),
  details      TEXT NOT NULL,
  status       TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','IN_REVIEW','RESOLVED','DISMISSED')),
  response     TEXT,
  responded_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at  TIMESTAMPTZ
);
CREATE INDEX reports_status_idx ON reports (status, created_at DESC);
CREATE INDEX reports_temple_idx ON reports (temple_id);

CREATE TABLE ai_conversations (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title             TEXT NOT NULL,
  context_temple_id INTEGER REFERENCES temples(id) ON DELETE SET NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ai_conversations_user_idx ON ai_conversations (user_id, updated_at DESC);

CREATE TABLE ai_messages (
  id              BIGSERIAL PRIMARY KEY,
  conversation_id UUID NOT NULL REFERENCES ai_conversations(id) ON DELETE CASCADE,
  role            TEXT NOT NULL CHECK (role IN ('user','assistant')),
  content         TEXT NOT NULL,
  provider        TEXT,
  metadata        JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ai_messages_conv_idx ON ai_messages (conversation_id, id);

CREATE TABLE languages (
  code        TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  native_name TEXT NOT NULL,
  script      TEXT,
  tts_locale  TEXT,
  is_indian   BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order  INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE phrases (
  id         SERIAL PRIMARY KEY,
  category   TEXT NOT NULL CHECK (category IN ('TRANSPORT','DIRECTIONS','TEMPLE','HOTEL','RESTAURANT','SHOPPING','PAYMENT','FOOD','EMERGENCY','MEDICAL','GENERAL')),
  audiences  TEXT[] NOT NULL DEFAULT '{}',  -- AUTO_DRIVER, TAXI_DRIVER, HOTEL, RESTAURANT, SHOPKEEPER, TEMPLE_STAFF, POLICE, HOSPITAL
  english    TEXT NOT NULL UNIQUE,
  sort_order INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX phrases_audiences_idx ON phrases USING GIN (audiences);

CREATE TABLE phrase_translations (
  phrase_id     INTEGER NOT NULL REFERENCES phrases(id) ON DELETE CASCADE,
  language_code TEXT NOT NULL REFERENCES languages(code) ON DELETE CASCADE,
  text          TEXT NOT NULL,
  phonetic      TEXT NOT NULL,
  review_status TEXT NOT NULL DEFAULT 'UNREVIEWED' CHECK (review_status IN ('REVIEWED','UNREVIEWED')),
  PRIMARY KEY (phrase_id, language_code)
);

CREATE TABLE saved_phrases (
  id               SERIAL PRIMARY KEY,
  user_id          UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  phrase_id        INTEGER REFERENCES phrases(id) ON DELETE CASCADE,
  language_code    TEXT NOT NULL REFERENCES languages(code),
  english          TEXT NOT NULL,
  translated       TEXT NOT NULL,
  phonetic         TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX saved_phrases_uq ON saved_phrases (user_id, language_code, english);

CREATE TABLE guide_articles (
  id         SERIAL PRIMARY KEY,
  slug       TEXT NOT NULL UNIQUE,
  category   TEXT NOT NULL CHECK (category IN ('SAFETY','SCAM','PAYMENT','FOOD','ETIQUETTE','ACCESSIBILITY')),
  title      TEXT NOT NULL,
  summary    TEXT NOT NULL,
  points     TEXT[] NOT NULL DEFAULT '{}',
  source     TEXT,
  source_url TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE food_items (
  id            SERIAL PRIMARY KEY,
  name          TEXT NOT NULL UNIQUE,
  local_names   TEXT,
  region        TEXT,
  description   TEXT NOT NULL,
  diet          TEXT NOT NULL CHECK (diet IN ('VEG','VEGAN_OFTEN','NON_VEG','VARIES')),
  common_ingredients TEXT,
  spice_level   TEXT CHECK (spice_level IN ('MILD','MEDIUM','HOT','VARIES')),
  notes         TEXT
);

CREATE TABLE emergency_contacts (
  id                  SERIAL PRIMARY KEY,
  name                TEXT NOT NULL,
  number              TEXT NOT NULL,
  description         TEXT NOT NULL,
  scope               TEXT NOT NULL DEFAULT 'NATIONAL' CHECK (scope IN ('NATIONAL','STATE','TEMPLE')),
  state_id            INTEGER REFERENCES states(id) ON DELETE CASCADE,
  temple_id           INTEGER REFERENCES temples(id) ON DELETE CASCADE,
  source              TEXT NOT NULL,
  source_url          TEXT,
  verification_status TEXT NOT NULL DEFAULT 'PENDING_VERIFICATION'
                      CHECK (verification_status IN ('VERIFIED_OFFICIAL','RECENTLY_UPDATED','PENDING_VERIFICATION','REPORTED_OUTDATED')),
  sort_order          INTEGER NOT NULL DEFAULT 0
);

-- Registry used by "Is This Official?"
CREATE TABLE official_sources (
  id                  SERIAL PRIMARY KEY,
  temple_id           INTEGER REFERENCES temples(id) ON DELETE CASCADE,
  name                TEXT NOT NULL,
  kind                TEXT NOT NULL CHECK (kind IN ('WEBSITE','BOOKING','DONATION','HELPLINE','GOVERNMENT')),
  value               TEXT NOT NULL,           -- domain (e.g. tirumala.org) or phone number
  notes               TEXT,
  verification_status TEXT NOT NULL DEFAULT 'PENDING_VERIFICATION'
                      CHECK (verification_status IN ('VERIFIED_OFFICIAL','RECENTLY_UPDATED','PENDING_VERIFICATION','REPORTED_OUTDATED')),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (kind, value)
);

CREATE TABLE activity_log (
  id          BIGSERIAL PRIMARY KEY,
  user_id     UUID REFERENCES users(id) ON DELETE SET NULL,
  action      TEXT NOT NULL,
  entity_type TEXT,
  entity_id   TEXT,
  metadata    JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX activity_log_user_idx ON activity_log (user_id, created_at DESC);
CREATE INDEX activity_log_action_idx ON activity_log (action, created_at DESC);

INSERT INTO roles (name, description) VALUES
  ('USER', 'Pilgrim / traveller'),
  ('TEMPLE_ADMIN', 'Manages assigned temples'),
  ('SUPER_ADMIN', 'Platform administrator');
