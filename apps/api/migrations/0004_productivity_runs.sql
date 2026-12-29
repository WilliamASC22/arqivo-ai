CREATE TABLE IF NOT EXISTS productivity_runs (
  request_id TEXT PRIMARY KEY NOT NULL
    REFERENCES inference_reservations(request_id),

  action TEXT NOT NULL
    CHECK (action IN (
      'vision',
      'ocr',
      'documents',
      'transcribe',
      'speak',
      'research',
      'code',
      'writing',
      'study',
      'analytics',
      'workflow'
    )),

  model TEXT NOT NULL,

  status TEXT NOT NULL
    CHECK (status IN ('success', 'error')),

  duration_ms INTEGER NOT NULL
    CHECK (duration_ms >= 0),

  provider_calls INTEGER NOT NULL
    CHECK (provider_calls BETWEEN 0 AND 2),

  stages_json TEXT NOT NULL
);