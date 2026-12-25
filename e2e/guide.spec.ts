import { expect, test, type Page } from "@playwright/test";

async function check(page: Page, text: string) {
  await page.goto("./");
  await page.getByLabel("Paste a link").fill(text);
  await page.getByRole("button", { name: "Check", exact: true }).click();
}
const guide = (page: Page) => page.getByRole("dialog", { name: "What happened?" });
const isOpen = (page: Page, situation: string) =>
  guide(page).locator("details", { hasText: situation }).evaluate((details: HTMLDetailsElement) => details.open);

test("helps someone who already opened a bad link", async ({ page }) => {
  await page.goto("./");
  await page.getByRole("button", { name: "Already opened a bad link?" }).click();
  await expect(guide(page)).toBeVisible();
  await expect(guide(page).locator("details[open]")).toHaveCount(0);

  await guide(page).getByText("I typed a password").click();
  await expect(guide(page).getByText("Change it now.")).toBeVisible();
  if (process.env.SHOTS) {
    for (const [size, width, height] of [["phone", 390, 844], ["wide", 1280, 800]] as const) {
      for (const colorScheme of ["light", "dark"] as const) {
        await page.setViewportSize({ width, height });
        await page.emulateMedia({ colorScheme });
        await page.screenshot({ path: `${process.env.SHOTS}/guide-${size}-${colorScheme}.png` });
      }
    }
  }

  // One at a time, so the steps don't get mixed up.
  await guide(page).getByText("I entered card or bank details").click();
  await expect(guide(page).getByText("Call your bank now.")).toBeVisible();
  await expect(guide(page).getByText("Change it now.")).toBeHidden();
});

test("closes with its button or Escape, and returns to the same place", async ({ page }) => {
  await check(page, "https://bit.ly/x");
  const opener = page.getByRole("button", { name: "I already opened it" });
  await opener.click();
  await guide(page).getByRole("button", { name: "Close" }).click();
  await expect(guide(page)).toBeHidden();
  await expect(opener).toBeFocused();

  await opener.click();
  await page.keyboard.press("Escape");
  await expect(guide(page)).toBeHidden();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Suspicious");
});

for (const [code, situation] of [
  ["sgnl://linkdevice?uuid=x", "I linked a device to my chats"],
  ["tel:**21*+15550100%23", "I called a code with * or #"],
  ["upi://pay?pa=shop@bank", "I sent money"],
] as const) {
  test(`starts with the right steps for ${code}`, async ({ page }) => {
    await check(page, code);
    await page.getByRole("button", { name: "I already used it" }).click();
    expect(await isOpen(page, situation)).toBe(true);
    await expect(guide(page).locator("details[open]")).toHaveCount(1);
  });
}

test("isn’t offered for a link without warnings", async ({ page }) => {
  await check(page, "https://example.com/");
  await expect(page.getByRole("button", { name: "Check another" })).toBeVisible();
  await expect(page.getByRole("button", { name: "I already opened it" })).toHaveCount(0);
});

test("fits a small phone", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("./");
  await page.getByRole("button", { name: "Already opened a bad link?" }).click();
  await guide(page).getByText("I downloaded or installed something").click();
  await guide(page).getByRole("link", { name: "FTC" }).scrollIntoViewIfNeeded();
  await expect(guide(page).getByRole("button", { name: "Close" })).toBeInViewport({ ratio: 1 });
  expect(await guide(page).evaluate((dialog) => dialog.scrollWidth - dialog.clientWidth)).toBe(0);
});
