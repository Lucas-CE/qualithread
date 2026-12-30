// SQLite schema of a project (one .sqlite3 file per project).
// Follows the REFI-QDA model, cut down to what the app uses today.
// The ids are the REFI-QDA GUIDs (lowercase, without braces) so re-exporting does not break references.

export const SCHEMA_VERSION = 1

export const SCHEMA = `
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS meta (
  key   TEXT PRIMARY KEY,
  value TEXT
);

CREATE TABLE IF NOT EXISTS project (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  origin      TEXT,
  vendor      TEXT,
  description TEXT,
  base_path   TEXT,
  created_at  TEXT,
  modified_at TEXT,
  report_json TEXT          -- report of the original import, for reference
);

CREATE TABLE IF NOT EXISTS app_user (
  id   TEXT PRIMARY KEY,
  name TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS code (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  color       TEXT,
  description TEXT,
  is_codable  INTEGER NOT NULL DEFAULT 1,
  parent_id   TEXT REFERENCES code(id),
  sort        INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS document (
  id                TEXT PRIMARY KEY,
  kind              TEXT NOT NULL,           -- text | pdf | picture | audio | video
  name              TEXT NOT NULL,
  description       TEXT,
  plain_text        TEXT,                    -- base of the offsets of the text quotes
  text_file_json    TEXT,
  rich_file_json    TEXT,
  media_file_json   TEXT,
  offset_mode_json  TEXT,
  verification_json TEXT,
  variables_json    TEXT,
  created_by        TEXT,
  created_at        TEXT,
  sort              INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS transcript (
  id          TEXT PRIMARY KEY,
  document_id TEXT NOT NULL REFERENCES document(id) ON DELETE CASCADE,
  name        TEXT,
  plain_text  TEXT,
  sync_json   TEXT
);

CREATE TABLE IF NOT EXISTS quotation (
  id            TEXT PRIMARY KEY,
  document_id   TEXT NOT NULL REFERENCES document(id) ON DELETE CASCADE,
  name          TEXT,
  description   TEXT,
  anchor_kind   TEXT NOT NULL,              -- text | pdf | picture | av | transcript | whole
  char_start    INTEGER,
  char_end      INTEGER,
  page          INTEGER,
  x1 REAL, y1 REAL, x2 REAL, y2 REAL,
  begin_ms      INTEGER,
  end_ms        INTEGER,
  transcript_id TEXT,
  raw_start     INTEGER,
  raw_end       INTEGER,
  check_status  TEXT,
  text_snapshot TEXT,                       -- copy of the quoted text: detects drift if the text changes
  created_by    TEXT,
  created_at    TEXT,
  sort          INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS quotation_doc ON quotation(document_id, char_start, char_end);

CREATE TABLE IF NOT EXISTS coding (
  id           TEXT PRIMARY KEY,
  quotation_id TEXT NOT NULL REFERENCES quotation(id) ON DELETE CASCADE,
  code_id      TEXT NOT NULL REFERENCES code(id) ON DELETE CASCADE,
  created_by   TEXT,
  created_at   TEXT
);
CREATE INDEX IF NOT EXISTS coding_q ON coding(quotation_id);
CREATE INDEX IF NOT EXISTS coding_c ON coding(code_id);

CREATE TABLE IF NOT EXISTS memo (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  text        TEXT NOT NULL DEFAULT '',
  description TEXT,
  created_by  TEXT,
  created_at  TEXT,
  sort        INTEGER NOT NULL DEFAULT 0
);

-- What each memo is linked to. target_id = '__project__' for project memos.
CREATE TABLE IF NOT EXISTS memo_link (
  memo_id   TEXT NOT NULL REFERENCES memo(id) ON DELETE CASCADE,
  target_id TEXT NOT NULL,
  PRIMARY KEY (memo_id, target_id)
);

CREATE TABLE IF NOT EXISTS entity_group (
  id           TEXT PRIMARY KEY,
  name         TEXT NOT NULL,
  description  TEXT,
  members_json TEXT NOT NULL               -- {codeIds, sourceIds, noteIds}
);

CREATE TABLE IF NOT EXISTS link (
  id        TEXT PRIMARY KEY,
  name      TEXT,
  direction TEXT,
  origin_id TEXT NOT NULL,
  target_id TEXT NOT NULL,
  color     TEXT
);

CREATE TABLE IF NOT EXISTS variable (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  type        TEXT NOT NULL,
  description TEXT
);

CREATE TABLE IF NOT EXISTS case_ (
  id   TEXT PRIMARY KEY,
  json TEXT NOT NULL                        -- Whole Case (members and values)
);

CREATE TABLE IF NOT EXISTS network (
  id   TEXT PRIMARY KEY,
  json TEXT NOT NULL                        -- Whole Graph (nodes with position, and edges)
);

-- Fixed number of each document (scope '') and quote (scope = its document). Rows are never deleted: see numbers.ts.
CREATE TABLE IF NOT EXISTS numbering (
  id    TEXT PRIMARY KEY,
  scope TEXT NOT NULL,
  n     INTEGER NOT NULL
);

-- Log of each change: audit trail and basis for undoing and syncing later on.
CREATE TABLE IF NOT EXISTS event_log (
  seq     INTEGER PRIMARY KEY AUTOINCREMENT,
  ts      TEXT NOT NULL,
  label   TEXT NOT NULL,
  ops_json TEXT NOT NULL
);
`
