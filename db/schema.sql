-- Safe to run many times (IF NOT EXISTS). Run with: npm run db:setup

-- Step 2: users (created first because stations will point to them)
CREATE TABLE IF NOT EXISTS users (
  id             SERIAL PRIMARY KEY,
  name           TEXT NOT NULL,
  email          TEXT NOT NULL UNIQUE,
  password_hash  TEXT NOT NULL,
  role           TEXT NOT NULL DEFAULT 'driver' CHECK (role IN ('driver', 'operator', 'admin')),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Step 1: stations and chargers
CREATE TABLE IF NOT EXISTS stations (
  id          SERIAL PRIMARY KEY,
  name        TEXT NOT NULL,
  city        TEXT NOT NULL,
  address     TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Step 2 change: every station now has an owner (the operator who created it).
-- ALTER TABLE changes an existing table without deleting its data.
ALTER TABLE stations ADD COLUMN IF NOT EXISTS owner_id INTEGER REFERENCES users(id);

CREATE TABLE IF NOT EXISTS chargers (
  id              SERIAL PRIMARY KEY,
  station_id      INTEGER NOT NULL REFERENCES stations(id) ON DELETE CASCADE,
  connector_type  TEXT NOT NULL CHECK (connector_type IN ('CCS2', 'CHAdeMO', 'Type2', 'GBT')),
  power_kw        NUMERIC(6,1) NOT NULL CHECK (power_kw > 0),
  status          TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'offline')),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_stations_city ON stations (city);
CREATE INDEX IF NOT EXISTS idx_stations_owner ON stations (owner_id);
CREATE INDEX IF NOT EXISTS idx_chargers_station ON chargers (station_id);

-- Step 3: time slots for chargers.
-- btree_gist lets us use "=" on charger_id inside a GiST index (needed by the rule below).
CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE IF NOT EXISTS slots (
  id          SERIAL PRIMARY KEY,
  charger_id  INTEGER NOT NULL REFERENCES chargers(id) ON DELETE CASCADE,
  starts_at   TIMESTAMPTZ NOT NULL,
  ends_at     TIMESTAMPTZ NOT NULL,
  status      TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'held', 'booked')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CHECK (ends_at > starts_at),

  -- The database itself refuses two slots of the SAME charger whose time ranges overlap.
  -- tstzrange(a, b) means "from a up to (not including) b", so 10:00-10:45 and
  -- 10:45-11:30 are allowed (they touch but do not overlap).
  CONSTRAINT slots_no_overlap
    EXCLUDE USING gist (charger_id WITH =, tstzrange(starts_at, ends_at) WITH &&)
);

CREATE INDEX IF NOT EXISTS idx_slots_charger_start ON slots (charger_id, starts_at);
-- Partial index: only indexes rows that are still available. Search only needs those.
CREATE INDEX IF NOT EXISTS idx_slots_available_start ON slots (starts_at) WHERE status = 'available';
