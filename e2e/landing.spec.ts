import { expect, test } from "@playwright/test";

test.describe("landing page", () => {
  test("renders the local-first analysis entry point", async ({ page }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));

    await page.goto("/");

    const heading = page.getByRole("heading", { level: 1 });
    await expect(heading).toBeVisible();
    await expect(heading).toHaveText(/rebuild any website/i);

    await expect(page.getByLabel("Website URL")).toBeVisible();
    await expect(page.getByRole("button", { name: /start analysis/i })).toBeVisible();

    expect(pageErrors).toEqual([]);
  });
});
