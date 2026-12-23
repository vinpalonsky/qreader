import { expect, test } from "@playwright/test";
import { fakeCamera } from "./fake-camera";
import { photo } from "./qr";

const OUTSIDE = "https://outside.example";

test("the browser stops the page from contacting other sites", async ({ page, context }) => {
  // These would all succeed if the browser let them through.
  const reached: string[] = [];
  await context.route(`${OUTSIDE}/**`, (route) => {
    reached.push(new URL(route.request().url()).pathname);
    return route.fulfill({ body: "", headers: { "access-control-allow-origin": "*" } });
  });
  await page.goto("./");

  const blocked = await page.evaluate(async (outside) => {
    const blocked: string[] = [];
    document.addEventListener("securitypolicyviolation", (event) => blocked.push(event.effectiveDirective));
    const add = (tag: string, properties: object) =>
      document.body.append(Object.assign(document.createElement(tag), properties));

    await fetch(`${outside}/fetch`).catch(() => {});
    navigator.sendBeacon(`${outside}/beacon`, "link");
    add("img", { src: `${outside}/image` });
    add("script", { src: `${outside}/script` });
    add("iframe", { src: `${outside}/frame` });
    add("link", { rel: "stylesheet", href: `${outside}/style` });
    add("script", { textContent: "window.injected = true" });
    add("iframe", { name: "answer" });
    const form = Object.assign(document.createElement("form"), { action: `${outside}/form`, target: "answer" });
    document.body.append(form);
    form.submit();
    await new Promise((done) => setTimeout(done, 500));
    return blocked;
  }, OUTSIDE);

  expect(reached).toEqual([]);
  expect(await page.evaluate(() => "injected" in window)).toBe(false);
  expect(new Set(blocked)).toEqual(
    new Set(["connect-src", "img-src", "script-src-elem", "frame-src", "style-src-elem", "form-action"]),
  );
});

test("checking leaves no trace of what was checked", async ({ page, context, baseURL }) => {
  const requests: string[] = [];
  const messages: string[] = [];
  page.on("request", (request) => requests.push(request.url()));
  page.on("console", (message) => messages.push(message.text()));
  page.on("pageerror", (error) => messages.push(error.message));
  await fakeCamera(page, { codes: ["https://private.example/scanned"] });
  await page.goto("./");

  const again = page.getByRole("button", { name: "Check another" });
  await page.getByRole("button", { name: "Scan a QR code" }).click();
  await expect(page.locator("#result")).toHaveText("https://private.example/scanned");
  await again.click();
  await page.getByLabel("Choose a photo").setInputFiles(await photo(page, ["https://private.example/photo"]));
  await expect(page.locator("#result")).toHaveText("https://private.example/photo");
  await again.click();
  await page.getByLabel("Paste a link").fill("https://private.example/pasted");
  await page.getByRole("button", { name: "Check", exact: true }).click();
  await expect(page.locator("#result")).toHaveText("https://private.example/pasted");
  await again.click();

  const outside = requests.filter((url) => !url.startsWith(baseURL!) && !/^(data|blob):/.test(url));
  expect(outside).toEqual([]);
  expect(messages).toEqual([]);
  expect(await page.locator("details pre").textContent()).not.toContain("private");
  expect(await context.cookies()).toEqual([]);
  expect(
    await page.evaluate(async () => ({
      local: localStorage.length,
      session: sessionStorage.length,
      databases: (await indexedDB.databases()).length,
      caches: (await caches.keys()).length,
      history: JSON.stringify(history.state ?? "").includes("private"),
    })),
  ).toEqual({ local: 0, session: 0, databases: 0, caches: 0, history: false });
});

test("explains what happens to links, photos and the camera", async ({ page }) => {
  await page.goto("./");
  await expect(page.getByText("We don’t open the link or send it anywhere.")).toBeVisible();
  await page.getByText("Your privacy").click();

  await expect(page.getByText("We never send or save them.")).toBeVisible();
  await expect(page.getByText("The camera is on only while you scan.")).toBeVisible();
  await expect(page.getByText("No cookies, ads or tracking.")).toBeVisible();
  await expect(page.getByText("GitHub hosts this page")).toBeVisible();
});
