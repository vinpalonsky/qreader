import { expect, test } from "@playwright/test";
import { cameraState, fakeCamera } from "./fake-camera";

const start = "Start";
const stop = "Stop";

test("is ready to scan when a camera exists", async ({ page }) => {
  await fakeCamera(page);
  await page.goto("./");

  await expect(page.getByText("Ready to scan.")).toBeVisible();
  await expect(page.getByText("No scan yet.")).toBeVisible();
  await expect(page.getByRole("button", { name: start })).toBeEnabled();
  await expect(page.getByRole("button", { name: stop })).toBeDisabled();
});

test("shows the text of a scanned code", async ({ page }) => {
  await fakeCamera(page, { text: "https://example.com/menu" });
  await page.goto("./");
  await page.getByRole("button", { name: start }).click();

  await expect(page.locator("#result")).toHaveText("https://example.com/menu");
  await expect(page.locator("#status")).toHaveText("QR detected.");
  await expect(page.getByRole("button", { name: start })).toBeDisabled();
  await expect(page.getByRole("button", { name: stop })).toBeEnabled();
});

test("shows code content as text, never as page content", async ({ page }) => {
  const hostile = "<img src=x onerror=\"document.title='hacked'\">";
  await fakeCamera(page, { text: hostile });
  await page.goto("./");
  await page.getByRole("button", { name: start }).click();

  await expect(page.locator("#result")).toHaveText(hostile);
  await expect(page.locator("#result img")).toHaveCount(0);
  await expect(page).not.toHaveTitle("hacked");
});

test("Stop turns the camera off", async ({ page }) => {
  await fakeCamera(page);
  await page.goto("./");
  await page.getByRole("button", { name: start }).click();
  await expect(page.locator("#status")).toHaveText("QR detected.");
  await page.getByRole("button", { name: stop }).click();

  await expect(page.locator("#status")).toHaveText("Stopped.");
  await expect(page.getByRole("button", { name: start })).toBeEnabled();
  expect((await cameraState(page)).tracks).toEqual(["ended"]);
});

test("chooses the rear camera", async ({ page }) => {
  await fakeCamera(page, {
    cameras: [
      { deviceId: "front", label: "Front camera" },
      { deviceId: "rear", label: "Back camera" },
    ],
  });
  await page.goto("./");
  await expect(page.getByLabel("Camera")).toHaveValue("rear");
  await page.getByRole("button", { name: start }).click();
  await expect(page.locator("#status")).toHaveText("QR detected.");

  expect((await cameraState(page)).requests).toEqual([{ video: { deviceId: { exact: "rear" } } }]);
});

test("tries another way when the chosen camera can't start", async ({ page }) => {
  await fakeCamera(page, { failures: ["OverconstrainedError"] });
  await page.goto("./");
  await page.getByRole("button", { name: start }).click();

  await expect(page.locator("#status")).toHaveText("QR detected.");
  expect((await cameraState(page)).requests).toEqual([
    { video: { deviceId: { exact: "cam-1" } } },
    { video: { facingMode: { ideal: "environment" } } },
  ]);
});

for (const [failure, message] of [
  ["NotAllowedError", "Camera permission denied."],
  ["NotReadableError", "Camera is already in use."],
] as const) {
  test(`explains ${failure}`, async ({ page }) => {
    await fakeCamera(page, { failures: [failure], alwaysFail: true });
    await page.goto("./");
    await page.getByRole("button", { name: start }).click();

    await expect(page.locator("#status")).toHaveText(message);
    await expect(page.getByRole("button", { name: start })).toBeEnabled();
    expect((await cameraState(page)).requests).toHaveLength(1);
  });
}

test("says when there is no camera", async ({ page }) => {
  await fakeCamera(page, { cameras: [] });
  await page.goto("./");

  await expect(page.locator("#status")).toHaveText("No cameras found.");
  await expect(page.getByRole("button", { name: start })).toBeDisabled();
});

test("copies the debug log", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await fakeCamera(page);
  await page.goto("./");
  await expect(page.locator("#status")).toHaveText("Ready to scan.");
  await page.getByRole("button", { name: "Copy" }).click();

  await expect(page.locator("#status")).toHaveText("Log copied.");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("Cameras detected - 1");
});
