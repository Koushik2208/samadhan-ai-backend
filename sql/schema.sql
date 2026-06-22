-- workspaces: one row per customer org (municipality / community)
CREATE TABLE IF NOT EXISTS workspaces (
  id         SERIAL PRIMARY KEY,
  name       TEXT        NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- api_keys: own table so individual keys can be revoked
CREATE TABLE IF NOT EXISTS api_keys (
  id           SERIAL PRIMARY KEY,
  workspace_id INTEGER     NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  key          TEXT        NOT NULL UNIQUE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revoked_at   TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_api_keys_key ON api_keys(key);

-- complaint status lifecycle
DO $$ BEGIN
  CREATE TYPE complaint_status AS ENUM (
    'open', 'assigned', 'in_progress', 'pending_info',
    'resolved', 'closed', 'rejected'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS complaints (
  id           SERIAL           PRIMARY KEY,
  reference_id TEXT             NOT NULL UNIQUE,
  workspace_id INTEGER          NOT NULL REFERENCES workspaces(id),
  phone        TEXT             NOT NULL,
  category     TEXT             NOT NULL,
  location     TEXT             NOT NULL,
  description  TEXT             NOT NULL,
  duration     TEXT,
  priority     TEXT             NOT NULL DEFAULT 'medium',
  status       complaint_status NOT NULL DEFAULT 'open',
  created_at   TIMESTAMPTZ      NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ      NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_complaints_workspace_status ON complaints(workspace_id, status);

-- messages: conversation audit trail + AI context source
CREATE TABLE IF NOT EXISTS messages (
  id           SERIAL PRIMARY KEY,
  workspace_id INTEGER     NOT NULL REFERENCES workspaces(id),
  phone        TEXT        NOT NULL,
  complaint_id INTEGER     REFERENCES complaints(id),
  direction    TEXT        NOT NULL CHECK (direction IN ('in', 'out')),
  body         TEXT        NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_messages_phone_created ON messages(phone, created_at);

-- complaint_events: status-change audit trail
CREATE TABLE IF NOT EXISTS complaint_events (
  id           SERIAL           PRIMARY KEY,
  complaint_id INTEGER          NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
  type         TEXT             NOT NULL,
  from_status  complaint_status,
  to_status    complaint_status,
  note         TEXT,
  created_at   TIMESTAMPTZ      NOT NULL DEFAULT NOW()
);
