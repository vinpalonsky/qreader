import { expect, test, type Page } from "@playwright/test";

async function check(page: Page, text: string) {
  await page.goto("./");
  await page.getByLabel("Paste a link").fill(text);
  await page.getByRole("button", { name: "Check" }).click();
}

test("explains what is wrong with a scam address", async ({ page }) => {
  await check(page, "http://paypal.com.account-check.example/verify");

  const findings = page.locator("#findings li");
  await expect(findings).toHaveCount(2);
  await expect(findings.first()).toContainText("Pretends to be PayPal");
  await expect(findings.first()).toContainText("account-check.example");
  await expect(findings.last()).toContainText("Connection isn't protected");
});

test("never calls a clean address safe", async ({ page }) => {
  await check(page, "https://example.com/");

  await expect(page.locator("#findings")).toHaveText(
    "Nothing suspicious in the address. We only checked the address, not the website itself.",
  );
});

test("doesn't judge text that isn't a link", async ({ page }) => {
  await check(page, "Table 12");

  await expect(page.locator("#kind")).toHaveText("Plain text");
  await expect(page.locator("#findings")).toHaveCount(0);
});
