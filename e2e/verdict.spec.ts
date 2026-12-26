import { expect, test, type Page } from "@playwright/test";
import { fakeCamera } from "./fake-camera";

async function check(page: Page, text: string) {
  await page.goto("./");
  await page.getByLabel("Paste a link").fill(text);
  await page.getByRole("button", { name: "Check" }).click();
}

const sign = (page: Page, kind: string) => page.locator(`header [data-sign="${kind}"]`);

test("calls a scam address dangerous, says why, and offers no way to open it", async ({ page }) => {
  await check(page, "http://paypal.com.account-check.example/verify");

  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Dangerous");
  await expect(page.getByText("Don’t open this link.")).toBeVisible();
  await expect(sign(page, "dangerous")).toBeVisible();
  await expect(page.locator("#result")).toHaveText("http://paypal.com.account-check.example/verify");
  await expect(page.locator("#result mark")).toHaveText("account-check.example");
  await expect(page.getByText("This goes to account-check.example")).toBeVisible();

  const findings = page.locator("#findings li");
  await expect(findings.nth(0)).toContainText("Pretends to be PayPal");
  await expect(findings.nth(1)).toContainText("Connection isn’t protected");
  await expect(page.getByRole("link", { name: "Open link" })).toHaveCount(0);
});

test("calls a short link suspicious and offers no way to open it", async ({ page }) => {
  await check(page, "https://bit.ly/x");

  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Suspicious");
  await expect(sign(page, "suspicious")).toBeVisible();
  await expect(page.getByRole("link", { name: "Open link" })).toHaveCount(0);
});

test("never calls a clean address safe", async ({ page }) => {
  await check(page, "https://example.com/");

  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Nothing suspicious in the address");
  // The green sign is kept for links whose website was checked too.
  await expect(sign(page, "info")).toBeVisible();
  await expect(sign(page, "clear")).toHaveCount(0);
  await expect(page.locator("#findings")).toContainText("Website not checked");
});

test("opens a clean link in a new tab without telling the site where it came from", async ({ page }) => {
  await check(page, "https://example.com/menu");

  const link = page.getByRole("link", { name: "Open link" });
  await expect(link).toHaveAttribute("href", "https://example.com/menu");
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(link).toHaveAttribute("rel", "noopener noreferrer");
});

test("never offers to open code", async ({ page }) => {
  await check(page, "javascript:alert(document.domain)");

  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Dangerous");
  await expect(page.locator('a[href^="javascript"]')).toHaveCount(0);
});

test("says it can’t judge text that isn’t a link", async ({ page }) => {
  await check(page, "Table 12");

  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Plain text");
  await expect(page.locator("#result")).toHaveText("Table 12");
  await expect(page.locator("#findings")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Open link" })).toHaveCount(0);
});

test("starts over with 'Check another'", async ({ page }) => {
  await fakeCamera(page);
  await check(page, "https://example.com/");
  await page.getByRole("button", { name: "Check another" }).click();

  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Check it before you open it");
  await expect(page.getByLabel("Paste a link")).toHaveValue("");
  await expect(page.getByRole("button", { name: "Scan a QR code" })).toBeFocused();
});

test("without a camera, 'Check another' continues at the paste box", async ({ page }) => {
  await fakeCamera(page, { cameras: [] });
  await check(page, "https://example.com/");
  await page.getByRole("button", { name: "Check another" }).click();

  await expect(page.getByLabel("Paste a link")).toBeFocused();
});

test("the browser’s Back button returns to the start, and the link stays out of the address bar", async ({ page }) => {
  await page.goto("./");
  const home = page.url();
  await page.getByLabel("Paste a link").fill("https://example.com/private");
  await page.getByRole("button", { name: "Check" }).click();
  await expect(page.locator("#result")).toBeVisible();
  expect(page.url()).toBe(home);
  await page.goBack();

  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Check it before you open it");
});

test("works with the keyboard and announces the verdict", async ({ page }) => {
  await fakeCamera(page);
  await page.goto("./");
  await page.getByLabel("Paste a link").focus();
  await page.keyboard.type("paypa1.com");
  await page.keyboard.press("Enter");

  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Copy link" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Check another" })).toBeFocused();
});

for (const scheme of ["light", "dark"] as const) {
  test(`a very long address fits a small phone (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize({ width: 320, height: 640 });
    await check(page, `https://${"long-name-".repeat(5)}x.example/${"a".repeat(600)}`);

    await expect(page.locator("#result")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  });
}

test("the phone's status bar matches the sign", async ({ page }) => {
  const bar = page.locator('meta[name="theme-color"]');
  await page.goto("./");
  await expect(bar).toHaveAttribute("content", "#0a4da6");
  await check(page, "https://bit.ly/x");
  await expect(bar).toHaveAttribute("content", "#ffc20e");
  await page.getByRole("button", { name: "Check another" }).click();
  await expect(bar).toHaveAttribute("content", "#0a4da6");
});

test("copies a link without opening it", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const copied = () => page.evaluate(() => navigator.clipboard.readText());
  // Exactly the address that was checked, even when it was typed another way.
  await check(page, "  BIT.ly/x ");
  await page.getByRole("button", { name: "Copy link" }).click({ timeout: 3000 });
  await expect(page.getByRole("button", { name: "Copied" })).toBeVisible();
  expect(await copied()).toBe("https://bit.ly/x");
  expect(context.pages()).toHaveLength(1);

  await check(page, "Table 12");
  await page.getByRole("button", { name: "Copy text" }).click({ timeout: 3000 });
  await expect(page.getByRole("button", { name: "Copied" })).toBeVisible();
  expect(await copied()).toBe("Table 12");
});

test("says so when it can't copy", async ({ page }) => {
  await page.addInitScript(() => {
    navigator.clipboard.writeText = () => Promise.reject(new Error("blocked"));
  });
  await check(page, "https://bit.ly/x");
  await page.getByRole("button", { name: "Copy link" }).click({ timeout: 3000 });
  await expect(page.getByRole("button", { name: "Couldn’t copy. Select the text instead." })).toBeVisible();
});
