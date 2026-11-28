CREATE TABLE `analysis_jobs` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`status` text DEFAULT 'queued' NOT NULL,
	`phase` text DEFAULT 'queued' NOT NULL,
	`progress` real DEFAULT 0 NOT NULL,
	`message` text DEFAULT 'Queued' NOT NULL,
	`pages_discovered` integer DEFAULT 0 NOT NULL,
	`pages_analyzed` integer DEFAULT 0 NOT NULL,
	`pages_failed` integer DEFAULT 0 NOT NULL,
	`pages_skipped` integer DEFAULT 0 NOT NULL,
	`error` text,
	`options_json` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`started_at` integer,
	`finished_at` integer,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_jobs_project` ON `analysis_jobs` (`project_id`);--> statement-breakpoint
CREATE INDEX `idx_jobs_status` ON `analysis_jobs` (`status`);--> statement-breakpoint
CREATE TABLE `app_settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `assets` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`page_id` text,
	`url` text NOT NULL,
	`asset_type` text NOT NULL,
	`format` text,
	`width` integer,
	`height` integer,
	`file_size` integer,
	`local_path` text,
	`download_status` text DEFAULT 'pending' NOT NULL,
	`sha256` text,
	`section` text,
	`alt` text,
	`license_note` text,
	`error` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`page_id`) REFERENCES `pages`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_assets_project` ON `assets` (`project_id`);--> statement-breakpoint
CREATE INDEX `idx_assets_page` ON `assets` (`page_id`);--> statement-breakpoint
CREATE INDEX `idx_assets_type` ON `assets` (`project_id`,`asset_type`);--> statement-breakpoint
CREATE TABLE `components` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`type` text NOT NULL,
	`name` text NOT NULL,
	`source` text DEFAULT 'measured' NOT NULL,
	`occurrences` integer DEFAULT 1 NOT NULL,
	`page_count` integer DEFAULT 1 NOT NULL,
	`signature` text NOT NULL,
	`selector_sample` text,
	`html_sample` text,
	`styles_json` text,
	`interpretation` text,
	`confidence` text DEFAULT 'deterministic' NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_components_project` ON `components` (`project_id`);--> statement-breakpoint
CREATE INDEX `idx_components_type` ON `components` (`project_id`,`type`);--> statement-breakpoint
CREATE TABLE `design_tokens` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`category` text NOT NULL,
	`name` text NOT NULL,
	`value` text NOT NULL,
	`count` integer DEFAULT 1 NOT NULL,
	`source` text DEFAULT 'measured' NOT NULL,
	`evidence_json` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_tokens_project` ON `design_tokens` (`project_id`);--> statement-breakpoint
CREATE INDEX `idx_tokens_category` ON `design_tokens` (`project_id`,`category`);--> statement-breakpoint
CREATE TABLE `exports` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`format` text DEFAULT 'zip' NOT NULL,
	`status` text DEFAULT 'ready' NOT NULL,
	`path` text,
	`file_size` integer,
	`error` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_exports_project` ON `exports` (`project_id`);--> statement-breakpoint
CREATE TABLE `interactions` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`page_id` text,
	`type` text NOT NULL,
	`selector` text,
	`label` text,
	`description` text,
	`evidence_json` text,
	`viewport` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`page_id`) REFERENCES `pages`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_interactions_project` ON `interactions` (`project_id`);--> statement-breakpoint
CREATE INDEX `idx_interactions_type` ON `interactions` (`project_id`,`type`);--> statement-breakpoint
CREATE TABLE `job_events` (
	`id` text PRIMARY KEY NOT NULL,
	`job_id` text NOT NULL,
	`level` text DEFAULT 'info' NOT NULL,
	`message` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`job_id`) REFERENCES `analysis_jobs`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_job_events_job` ON `job_events` (`job_id`);--> statement-breakpoint
CREATE TABLE `page_snapshots` (
	`id` text PRIMARY KEY NOT NULL,
	`page_id` text NOT NULL,
	`viewport` text NOT NULL,
	`screenshot_path` text,
	`rendered_html_path` text,
	`evidence_json` text NOT NULL,
	`ai_interpretation` text,
	`ai_model` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`page_id`) REFERENCES `pages`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_snapshots_page_viewport` ON `page_snapshots` (`page_id`,`viewport`);--> statement-breakpoint
CREATE INDEX `idx_snapshots_page` ON `page_snapshots` (`page_id`);--> statement-breakpoint
CREATE TABLE `pages` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`url` text NOT NULL,
	`normalized_url` text NOT NULL,
	`path` text NOT NULL,
	`depth` integer DEFAULT 0 NOT NULL,
	`title` text,
	`description` text,
	`category` text DEFAULT 'other' NOT NULL,
	`status` text DEFAULT 'discovered' NOT NULL,
	`http_status` integer,
	`canonical_url` text,
	`content_hash` text,
	`duplicate_of` text,
	`error` text,
	`discovered_from` text,
	`responsive_json` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`analyzed_at` integer,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_pages_project_url` ON `pages` (`project_id`,`normalized_url`);--> statement-breakpoint
CREATE INDEX `idx_pages_project` ON `pages` (`project_id`);--> statement-breakpoint
CREATE INDEX `idx_pages_status` ON `pages` (`project_id`,`status`);--> statement-breakpoint
CREATE TABLE `projects` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`url` text NOT NULL,
	`origin` text NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`settings_json` text NOT NULL,
	`ai_status` text,
	`ai_summary` text,
	`ai_model` text,
	`ai_at` integer,
	`client_ip` text,
	`expires_at` integer,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_projects_created` ON `projects` (`created_at`);