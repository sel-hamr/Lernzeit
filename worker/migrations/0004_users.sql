-- Users with roles replace the one owner (see docs/adr/0001-shared-library-per-user-progress.md).
-- The owner becomes the first Admin with the same id, email and password, and `password_set_at`
-- takes its `created_at`, so every signed-in browser and device, and every MCP grant (which
-- remembers that time), keeps working. Records stay keyed by the same id.
CREATE TABLE users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL CHECK (role IN ('admin', 'normal')),
  pass_hash TEXT NOT NULL,
  pass_salt TEXT NOT NULL,
  iterations INTEGER NOT NULL,
  -- When the password was last set, in ms. A new value signs the User's MCP grants out.
  password_set_at INTEGER NOT NULL
);
INSERT INTO users (id, email, role, pass_hash, pass_salt, iterations, password_set_at)
  SELECT id, email, 'admin', pass_hash, pass_salt, iterations, created_at FROM owner;
DROP TABLE owner;
ALTER TABLE auth_tokens RENAME COLUMN owner_id TO user_id;
CREATE INDEX auth_tokens_user_id ON auth_tokens (user_id);
