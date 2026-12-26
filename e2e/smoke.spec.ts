import { expect, test } from "@playwright/test";

test.describe("InvariaGate UI smoke checks", () => {
  test("renders welcome screen, sidebar scenarios explorer, and composer", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByText("Verify every agent action against ground truth")).toBeVisible();
    await expect(page.getByText("Scenarios")).toBeVisible();
    await expect(page.getByPlaceholder("Filter scenarios...")).toBeVisible();
    await expect(page.getByRole("button", { name: /Execute/i })).toBeVisible();
  });

  test("toggles dark/light theme cleanly", async ({ page }) => {
    await page.goto("/");
    const html = page.locator("html");
    const initial = await html.getAttribute("data-theme");
    await page.getByRole("button", { name: /theme/i }).first().click();
    const updated = await html.getAttribute("data-theme");
    expect(updated).not.toBe(initial);
  });

  test("opens Settings modal and switches between Providers, Policy Rules, and Data & Reset", async ({
    page
  }) => {
    await page.goto("/");
    await page.getByRole("button", { name: /Settings/i }).click();
    await expect(page.getByText("Connected Providers")).toBeVisible();
    await expect(page.getByText("API Keys & Region")).toHaveCount(0);
    await page.getByRole("button", { name: "Policy Rules" }).click();
    await expect(page.getByText("Policy-as-Code (invariants.json)")).toBeVisible();
    await page.getByRole("button", { name: "Data & Reset" }).click();
    await expect(page.getByText("Data & Local Storage")).toBeVisible();
  });
});
