import http from "node:http";
import type { AddressInfo } from "node:net";
import { expect, test } from "@playwright/test";

/** These run against the exact build that gets published, with its server. */

test("tells browsers how to protect the page", async ({ request }) => {
  const headers = (await request.get("./")).headers();
  expect(headers["content-security-policy"]).toContain("default-src 'none'");
  expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(headers).toMatchObject({
    "x-frame-options": "DENY",
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
    "permissions-policy": expect.stringContaining("camera=(self)"),
    "strict-transport-security": "max-age=31536000",
  });
});

test("other sites can't show the page inside theirs", async ({ page, baseURL }) => {
  // A real website, because Chrome lets simulated ones embed nothing from this computer.
  const trap = http.createServer((request, response) => {
    const address = new URL(request.url!, "http://trap").searchParams.get("show");
    response.writeHead(200, { "content-type": "text/html" }).end(`<iframe src="${address}"></iframe>`);
  });
  await new Promise<void>((ready) => trap.listen(0, "127.0.0.1", ready));
  const embed = (address: string) => page.goto(`http://127.0.0.1:${(trap.address() as AddressInfo).port}/?show=${address}`);
  const button = page.frameLocator("iframe").getByRole("button", { name: "Scan a QR code" });
  try {
    // The version without a server sends no headers, which proves that the trap works.
    await embed("http://127.0.0.1:4173/");
    await expect(button).toBeVisible();

    const messages: string[] = [];
    page.on("console", (message) => messages.push(message.text()));
    await embed(baseURL!);
    await expect.poll(() => messages.join()).toMatch(/frame-ancestors|X-Frame-Options/i);
    await expect(button).toHaveCount(0);
  } finally {
    trap.closeAllConnections();
    trap.close();
  }
});

test("keeps files that never change, but asks for a new page every time", async ({ page, request }) => {
  await page.goto("./");
  const script = await page.locator("script[src]").first().getAttribute("src");
  expect((await request.get(script!)).headers()["cache-control"]).toBe("public, max-age=31536000, immutable");
  expect((await request.get("./")).headers()["cache-control"]).toContain("max-age=0");
});

test("the server answers next to the page", async ({ request, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  const ask = (url: string, from: string) => request.post("./api/check", { data: { url }, headers: { origin: from } });
  const refused = await ask("http://192.168.1.1/", origin);
  expect([refused.status(), await refused.json()]).toEqual([422, { error: "not-public" }]);
  expect((await ask("https://a.com/", "https://evil.com")).status()).toBe(403);
});

test("publishes neither keys nor settings", async ({ request }) => {
  for (const file of [".dev.vars", "_headers", "cloudflare.config.ts", "package.json"]) {
    expect((await request.get(`./${file}`)).status(), file).toBe(404);
  }
});

test("the old address leads to the new one", async ({ page }) => {
  const [oldAddress, newAddress] = ["https://vinpalonsky.github.io/qreader/", "https://qreader.vpalonsky.workers.dev/"];
  await page.route(oldAddress, (route) => route.fulfill({ path: "moved/index.html" }));
  await page.route(newAddress, (route) => route.fulfill({ contentType: "text/html", body: "New home" }));
  await page.goto(oldAddress);
  await expect(page).toHaveURL(newAddress);
  await expect(page.getByText("New home")).toBeVisible();
});
