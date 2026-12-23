import { expect, test, type Page } from "@playwright/test";
import { cameraState, fakeCamera } from "./fake-camera";
import { photo } from "./qr";

const status = (page: Page) => page.locator("#status");
const result = (page: Page) => page.locator("#result");
const kind = (page: Page) => page.locator("#kind");

test.beforeEach(async ({ page }) => {
  await fakeCamera(page, { codes: [] });
  await page.goto("./");
  await expect(status(page)).toHaveText("Ready to scan.");
});

test("checks a pasted link with the button", async ({ page }) => {
  await page.getByLabel("Paste a link").fill("example.com/menu");
  await page.getByRole("button", { name: "Check" }).click();

  await expect(result(page)).toHaveText("https://example.com/menu");
  await expect(kind(page)).toHaveText("Link");
});

test("checks a pasted link with Enter", async ({ page }) => {
  await page.getByLabel("Paste a link").fill("https://example.com/");
  await page.getByLabel("Paste a link").press("Enter");

  await expect(result(page)).toHaveText("https://example.com/");
});

test("asks for a link when the box is empty", async ({ page }) => {
  await page.getByRole("button", { name: "Check" }).click();

  await expect(status(page)).toHaveText("Paste a link first.");
  await expect(result(page)).toHaveText("Nothing checked yet.");
});

test("reads a photo of a QR code", async ({ page }) => {
  await page.getByLabel("Choose a photo").setInputFiles(await photo(page, ["https://example.com/poster"]));

  await expect(result(page)).toHaveText("https://example.com/poster");
  await expect(status(page)).toHaveText("QR code read.");
});

test("reads a small code in a large phone photo", async ({ page }) => {
  const large = await photo(page, ["https://example.com/poster"], { width: 6000, height: 4500 });
  await page.getByLabel("Choose a photo").setInputFiles(large);

  await expect(result(page)).toHaveText("https://example.com/poster");
});

test("reads the same photo twice", async ({ page }) => {
  const poster = await photo(page, ["https://example.com/poster"]);
  await page.getByLabel("Choose a photo").setInputFiles(poster);
  await expect(result(page)).toHaveText("https://example.com/poster");
  await page.getByLabel("Paste a link").fill("other.example");
  await page.getByRole("button", { name: "Check" }).click();
  await expect(result(page)).toHaveText("https://other.example/");
  await page.getByLabel("Choose a photo").setInputFiles(poster);

  await expect(result(page)).toHaveText("https://example.com/poster");
});

test("says when a photo has no QR code", async ({ page }) => {
  await page.getByLabel("Choose a photo").setInputFiles(await photo(page, []));

  await expect(status(page)).toHaveText("No QR code found in that photo. Try a closer, sharper one.");
});

test("asks which code to check when a photo has several", async ({ page }) => {
  await page.getByLabel("Choose a photo").setInputFiles(await photo(page, ["https://a.example/", "https://b.example/"]));

  await page.getByRole("button", { name: "https://a.example/" }).click();
  await expect(result(page)).toHaveText("https://a.example/");
});

test("says when a file isn't a picture", async ({ page }) => {
  await page
    .getByLabel("Choose a photo")
    .setInputFiles({ name: "notes.png", mimeType: "image/png", buffer: Buffer.from("not a picture") });

  await expect(status(page)).toHaveText("That file can't be opened as a picture.");
});

test("pasting a link turns the camera off", async ({ page }) => {
  await page.getByRole("button", { name: "Start" }).click();
  await expect(status(page)).toHaveText("Looking for a QR code...");
  await page.getByLabel("Paste a link").fill("example.com");
  await page.getByRole("button", { name: "Check" }).click();

  await expect(result(page)).toHaveText("https://example.com/");
  expect((await cameraState(page)).tracks).toEqual(["ended"]);
});

test("loads everything from our own site", async ({ page, baseURL }) => {
  const outside: string[] = [];
  page.on("request", (request) => {
    if (!request.url().startsWith(baseURL!) && !/^(data|blob):/.test(request.url())) outside.push(request.url());
  });
  await page.reload();
  await page.getByLabel("Choose a photo").setInputFiles(await photo(page, ["https://example.com/poster"]));
  await expect(result(page)).toHaveText("https://example.com/poster");

  expect(outside).toEqual([]);
});
