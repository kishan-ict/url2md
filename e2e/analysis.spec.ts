import { expect, test } from "@playwright/test";

const FIXTURE_URL = "http://127.0.0.1:4321/";

test.describe("new analysis flow", () => {
  test("prefills from the landing URL and runs a full crawl to completion", async ({ page }) => {
    await page.goto(`/projects/new?url=${encodeURIComponent(FIXTURE_URL)}`, { waitUntil: "networkidle" });
    await page.waitForLoadState("networkidle");

    const urlInput = page.getByLabel("Website URL");
    await expect(urlInput).toHaveValue(/127\.0\.0.1/i, { timeout: 30_000 });

    await page.getByRole("button", { name: /start analysis/i }).click();

    await expect(page).toHaveURL(/\/projects\/[0-9a-f-]{36}\/progress/, { timeout: 30_000 });
    await expect(page.getByRole("heading", { name: "Live analysis" })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText("Completed", { exact: true }).first()).toBeVisible({ timeout: 300_000 });
  });
});
