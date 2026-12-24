import { expect } from "@playwright/test";
import { test } from "./lab";

const FAKE_LOGIN = `<!doctype html><title>Log in to PayPal</title><meta name="viewport" content="width=device-width">
<body style="font:18px sans-serif;margin:0;padding:48px 24px;text-align:center"><h1 style="color:#003087">PayPal</h1>
<p>Your account is limited. Log in to restore it.</p>
<form><input placeholder="Email" style="width:100%;padding:14px;margin:8px 0;box-sizing:border-box"><input type="password" placeholder="Password" style="width:100%;padding:14px;margin:8px 0;box-sizing:border-box">
<button style="width:100%;padding:14px;background:#0070ba;color:#fff;border:0;border-radius:24px">Log in</button></form>`;

test("shows a fake login page that a real remote browser visited", async ({ page, lab }) => {
  lab.pages["city-events.org/"] = `<script>location = "/login"</script>`;
  lab.pages["city-events.org/login"] = FAKE_LOGIN;
  await page.route("**/api/*", async (route) => {
    const { url } = route.request().postDataJSON() as { url: string };
    const answers: Record<string, () => object | Promise<object>> = {
      check: () => ({ ending: "arrived", status: 200, steps: [url] }),
      age: () => ({ registered: "2001-01-13" }),
      threats: () => ({ google: [], urlhaus: "clear" }),
      look: () => lab.visit(url),
    };
    await route.fulfill({ json: await answers[route.request().url().split("/").pop()!]!() });
  });

  await page.goto("./");
  await page.getByLabel("Paste a link").fill("http://city-events.org/");
  await page.getByRole("button", { name: "Check", exact: true }).click();
  await page.getByRole("button", { name: "Look inside safely" }).click();

  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Suspicious");
  await expect(page.locator("#findings")).toContainText("Uses the name PayPal");
  const picture = page.getByRole("img", { name: /city-events\.org/ });
  await expect(picture).toBeVisible();
  expect(await picture.evaluate((image: HTMLImageElement) => image.decode().then(() => image.naturalWidth))).toBeGreaterThan(300);

  // On a wide screen the picture makes the page long. The verdict must stay in view all the way.
  await page.setViewportSize({ width: 1024, height: 768 });
  for (const end of [0, 1e6]) {
    await page.evaluate((y) => scrollTo(0, y), end);
    await expect(page.getByRole("heading", { level: 1 })).toBeInViewport({ ratio: 1 });
    await expect(page.locator(".board .sign")).toBeInViewport({ ratio: 1 });
  }
  if (process.env.SHOTS) {
    for (const [name, width, height] of [["phone", 390, 844], ["wide", 1280, 800]] as const) {
      for (const colorScheme of ["light", "dark"] as const) {
        await page.setViewportSize({ width, height });
        await page.emulateMedia({ colorScheme });
        await page.screenshot({ path: `${process.env.SHOTS}/${name}-${colorScheme}.png`, fullPage: true });
      }
    }
  }
});
