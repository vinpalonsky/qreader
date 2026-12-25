import { expect, test, type Page } from "@playwright/test";
import { fakeCamera } from "./fake-camera";

/** Codes can have several lines, so they come from the camera and not from the one-line field. */
async function scan(page: Page, code: string) {
  await fakeCamera(page, { codes: [code] });
  await page.goto("./");
  await page.getByRole("button", { name: "Scan a QR code" }).click();
}
const title = (page: Page) => page.getByRole("heading", { level: 1 });
const sign = (page: Page, kind: string) => page.locator(`header [data-sign="${kind}"]`);
const findings = (page: Page) => page.locator("#findings li");

async function shoot(page: Page, name: string) {
  if (!process.env.SHOTS) return;
  for (const [size, width, height] of [["phone", 390, 844], ["wide", 1280, 800]] as const) {
    await page.setViewportSize({ width, height });
    await page.screenshot({ path: `${process.env.SHOTS}/${name}-${size}.png`, fullPage: true });
  }
}

test("explains a Wi-Fi code", async ({ page }) => {
  await scan(page, "WIFI:S:Cafe;;");

  await expect(title(page)).toHaveText("Wi-Fi network");
  await expect(page.getByText("Connects your device to this network.")).toBeVisible();
  await expect(sign(page, "info")).toBeVisible();
  await expect(page.getByRole("term")).toHaveText(["Network"]);
  await expect(page.getByRole("definition")).toHaveText(["Cafe"]);
  await expect(findings(page).nth(0)).toContainText("Weak or no protection");

  await expect(page.locator("#result")).toBeHidden();
  await page.getByText("Original text").click();
  await expect(page.locator("#result")).toHaveText("WIFI:S:Cafe;;");
  await shoot(page, "wifi");
});

test("warns before a payment", async ({ page }) => {
  await scan(page, "upi://pay?pa=shop@bank&pn=Tea%20Shop&am=120.00&cu=INR");

  await expect(title(page)).toHaveText("Payment request");
  await expect(page.getByText("Asks you to send money. Continue only if you trust who made this code.")).toBeVisible();
  await expect(sign(page, "suspicious")).toBeVisible();
  await expect(page.getByRole("definition")).toHaveText(["Tea Shop", "shop@bank", "120.00 INR"]);
  await shoot(page, "payment");
});

test("tells people not to use a code that links a stranger’s device", async ({ page }) => {
  await scan(page, "sgnl://linkdevice?uuid=x&pub_key=y");

  await expect(title(page)).toHaveText("Device link");
  await expect(page.getByText("Don’t use this code.")).toBeVisible();
  await expect(sign(page, "dangerous")).toBeVisible();
  await shoot(page, "device");
});

test("checks a link inside a contact, and comes back to the start", async ({ page }) => {
  await scan(page, "BEGIN:VCARD\nVERSION:3.0\nFN:Ana Lopez\nTEL:+15550100\nURL:http://paypal.com.account-check.example/\nEND:VCARD");
  await expect(title(page)).toHaveText("Contact card");
  await expect(page.getByRole("heading", { name: "Check the link inside" })).toBeVisible();
  await shoot(page, "contact");

  await page.getByRole("button", { name: "http://paypal.com.account-check.example/" }).click();
  await expect(title(page)).toHaveText("Dangerous");
  await expect(title(page)).toBeFocused();

  await page.getByRole("button", { name: "Check another" }).click();
  await expect(page.getByRole("button", { name: "Scan a QR code" })).toBeVisible();
});

test("offers each link in a text with several", async ({ page }) => {
  await scan(page, "See https://a.example/ and https://b.example/");

  await expect(page.getByRole("heading", { name: "Check the links inside" })).toBeVisible();
  await expect(page.locator(".choices button")).toHaveText(["https://a.example/", "https://b.example/"]);
});

test("shows what is inside as text, never as page content", async ({ page }) => {
  await scan(page, "WIFI:S:<img src=x onerror=\"document.title='hacked'\">;;");

  await expect(page.getByRole("definition")).toHaveText(["<img src=x onerror=\"document.title='hacked'\">"]);
  await expect(page.locator("img")).toHaveCount(0);
  await expect(page).not.toHaveTitle("hacked");
});
