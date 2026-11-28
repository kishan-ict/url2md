/**
 * Embedded migrations. Kept in source so production builds do not depend on
 * filesystem access to the drizzle/ directory. The SQL mirror in
 * drizzle/0000_init.sql is the canonical reference for documentation.
 */
export const MIGRATIONS: { version: number; name: string; sql: string }[] = [
  {
    version: 1,
    name: "init",
    sql: `
CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  url TEXT NOT NULL,
  origin TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',
  settings_json TEXT NOT NULL,
  ai_status TEXT,
  ai_summary TEXT,
  ai_model TEXT,
  ai_at INTEGER,
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);
CREATE INDEX IF NOT EXISTS idx_projects_created ON projects (created_at);

CREATE TABLE IF NOT EXISTS analysis_jobs (
  id TEXT PRIMARY KEY NOT NULL,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'queued',
  phase TEXT NOT NULL DEFAULT 'queued',
  progress REAL NOT NULL DEFAULT 0,
  message TEXT NOT NULL DEFAULT 'Queued',
  pages_discovered INTEGER NOT NULL DEFAULT 0,
  pages_analyzed INTEGER NOT NULL DEFAULT 0,
  pages_failed INTEGER NOT NULL DEFAULT 0,
  pages_skipped INTEGER NOT NULL DEFAULT 0,
  error TEXT,
  options_json TEXT NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  started_at INTEGER,
  finished_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_jobs_project ON analysis_jobs (project_id);
CREATE INDEX IF NOT EXISTS idx_jobs_status ON analysis_jobs (status);

CREATE TABLE IF NOT EXISTS pages (
  id TEXT PRIMARY KEY NOT NULL,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  url TEXT NOT NULL,
  normalized_url TEXT NOT NULL,
  path TEXT NOT NULL,
  depth INTEGER NOT NULL DEFAULT 0,
  title TEXT,
  description TEXT,
  category TEXT NOT NULL DEFAULT 'other',
  status TEXT NOT NULL DEFAULT 'discovered',
  http_status INTEGER,
  canonical_url TEXT,
  content_hash TEXT,
  duplicate_of TEXT,
  error TEXT,
  discovered_from TEXT,
  responsive_json TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  analyzed_at INTEGER
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_pages_project_url ON pages (project_id, normalized_url);
CREATE INDEX IF NOT EXISTS idx_pages_project ON pages (project_id);
CREATE INDEX IF NOT EXISTS idx_pages_status ON pages (project_id, status);

CREATE TABLE IF NOT EXISTS page_snapshots (
  id TEXT PRIMARY KEY NOT NULL,
  page_id TEXT NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
  viewport TEXT NOT NULL,
  screenshot_path TEXT,
  rendered_html_path TEXT,
  evidence_json TEXT NOT NULL,
  ai_interpretation TEXT,
  ai_model TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_snapshots_page_viewport ON page_snapshots (page_id, viewport);
CREATE INDEX IF NOT EXISTS idx_snapshots_page ON page_snapshots (page_id);

CREATE TABLE IF NOT EXISTS design_tokens (
  id TEXT PRIMARY KEY NOT NULL,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  name TEXT NOT NULL,
  value TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 1,
  source TEXT NOT NULL DEFAULT 'measured',
  evidence_json TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);
CREATE INDEX IF NOT EXISTS idx_tokens_project ON design_tokens (project_id);
CREATE INDEX IF NOT EXISTS idx_tokens_category ON design_tokens (project_id, category);

CREATE TABLE IF NOT EXISTS components (
  id TEXT PRIMARY KEY NOT NULL,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  name TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'measured',
  occurrences INTEGER NOT NULL DEFAULT 1,
  page_count INTEGER NOT NULL DEFAULT 1,
  signature TEXT NOT NULL,
  selector_sample TEXT,
  html_sample TEXT,
  styles_json TEXT,
  interpretation TEXT,
  confidence TEXT NOT NULL DEFAULT 'deterministic',
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);
CREATE INDEX IF NOT EXISTS idx_components_project ON components (project_id);
CREATE INDEX IF NOT EXISTS idx_components_type ON components (project_id, type);

CREATE TABLE IF NOT EXISTS assets (
  id TEXT PRIMARY KEY NOT NULL,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  page_id TEXT REFERENCES pages(id) ON DELETE SET NULL,
  url TEXT NOT NULL,
  asset_type TEXT NOT NULL,
  format TEXT,
  width INTEGER,
  height INTEGER,
  file_size INTEGER,
  local_path TEXT,
  download_status TEXT NOT NULL DEFAULT 'pending',
  sha256 TEXT,
  section TEXT,
  alt TEXT,
  license_note TEXT,
  error TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);
CREATE INDEX IF NOT EXISTS idx_assets_project ON assets (project_id);
CREATE INDEX IF NOT EXISTS idx_assets_page ON assets (page_id);
CREATE INDEX IF NOT EXISTS idx_assets_type ON assets (project_id, asset_type);

CREATE TABLE IF NOT EXISTS interactions (
  id TEXT PRIMARY KEY NOT NULL,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  page_id TEXT REFERENCES pages(id) ON DELETE SET NULL,
  type TEXT NOT NULL,
  selector TEXT,
  label TEXT,
  description TEXT,
  evidence_json TEXT,
  viewport TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);
CREATE INDEX IF NOT EXISTS idx_interactions_project ON interactions (project_id);
CREATE INDEX IF NOT EXISTS idx_interactions_type ON interactions (project_id, type);

CREATE TABLE IF NOT EXISTS exports (
  id TEXT PRIMARY KEY NOT NULL,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  format TEXT NOT NULL DEFAULT 'zip',
  status TEXT NOT NULL DEFAULT 'ready',
  path TEXT,
  file_size INTEGER,
  error TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);
CREATE INDEX IF NOT EXISTS idx_exports_project ON exports (project_id);

CREATE TABLE IF NOT EXISTS job_events (
  id TEXT PRIMARY KEY NOT NULL,
  job_id TEXT NOT NULL REFERENCES analysis_jobs(id) ON DELETE CASCADE,
  level TEXT NOT NULL DEFAULT 'info',
  message TEXT NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);
CREATE INDEX IF NOT EXISTS idx_job_events_job ON job_events (job_id);

CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT NOT NULL,
  updated_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);
`,
  },
  {
    version: 2,
    name: "0001_ip_expiry",
    sql: `
ALTER TABLE projects ADD COLUMN client_ip TEXT;
ALTER TABLE projects ADD COLUMN expires_at INTEGER;
CREATE INDEX IF NOT EXISTS idx_projects_ip ON projects (client_ip);
CREATE INDEX IF NOT EXISTS idx_projects_expires ON projects (expires_at);
`,
  },
];
