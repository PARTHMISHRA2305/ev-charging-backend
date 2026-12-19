-- Step 1 tables. Safe to run many times (IF NOT EXISTS).

CREATE TABLE IF NOT EXISTS stations (
  id          SERIAL PRIMARY KEY,
  name        TEXT NOT NULL,
  city        TEXT NOT NULL,
  address     TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS chargers (
  id              SERIAL PRIMARY KEY,
  station_id      INTEGER NOT NULL REFERENCES stations(id) ON DELETE CASCADE,
  connector_type  TEXT NOT NULL CHECK (connector_type IN ('CCS2', 'CHAdeMO', 'Type2', 'GBT')),
  power_kw        NUMERIC(6,1) NOT NULL CHECK (power_kw > 0),
  status          TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'offline')),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Index: we will often search stations by city and chargers by station.
CREATE INDEX IF NOT EXISTS idx_stations_city ON stations (city);
CREATE INDEX IF NOT EXISTS idx_chargers_station ON chargers (station_id);
