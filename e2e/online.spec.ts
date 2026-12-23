import { expect, test, type Page } from "@playwright/test";

type Answer = object | "fail" | "hang";
interface Answers {
  check?: Answer;
  age?: Answer;
  threats?: Answer;
}

/** Stands in for the server. Returns what the page sent to it. */
async function server(page: Page, { check, age, threats }: Answers = {}) {
  const sent: { path: string; body: { url?: string; urls?: string[] } }[] = [];
  const answers: Record<string, Answer> = {
    check: check ?? "echo",
    age: age ?? { registered: "2001-01-13" },
    threats: threats ?? { google: [], urlhaus: "clear" },
  } as Record<string, Answer>;
  await page.route("**/api/*", async (route) => {
    const path = new URL(route.request().url()).pathname.split("/").pop()!;
    const body = route.request().postDataJSON();
    sent.push({ path, body });
    const answer = answers[path];
    if (answer === "hang") return;
    if (answer === "fail") return route.fulfill({ status: 503, body: "down" });
    if ((answer as unknown) === "echo") return route.fulfill({ json: { ending: "arrived", status: 200, steps: [body.url] } });
    return route.fulfill({ json: answer });
  });
  return sent;
}
async function check(page: Page, text: string) {
  await page.goto("./");
  await page.getByLabel("Paste a link").fill(text);
  await page.getByRole("button", { name: "Check", exact: true }).click();
}
const title = (page: Page) => page.getByRole("heading", { level: 1 });
const openLink = (page: Page) => page.getByRole("link", { name: "Open link" });
const sign = (page: Page, kind: string) => page.locator(`header [data-sign="${kind}"]`);

test("a clean link earns the green sign", async ({ page }) => {
  const sent = await server(page);
  await check(page, "https://citylibrary.org/events");

  await expect(title(page)).toHaveText("No threats found");
  await expect(sign(page, "clear")).toBeVisible();
  await expect(page.locator("#findings")).toContainText("Site is 25 years old");
  await expect(page.locator("#findings")).toContainText("Not on the threat lists");
  await expect(openLink(page)).toBeVisible();
  expect(sent.map(({ path }) => path).sort()).toEqual(["age", "check", "threats"]);
});

test("shows the first verdict at once, and waits before offering to open the link", async ({ page }) => {
  await server(page, { check: "hang" });
  await check(page, "https://citylibrary.org/");

  await expect(title(page)).toHaveText("Nothing suspicious in the address");
  await expect(page.getByText("Checking the website…").first()).toBeVisible();
  await expect(openLink(page)).toHaveCount(0);
});

test("shows where a short link really ends", async ({ page }) => {
  const sent = await server(page, { check: { ending: "arrived", status: 200, steps: ["https://bit.ly/x", "https://www.wikipedia.org/wiki/QR"] } });
  await check(page, "https://bit.ly/x");

  await expect(title(page)).toHaveText("No threats found");
  await expect(page.locator("#destination")).toHaveText("https://www.wikipedia.org/wiki/QR");
  await expect(page.locator("#destination mark")).toHaveText("wikipedia.org");
  expect(sent.find(({ path }) => path === "age")!.body.url).toBe("https://www.wikipedia.org/wiki/QR");
  expect(sent.find(({ path }) => path === "threats")!.body.urls).toEqual(["https://bit.ly/x", "https://www.wikipedia.org/wiki/QR"]);
});

test("a short link that hides a scam turns dangerous", async ({ page }) => {
  await server(page, { check: { ending: "arrived", status: 200, steps: ["https://bit.ly/x", "https://paypal.com.account-check.com/"] } });
  await check(page, "https://bit.ly/x");

  await expect(title(page)).toHaveText("Dangerous");
  await expect(openLink(page)).toHaveCount(0);
});

test("a Google warning is cautious and gives credit", async ({ page }) => {
  await server(page, { threats: { google: ["scam"], urlhaus: "clear" } });
  await check(page, "https://citylibrary.org/");

  await expect(title(page)).toHaveText("Likely dangerous");
  await expect(page.getByRole("link", { name: "Advisory provided by Google" })).toHaveAttribute(
    "href",
    "https://developers.google.com/safe-browsing/v4/advisory",
  );
});

test("says which checks didn't run", async ({ page }) => {
  await server(page, { threats: { urlhaus: "clear" } });
  await check(page, "https://citylibrary.org/");

  await expect(title(page)).toHaveText("Nothing suspicious found");
  await expect(sign(page, "info")).toBeVisible();
  await expect(page.locator("#findings")).toContainText("Google’s threat list not checked");
  await expect(openLink(page)).toBeVisible();
});

test("keeps the on-device verdict when the server is down", async ({ page }) => {
  await server(page, { check: "fail", age: "fail", threats: "fail" });
  await check(page, "https://citylibrary.org/");

  await expect(page.locator("#findings")).toContainText("Website not checked");
  await expect(title(page)).toHaveText("Nothing suspicious in the address");
  await expect(openLink(page)).toBeVisible();
});

test("asks before checking a link that may work only once", async ({ page }) => {
  const sent = await server(page);
  await check(page, "https://shop.com/reset?token=8f14e45fceea167a5a36dedd4bea2543");

  await expect(page.getByText("This link may work only once")).toBeVisible();
  await expect(title(page)).toHaveText("Nothing suspicious in the address");
  expect(sent).toEqual([]);

  await page.getByRole("button", { name: "Check the website anyway" }).click();
  await expect(title(page)).toHaveText("No threats found");
  await expect(page.getByText("This link may work only once")).toHaveCount(0);
});

test("doesn't contact a site that is already dangerous", async ({ page }) => {
  const sent = await server(page);
  await check(page, "https://paypa1.com/login?id=you");

  await expect(title(page)).toHaveText("Dangerous");
  await expect(page.locator("#findings")).toContainText("Website not checked");
  await page.waitForTimeout(300);
  expect(sent).toEqual([]);
});

test("sends nothing for codes that aren't links, or before a check", async ({ page }) => {
  const sent = await server(page);
  await page.goto("./");
  await page.getByLabel("Paste a link").fill("https://typed-but-not-checked.org/");
  await check(page, "WIFI:S:Cafe;T:WPA;P:secret;;");
  await expect(title(page)).toHaveText("Wi-Fi network");
  expect(sent).toEqual([]);
});

test("a late answer can't change the next check", async ({ page }) => {
  let release = () => {};
  const waiting = new Promise<void>((done) => (release = done));
  await page.route("**/api/*", async (route) => {
    const body = route.request().postDataJSON();
    if (body.url?.includes("first")) {
      await waiting;
      return route.fulfill({ json: { ending: "refused", refused: "not-public", steps: [body.url, "http://10.0.0.1/"] } }).catch(() => {});
    }
    return route.fulfill({ status: 503, body: "" });
  });
  await check(page, "https://first.org/");
  await page.getByRole("button", { name: "Check another" }).click();
  await page.getByLabel("Paste a link").fill("https://second.org/");
  await page.getByRole("button", { name: "Check", exact: true }).click();
  release();

  await expect(page.locator("#findings")).toContainText("Website not checked");
  await expect(title(page)).toHaveText("Nothing suspicious in the address");
});

test("tells screen readers when the check ends", async ({ page }) => {
  await server(page);
  await check(page, "https://citylibrary.org/");
  await expect(page.getByRole("status")).toHaveText("Check finished: No threats found");
});

test("explains what is sent, before the first check", async ({ page }) => {
  await page.goto("./");
  await expect(page.getByText("Our server visits the link for you, so your device doesn’t.")).toBeVisible();
  await page.getByText("Your privacy").click();
  for (const text of ["URLhaus", "short fingerprint", "we ask first", "photos stay on your device", "Google cannot guarantee"]) {
    await expect(page.locator(".more").first()).toContainText(text);
  }
  await expect(page.getByText("send it anywhere")).toHaveCount(0);
});
