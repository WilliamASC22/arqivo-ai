CREATE TABLE IF NOT EXISTS provider_calls (
  call_id TEXT PRIMARY KEY NOT NULL,
  utc_day TEXT NOT NULL,
  model TEXT NOT NULL,
  estimated_neurons INTEGER NOT NULL
    CHECK (estimated_neurons > 0)
);

CREATE INDEX IF NOT EXISTS idx_provider_calls_day
  ON provider_calls(utc_day);

CREATE TABLE IF NOT EXISTS provider_stops (
  utc_day TEXT NOT NULL,
  model TEXT NOT NULL,
  code INTEGER NOT NULL,

  PRIMARY KEY (utc_day, model)
);