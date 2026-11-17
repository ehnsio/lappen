import { expect, test } from "@playwright/test";

test("start page loads in Swedish", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Lappen" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "sv");
});
