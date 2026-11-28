import { sql } from "drizzle-orm";
import { index, integer, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import type { CrawlOptions } from "../analysis-options";

const now = sql`(unixepoch() * 1000)`;

const createdAt = () =>
  integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .default(now)
    .$defaultFn(() => new Date());

const updatedAt = () =>
  integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .default(now)
    .$defaultFn(() => new Date());

export const projects = sqliteTable(
  "projects",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    url: text("url").notNull(),
    origin: text("origin").notNull(),
    status: text("status").notNull().default("draft"),
    settingsJson: text("settings_json", { mode: "json" }).$type<CrawlOptions>().notNull(),
    aiStatus: text("ai_status"),
    aiSummary: text("ai_summary"),
    aiModel: text("ai_model"),
    aiAt: integer("ai_at", { mode: "timestamp_ms" }),
    clientIp: text("client_ip"),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("idx_projects_created").on(t.createdAt)],
);

export const analysisJobs = sqliteTable(
  "analysis_jobs",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    status: text("status").notNull().default("queued"),
    phase: text("phase").notNull().default("queued"),
    progress: real("progress").notNull().default(0),
    message: text("message").notNull().default("Queued"),
    pagesDiscovered: integer("pages_discovered").notNull().default(0),
    pagesAnalyzed: integer("pages_analyzed").notNull().default(0),
    pagesFailed: integer("pages_failed").notNull().default(0),
    pagesSkipped: integer("pages_skipped").notNull().default(0),
    error: text("error"),
    optionsJson: text("options_json", { mode: "json" }).$type<CrawlOptions>().notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    startedAt: integer("started_at", { mode: "timestamp_ms" }),
    finishedAt: integer("finished_at", { mode: "timestamp_ms" }),
  },
  (t) => [
    index("idx_jobs_project").on(t.projectId),
    index("idx_jobs_status").on(t.status),
  ],
);

export const pages = sqliteTable(
  "pages",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    url: text("url").notNull(),
    normalizedUrl: text("normalized_url").notNull(),
    path: text("path").notNull(),
    depth: integer("depth").notNull().default(0),
    title: text("title"),
    description: text("description"),
    category: text("category").notNull().default("other"),
    status: text("status").notNull().default("discovered"),
    httpStatus: integer("http_status"),
    canonicalUrl: text("canonical_url"),
    contentHash: text("content_hash"),
    duplicateOf: text("duplicate_of"),
    error: text("error"),
    discoveredFrom: text("discovered_from"),
    responsiveJson: text("responsive_json", { mode: "json" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    analyzedAt: integer("analyzed_at", { mode: "timestamp_ms" }),
  },
  (t) => [
    uniqueIndex("idx_pages_project_url").on(t.projectId, t.normalizedUrl),
    index("idx_pages_project").on(t.projectId),
    index("idx_pages_status").on(t.projectId, t.status),
  ],
);

export const pageSnapshots = sqliteTable(
  "page_snapshots",
  {
    id: text("id").primaryKey(),
    pageId: text("page_id")
      .notNull()
      .references(() => pages.id, { onDelete: "cascade" }),
    viewport: text("viewport").notNull(),
    screenshotPath: text("screenshot_path"),
    renderedHtmlPath: text("rendered_html_path"),
    evidenceJson: text("evidence_json", { mode: "json" }).notNull(),
    aiInterpretation: text("ai_interpretation"),
    aiModel: text("ai_model"),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("idx_snapshots_page_viewport").on(t.pageId, t.viewport),
    index("idx_snapshots_page").on(t.pageId),
  ],
);

export const designTokens = sqliteTable(
  "design_tokens",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    category: text("category").notNull(),
    name: text("name").notNull(),
    value: text("value").notNull(),
    count: integer("count").notNull().default(1),
    source: text("source").notNull().default("measured"),
    evidenceJson: text("evidence_json", { mode: "json" }),
    createdAt: createdAt(),
  },
  (t) => [
    index("idx_tokens_project").on(t.projectId),
    index("idx_tokens_category").on(t.projectId, t.category),
  ],
);

export const components = sqliteTable(
  "components",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    name: text("name").notNull(),
    source: text("source").notNull().default("measured"),
    occurrences: integer("occurrences").notNull().default(1),
    pageCount: integer("page_count").notNull().default(1),
    signature: text("signature").notNull(),
    selectorSample: text("selector_sample"),
    htmlSample: text("html_sample"),
    stylesJson: text("styles_json", { mode: "json" }),
    interpretation: text("interpretation"),
    confidence: text("confidence").notNull().default("deterministic"),
    createdAt: createdAt(),
  },
  (t) => [
    index("idx_components_project").on(t.projectId),
    index("idx_components_type").on(t.projectId, t.type),
  ],
);

export const assets = sqliteTable(
  "assets",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    pageId: text("page_id").references(() => pages.id, { onDelete: "set null" }),
    url: text("url").notNull(),
    assetType: text("asset_type").notNull(),
    format: text("format"),
    width: integer("width"),
    height: integer("height"),
    fileSize: integer("file_size"),
    localPath: text("local_path"),
    downloadStatus: text("download_status").notNull().default("pending"),
    sha256: text("sha256"),
    section: text("section"),
    alt: text("alt"),
    licenseNote: text("license_note"),
    error: text("error"),
    createdAt: createdAt(),
  },
  (t) => [
    index("idx_assets_project").on(t.projectId),
    index("idx_assets_page").on(t.pageId),
    index("idx_assets_type").on(t.projectId, t.assetType),
  ],
);

export const interactions = sqliteTable(
  "interactions",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    pageId: text("page_id").references(() => pages.id, { onDelete: "set null" }),
    type: text("type").notNull(),
    selector: text("selector"),
    label: text("label"),
    description: text("description"),
    evidenceJson: text("evidence_json", { mode: "json" }),
    viewport: text("viewport"),
    createdAt: createdAt(),
  },
  (t) => [
    index("idx_interactions_project").on(t.projectId),
    index("idx_interactions_type").on(t.projectId, t.type),
  ],
);

export const exports = sqliteTable(
  "exports",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    format: text("format").notNull().default("zip"),
    status: text("status").notNull().default("ready"),
    path: text("path"),
    fileSize: integer("file_size"),
    error: text("error"),
    createdAt: createdAt(),
  },
  (t) => [index("idx_exports_project").on(t.projectId)],
);

export const jobEvents = sqliteTable(
  "job_events",
  {
    id: text("id").primaryKey(),
    jobId: text("job_id")
      .notNull()
      .references(() => analysisJobs.id, { onDelete: "cascade" }),
    level: text("level").notNull().default("info"),
    message: text("message").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("idx_job_events_job").on(t.jobId)],
);

export const appSettings = sqliteTable("app_settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: updatedAt(),
});

export type ProjectRow = typeof projects.$inferSelect;
export type AnalysisJobRow = typeof analysisJobs.$inferSelect;
export type PageRow = typeof pages.$inferSelect;
export type SnapshotRow = typeof pageSnapshots.$inferSelect;
export type DesignTokenRow = typeof designTokens.$inferSelect;
export type ComponentRow = typeof components.$inferSelect;
export type AssetRow = typeof assets.$inferSelect;
export type InteractionRow = typeof interactions.$inferSelect;
export type ExportRow = typeof exports.$inferSelect;
