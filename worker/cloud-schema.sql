CREATE TABLE IF NOT EXISTS cloud_oauth_states (
  digest TEXT PRIMARY KEY, user_id TEXT NOT NULL, session_id TEXT NOT NULL, verifier TEXT NOT NULL, expires INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS cloud_connections (
  user_id TEXT PRIMARY KEY REFERENCES auth_users(id), space_id TEXT NOT NULL, account TEXT NOT NULL, token TEXT NOT NULL, updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS cloud_folders (
  space_id TEXT NOT NULL, path TEXT NOT NULL, drive_id TEXT NOT NULL, PRIMARY KEY(space_id,path)
);
CREATE TABLE IF NOT EXISTS cloud_heads (
  space_id TEXT NOT NULL, object_key TEXT NOT NULL, revision INTEGER NOT NULL, drive_id TEXT NOT NULL,
  sha256 TEXT NOT NULL, size INTEGER NOT NULL, name TEXT NOT NULL, mime TEXT NOT NULL, modified INTEGER NOT NULL, deleted INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY(space_id,object_key)
);
CREATE TABLE IF NOT EXISTS cloud_uploads (
  space_id TEXT NOT NULL, operation TEXT NOT NULL, object_key TEXT NOT NULL, drive_id TEXT NOT NULL, parent_id TEXT NOT NULL,
  base INTEGER NOT NULL, sha256 TEXT NOT NULL, size INTEGER NOT NULL, name TEXT NOT NULL, mime TEXT NOT NULL,
  created INTEGER NOT NULL, committed INTEGER, PRIMARY KEY(space_id,operation)
);
CREATE INDEX IF NOT EXISTS cloud_upload_history ON cloud_uploads(space_id,object_key,committed);
CREATE TABLE IF NOT EXISTS cloud_upload_sessions (
  space_id TEXT NOT NULL, operation TEXT NOT NULL, encrypted_uri TEXT NOT NULL, expires INTEGER NOT NULL, PRIMARY KEY(space_id,operation)
);
