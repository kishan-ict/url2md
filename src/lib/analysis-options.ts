import { z } from "zod";

/**
 * Crawl / analysis options. Validated server-side and clamped to safe bounds.
 * Stored on the project as defaults and snapshotted onto each analysis job.
 */
export const crawlOptionsSchema = z.object({
  maxPages: z.coerce.number().int().min(1).max(200).default(25),
  maxDepth: z.coerce.number().int().min(0).max(6).default(3),
  concurrency: z.coerce.number().int().min(1).max(3).default(1),
  includePatterns: z.array(z.string().max(200)).max(20).default([]),
  excludePatterns: z.array(z.string().max(200)).max(20).default([]),
  analyzeMobile: z.boolean().default(true),
  captureScreenshots: z.boolean().default(true),
  downloadAssets: z.boolean().default(true),
  maxAssetBytes: z.coerce.number().int().min(64 * 1024).max(64 * 1024 * 1024).default(8 * 1024 * 1024),
  maxTotalAssetBytes: z.coerce
    .number()
    .int()
    .min(1024 * 1024)
    .max(1024 * 1024 * 1024)
    .default(192 * 1024 * 1024),
  respectRobots: z.boolean().default(true),
  useSitemap: z.boolean().default(true),
  requestDelayMs: z.coerce.number().int().min(0).max(10_000).default(350),
  navigationTimeoutMs: z.coerce.number().int().min(5_000).max(90_000).default(30_000),
  maxScreenshotHeight: z.coerce.number().int().min(1200).max(20_000).default(8_000),
  useAi: z.boolean().default(true),
  sameOriginOnly: z.boolean().default(true),
});

export type CrawlOptions = z.infer<typeof crawlOptionsSchema>;

export const defaultCrawlOptions: CrawlOptions = crawlOptionsSchema.parse({});

export function parseCrawlOptions(input: unknown): CrawlOptions {
  const parsed = crawlOptionsSchema.safeParse(input ?? {});
  if (!parsed.success) {
    throw new Error(
      "Invalid analysis options: " +
        parsed.error.issues.map((i) => `${i.path.join(".") || "options"}: ${i.message}`).join("; "),
    );
  }
  return parsed.data;
}

export const createProjectSchema = z.object({
  url: z.string().trim().min(1, "A URL is required").max(2048),
  name: z.string().trim().max(120).optional(),
  options: crawlOptionsSchema.partial().optional(),
});
