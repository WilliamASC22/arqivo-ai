
-- Arqivo AI
-- Migration 0001: Inference usage reservations

CREATE TABLE IF NOT EXISTS inference_reservations (
    request_id TEXT PRIMARY KEY NOT NULL,
    visitor_id TEXT NOT NULL,
    utc_day TEXT NOT NULL,
    created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_reservations_day_visitor
ON inference_reservations (
    utc_day,
    visitor_id
);

CREATE INDEX IF NOT EXISTS idx_reservations_visitor_time
ON inference_reservations (
    visitor_id,
    created_at
);
