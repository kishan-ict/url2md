# Database

SQLite database managed with Drizzle ORM (embedded migrations, applied automatically at
startup). Default location: `<DATA_DIR>/sitecraft.db`.

## Tables

### `projects`

| Column | Type | Notes |
| --- | --- | --- |
| `id` | text | PK |
| `name` | text | not null |
| `url` | text | not null |
| `origin` | text | not null |
| `status` | text | draft/running/completed/failed … |
| `settings_json` | json | CrawlOptions |
| `ai_status` | text | nullable |
| `ai_summary` | text | nullable |
| `ai_model` | text | nullable |
| `ai_at` | integer | nullable |

### `analysis_jobs`

| Column | Type | Notes |
| --- | --- | --- |
| `id` | text | PK |
| `project_id` | text | FK → projects.id (cascade) |
| `status` | text | queued/running/paused/cancelling/completed/failed/cancelled |
| `phase` | text | queued/discovery/analyzing/aggregating/ai/documenting/completed |
| `progress` | real | 0–100 |
| `message` | text | human-readable status |
| `pages_discovered/analyzed/failed/skipped` | integer | counters |
| `error` | text | nullable |
| `options_json` | json | CrawlOptions snapshot |
| `started_at` / `finished_at` | integer | nullable timestamps |

### `pages`

| Column | Type | Notes |
| --- | --- | --- |
| `id`, `project_id` | text | PK/FK |
| `url`, `normalized_url`, `path` | text | URL fields |
| `depth` | integer | link depth from root |
| `title`, `description` | text | nullable |
| `category` | text | home/blog/docs/etc |
| `status` | text | discovered/queued/analyzing/analyzed/failed/skipped |
| `http_status` | integer | nullable |
| `canonical_url`, `content_hash`, `duplicate_of` | text | nullable |
| `error` | text | nullable |
| `discovered_from` | text | nullable |
| `responsive_json` | json | nullable |

Unique index on `(project_id, normalized_url)`.

### `page_snapshots`

| Column | Type | Notes |
| --- | --- |
| `id`, `page_id` | text | PK/FK |
| `viewport` | text | desktop/mobile |
| `screenshot_path` | text | nullable |
| `rendered_html_path` | text | nullable |
| `evidence_json` | json | not null |
| `ai_interpretation`, `ai_model` | text | nullable |

Unique index on `(page_id, viewport)`.

### `design_tokens`

| Column | Type | Notes |
| --- | --- | --- |
| `id`, `project_id` | text | PK/FK |
| `category`, `name`, `value` | text | not null |
| `count` | integer | occurrences |
| `source` | text | measured/inferred |
| `evidence_json` | json | nullable |

### `components`

| Column | Type | Notes |
| --- | --- |
| `id`, `project_id` | text | PK/FK |
| `type`, `name`, `source` | text | not null |
| `occurrences`, `page_count` | integer | |
| `signature` | text | not null |
| `selector_sample`, `html_sample` | text | nullable |
| `styles_json` | json | nullable |
| `interpretation`, `confidence` | text | not null, default deterministic |

### `assets`

| Column | Type | Notes |
| --- | --- |
| `id`, `project_id` | text | PK/FK |
| `page_id` | text | FK → pages.id (set null) |
| `url`, `asset_type`, `format` | text | not null |
| `width`, `height`, `file_size` | integer | nullable |
| `local_path`, `download_status`, `sha256`, `section`, `alt`, `license_note`, `error` | text/… | nullable |

### `interactions`

| Column | Type | Notes |
| --- | --- |
| `id`, `project_id` | text | PK/FK |
| `page_id` | text | FK → pages.id (set null) |
| `type`, `selector`, `label`, `description` | text | |
| `evidence_json` | json | nullable |
| `viewport` | text | nullable |

### `exports`

| Column | Type | Notes |
| --- | --- |
| `id`, `project_id` | text | PK/FK |
| `format` | text | default zip |
| `status` | text | default ready |
| `path` | text | relative to project dir, e.g. `exports/<file>.zip` |
| `file_size` | integer | nullable |
| `error` | text | nullable |

### `job_events`

| Column | Type | Notes |
| --- | --- |
| `id`, `job_id` | text | PK/FK |
| `level` | text | info/warn/error |
| `message` | text | not null |

### `app_settings`

| Column | Type | Notes |
| --- | --- | --- |
| `key`, `value` | text | key/value pairs for local AI settings |

## Notes

- Migrations: `src/lib/db/migrations.ts` (embedded) plus `drizzle/` folder and SQL mirror.
- WAL mode and foreign keys enabled on connect.
- Stale running jobs are reconciled at startup.
- Tests use temporary SQLite databases (`closeDb()` helper).
