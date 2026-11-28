import type { CrawlOptions } from "@/lib/analysis-options";
import type { ResponsiveDiff } from "@/types/evidence";

export interface ProjectCounts {
  pages: number;
  analyzed: number;
  failed: number;
  tokens: number;
  components: number;
  assets: number;
  interactions: number;
  exports: number;
}

export interface AnalysisJobSummary {
  id: string;
  projectId: string;
  status: string;
  phase: string;
  progress: number;
  message: string;
  pagesDiscovered: number;
  pagesAnalyzed: number;
  pagesFailed: number;
  pagesSkipped: number;
  error: string | null;
  createdAt: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  options: CrawlOptions;
}

export interface ProjectSummary {
  id: string;
  name: string;
  url: string;
  origin: string;
  status: string;
  aiStatus: string | null;
  aiModel: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  expiresAt?: string | null;
  settings: CrawlOptions;
  job: AnalysisJobSummary | null;
  counts: ProjectCounts;
}

export interface JobEvent {
  id: string;
  level: string;
  message: string;
  createdAt: string;
}

export interface StatusResponse {
  project: ProjectSummary;
  job: AnalysisJobSummary | null;
  events: JobEvent[];
  isActive: boolean;
}

export interface StatsResponse {
  stats: {
    projects: number;
    running: number;
    completed: number;
    analyzedPages: number;
    tokens: number;
    components: number;
    assets: number;
    exports: number;
  };
}

export interface TokenItem {
  id: string;
  category: string;
  name: string;
  value: string;
  count: number;
  source: string;
  evidence: unknown;
}

export interface TokenResponse {
  project: { name: string; url: string; aiStatus: string | null };
  tokens: TokenItem[];
}

export interface ComponentItem {
  id: string;
  type: string;
  name: string;
  source: string;
  occurrences: number;
  pageCount: number;
  signature: string;
  selectorSample: string | null;
  htmlSample: string | null;
  styles: unknown;
  interpretation: string | null;
  confidence: string;
}

export interface ComponentResponse {
  project: { name: string; url: string; aiStatus: string | null };
  components: ComponentItem[];
}

export interface AssetItem {
  id: string;
  url: string;
  type: string;
  format: string | null;
  width: number | null;
  height: number | null;
  fileSize: number | null;
  localPath: string | null;
  downloadStatus: string;
  sha256: string | null;
  alt: string | null;
  section: string | null;
  licenseNote: string | null;
  error: string | null;
  pageUrl: string | null;
}

export interface AssetResponse {
  project: { name: string; url: string };
  assets: AssetItem[];
}

export interface InteractionItem {
  id: string;
  type: string;
  selector: string | null;
  label: string | null;
  description: string | null;
  evidence: unknown;
  viewport: string | null;
  pageUrl: string | null;
  pageTitle: string | null;
}

export interface InteractionResponse {
  project: { name: string; url: string };
  interactions: InteractionItem[];
}

export interface PageListItem {
  id: string;
  url: string;
  path: string;
  title: string | null;
  description: string | null;
  category: string;
  status: string;
  depth: number;
  httpStatus: number | null;
  canonicalUrl: string | null;
  duplicateOf: string | null;
  error: string | null;
  discoveredFrom: string | null;
  analyzedAt: string | null;
  createdAt: string | null;
  screenshots: { desktop: string | null; mobile: string | null };
  responsive: ResponsiveDiff | null;
}

export interface PageListResponse {
  pages: PageListItem[];
}

export interface PageSnapshot {
  viewport: string;
  screenshotPath: string | null;
  renderedHtmlPath: string | null;
  aiInterpretation: string | null;
  evidence: unknown;
}

export interface PageDetailResponse {
  page: {
    id: string;
    url: string;
    path: string;
    title: string | null;
    description: string | null;
    category: string;
    status: string;
    depth: number;
    httpStatus: number | null;
    canonicalUrl: string | null;
    duplicateOf: string | null;
    error: string | null;
    analyzedAt: string | null;
    responsive: ResponsiveDiff | null;
  };
  snapshots: PageSnapshot[];
  assets: AssetItem[];
  interactions: {
    id: string;
    type: string;
    selector: string | null;
    label: string | null;
    description: string | null;
    evidence: unknown;
    viewport: string | null;
  }[];
}

export interface DocsFile {
  path: string;
  size: number;
  modified: string;
}

export interface ExportItem {
  id: string;
  format: string;
  status: string;
  fileSize: number | null;
  error: string | null;
  createdAt: string | null;
}

export interface SettingsResponse {
  settings: {
    ollamaUrl: string;
    ollamaModel: string;
    aiEnabled: boolean;
    aiSendScreenshots: boolean;
  };
}

export interface WebsiteCheckResponse {
  ok: boolean;
  status: number | null;
  finalUrl: string;
  title: string;
  description: string;
  contentType: string;
  responseTimeMs: number;
  error: string | null;
  normalizedUrl: string;
  origin: string;
}
