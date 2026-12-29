-- Workspace inference outcomes.
-- No prompts, response content, or visitor identifiers.

CREATE TABLE IF NOT EXISTS workspace_events (
  request_id TEXT PRIMARY KEY NOT NULL
    REFERENCES inference_reservations(request_id),

  utc_day TEXT NOT NULL,

  kind TEXT NOT NULL
    CHECK (kind IN ('chat', 'image')),

  model TEXT NOT NULL,

  status TEXT NOT NULL
    CHECK (
      status IN (
        'success',
        'error',
        'stream_started'
      )
    ),

  latency_ms INTEGER NOT NULL,

  total_tokens INTEGER
);

CREATE INDEX IF NOT EXISTS idx_workspace_events_day
ON workspace_events(utc_day);