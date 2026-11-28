import { expect, test } from "@playwright/test";

test.describe("dashboard", () => {
  test("renders the workspace with the new analysis entry point", async ({ page }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));

    await page.goto("/dashboard");

    await expect(page.getByRole("heading", { name: /dashboard/i })).toBeVisible();
    await expect(page.getByRole("link", { name: /new analysis/i }).first()).toHaveAttribute(
      "href",
      /\/projects\/new/,
    );

    expect(pageErrors).toEqual([]);
  });
});
