import { expect, test, type Page } from "@playwright/test";
import { cameraState, fakeCamera } from "./fake-camera";

const startButton = (page: Page) => page.getByRole("button", { name: "Scan a QR code" });
const stopButton = (page: Page) => page.getByRole("button", { name: "Stop" });
const status = (page: Page) => page.locator("#status");
const result = (page: Page) => page.locator("#result");

async function openAndStart(page: Page) {
  await page.goto("./");
  await startButton(page).click();
}

test("is ready to scan when a camera exists", async ({ page }) => {
  await fakeCamera(page);
  await page.goto("./");

  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Check it before you open it");
  await expect(startButton(page)).toBeEnabled();
  await expect(stopButton(page)).toBeHidden();
});

test("shows a scanned link and turns the camera off", async ({ page }) => {
  await fakeCamera(page, { codes: ["https://example.com/menu"] });
  await openAndStart(page);

  await expect(result(page)).toHaveText("https://example.com/menu");
  expect((await cameraState(page)).tracks).toEqual(["ended"]);
});

test("says what a code is when it isn’t a link", async ({ page }) => {
  await fakeCamera(page, { codes: ["WIFI:S:Cafe;T:WPA;P:secret;;"] });
  await openAndStart(page);

  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Wi-Fi network");
});

test("shows code content as text, never as page content", async ({ page }) => {
  const hostile = "<img src=x onerror=\"document.title='hacked'\">";
  await fakeCamera(page, { codes: [hostile] });
  await openAndStart(page);

  await expect(result(page)).toHaveText(hostile);
  await expect(page.locator("img")).toHaveCount(0);
  await expect(page).not.toHaveTitle("hacked");
});

test("asks which code to check when several are in view", async ({ page }) => {
  await fakeCamera(page, { codes: ["https://a.example/", "https://b.example/"] });
  await openAndStart(page);

  await expect(page.getByText("Which one do you want to check?")).toBeVisible();
  await page.getByRole("button", { name: "https://b.example/" }).click();
  await expect(result(page)).toHaveText("https://b.example/");
  await expect(page.getByText("Which one do you want to check?")).toBeHidden();
});

test("says it is looking while no code is in view", async ({ page }) => {
  await fakeCamera(page, { codes: [] });
  await openAndStart(page);

  await expect(status(page)).toHaveText("Looking for a QR code…");
});

test("keeps looking, without an error, when a code can’t be read", async ({ page }) => {
  await fakeCamera(page, { damaged: true });
  await openAndStart(page);

  await expect(status(page)).toHaveText("Looking for a QR code…");
  await page.waitForTimeout(1500);
  await expect(status(page)).toHaveText("Looking for a QR code…");
  await expect(stopButton(page)).toBeEnabled();
});

test("reads the same code again", async ({ page }) => {
  await fakeCamera(page);
  await openAndStart(page);
  await expect(result(page)).toHaveText("https://example.com/hello");
  await page.getByRole("button", { name: "Check another" }).click();
  await startButton(page).click();

  await expect(result(page)).toHaveText("https://example.com/hello");
  expect((await cameraState(page)).tracks).toEqual(["ended", "ended"]);
});

test("Stop turns the camera off", async ({ page }) => {
  await fakeCamera(page, { codes: [] });
  await openAndStart(page);
  await expect(status(page)).toHaveText("Looking for a QR code…");
  await stopButton(page).click();

  await expect(status(page)).toHaveText("Stopped.");
  await expect(startButton(page)).toBeEnabled();
  expect((await cameraState(page)).tracks).toEqual(["ended"]);
});

test("Stop works while the camera is still starting", async ({ page }) => {
  await fakeCamera(page, { startDelay: 600 });
  await openAndStart(page);
  await stopButton(page).click();
  await expect(status(page)).toHaveText("Stopped.");

  await expect.poll(async () => (await cameraState(page)).tracks).toEqual(["ended"]);
  await expect(status(page)).toHaveText("Stopped.");
  await expect(result(page)).toHaveCount(0);
});

test("leaving the page turns the camera off", async ({ page }) => {
  await fakeCamera(page, { codes: [] });
  await openAndStart(page);
  await expect(status(page)).toHaveText("Looking for a QR code…");
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pagehide")));

  expect((await cameraState(page)).tracks).toEqual(["ended"]);
});

test("says when the camera turns off by itself", async ({ page }) => {
  await fakeCamera(page, { codes: [] });
  await openAndStart(page);
  await expect(status(page)).toHaveText("Looking for a QR code…");
  await page.evaluate(() => {
    const fake = (window as unknown as { fakeCamera: { tracks: MediaStreamTrack[] } }).fakeCamera;
    fake.tracks[0]!.dispatchEvent(new Event("ended"));
  });

  await expect(status(page)).toHaveText("The camera turned off. Scan again to continue.");
  await expect(startButton(page)).toBeEnabled();
});

test("chooses the rear camera", async ({ page }) => {
  await fakeCamera(page, {
    cameras: [
      { deviceId: "front", label: "Front camera" },
      { deviceId: "rear", label: "Back camera" },
    ],
  });
  await page.goto("./");
  await expect(page.getByLabel("Camera", { exact: true })).toHaveValue("rear");
  await startButton(page).click();
  await expect(result(page)).toBeVisible();

  expect((await cameraState(page)).requests).toEqual([{ video: { deviceId: { exact: "rear" } } }]);
});

test("tries another way when the chosen camera can’t start", async ({ page }) => {
  await fakeCamera(page, { failures: ["OverconstrainedError"] });
  await openAndStart(page);

  await expect(result(page)).toBeVisible();
  expect((await cameraState(page)).requests).toEqual([
    { video: { deviceId: { exact: "cam-1" } } },
    { video: { facingMode: { ideal: "environment" } } },
  ]);
});

for (const [failure, message, attempts] of [
  ["NotAllowedError", "Camera access is blocked. Allow it in your browser settings, or choose a photo.", 1],
  ["NotReadableError", "Another app is using the camera. Close it and try again.", 1],
  ["NotFoundError", "No camera found. Paste a link or choose a photo.", 3],
  ["AbortError", "The camera couldn’t start. Try again, or choose a photo.", 3],
] as const) {
  test(`explains ${failure} and allows another try`, async ({ page }) => {
    await fakeCamera(page, { failures: [failure], alwaysFail: true });
    await openAndStart(page);

    await expect(status(page)).toHaveText(message);
    await expect(startButton(page)).toBeEnabled();
    expect((await cameraState(page)).requests).toHaveLength(attempts);
  });
}

test("explains when the QR reader doesn’t load", async ({ page }) => {
  await page.route("**/*.wasm", (route) => route.abort());
  await fakeCamera(page);
  await openAndStart(page);

  await expect(status(page)).toHaveText("The QR reader didn’t load. Check your connection and reload the page.");
  expect((await cameraState(page)).tracks).toEqual(["ended"]);
});

test("says when there is no camera", async ({ page }) => {
  await fakeCamera(page, { cameras: [] });
  await page.goto("./");

  await expect(status(page)).toHaveText("No camera found. Paste a link or choose a photo.");
  await expect(startButton(page)).toBeDisabled();
});

test("switches camera while scanning", async ({ page }) => {
  await fakeCamera(page, {
    codes: [],
    cameras: [
      { deviceId: "front", label: "Front camera" },
      { deviceId: "rear", label: "Back camera" },
    ],
  });
  await openAndStart(page);
  await expect(status(page)).toHaveText("Looking for a QR code…");
  await page.getByLabel("Camera", { exact: true }).selectOption("front");

  await expect.poll(async () => (await cameraState(page)).tracks).toEqual(["ended", "live"]);
  expect((await cameraState(page)).requests[1]).toEqual({ video: { deviceId: { exact: "front" } } });
});

const lightButton = (page: Page) => page.getByRole("button", { name: /flashlight/ });

test("turns the flashlight on and off", async ({ page }) => {
  await fakeCamera(page, { codes: [], flashlight: "works" });
  await page.goto("./");
  await expect(lightButton(page)).toHaveCount(0);
  await startButton(page).click();

  await page.getByRole("button", { name: "Turn on flashlight" }).click();
  await expect(page.getByRole("button", { name: "Turn off flashlight" })).toBeFocused();
  if (process.env.SHOTS) {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: `${process.env.SHOTS}/flashlight.png` });
  }
  await page.getByRole("button", { name: "Turn off flashlight" }).click();
  await expect(page.getByRole("button", { name: "Turn on flashlight" })).toBeVisible();
  expect((await cameraState(page)).lights).toEqual([true, false]);
  expect((await cameraState(page)).tracks).toEqual(["live"]);

  // Turning the camera off also turns its light off, so the next scan starts dark.
  await lightButton(page).click();
  await stopButton(page).click();
  await expect(lightButton(page)).toHaveCount(0);
  await startButton(page).click();
  await expect(page.getByRole("button", { name: "Turn on flashlight" })).toBeVisible();
});

test("offers no flashlight when the camera has none", async ({ page }) => {
  await fakeCamera(page, { codes: [] });
  await openAndStart(page);
  await expect(status(page)).toHaveText("Looking for a QR code…");
  await expect(lightButton(page)).toHaveCount(0);
});

test("keeps scanning when the flashlight refuses", async ({ page }) => {
  await fakeCamera(page, { codes: [], flashlight: "refuses" });
  await openAndStart(page);
  await lightButton(page).click();
  await expect(status(page)).toHaveText("The flashlight didn’t work. Still looking for a QR code…");
  await expect(lightButton(page)).toHaveCount(0);
  await expect(stopButton(page)).toBeVisible();
  expect((await cameraState(page)).tracks).toEqual(["live"]);
});

test("copies the camera details", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await fakeCamera(page);
  await page.goto("./");
  await page.getByText("Camera trouble?").click();
  await page.getByRole("button", { name: "Copy details" }).click();

  await expect(page.getByRole("button", { name: "Copied" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("Cameras detected - 1");
});
