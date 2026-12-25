import { expect, test, type Page } from "@playwright/test";

type Answer = object | "fail" | "hang";
interface Answers {
  check?: Answer;
  age?: Answer;
  threats?: Answer;
  look?: Answer;
}

/** Stands in for the server. Returns what the page sent to it. */
async function server(page: Page, { check, age, threats, look }: Answers = {}) {
  const sent: { path: string; body: { url?: string; urls?: string[] } }[] = [];
  const answers: Record<string, Answer> = {
    check: check ?? "echo",
    age: age ?? { registered: "2001-01-13" },
    threats: threats ?? { google: [], urlhaus: "clear" },
    look: look ?? "fail",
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
  await expect(page.getByRole("status").filter({ hasText: "Check finished" })).toHaveText("Check finished: No threats found");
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

/** One white pixel. */
const PICTURE =
  "/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAAA//EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AR//Z";
const seen = (finalUrl: string, extra: object = {}) => ({ ending: "seen", finalUrl, asksFor: [], picture: PICTURE, ...extra });
const lookButton = (page: Page) => page.getByRole("button", { name: "Look inside safely" });

test("looks inside only when asked, and shows the picture", async ({ page }) => {
  const sent = await server(page, { look: seen("https://citylibrary.org/", { certificate: { until: "2027-02-01" } }) });
  await check(page, "https://citylibrary.org/");
  await expect(title(page)).toHaveText("No threats found");
  expect(sent.map(({ path }) => path)).not.toContain("look");

  await lookButton(page).click();
  const picture = page.getByRole("img", { name: "The page at citylibrary.org, as our remote browser saw it" });
  await expect(picture).toBeVisible();
  // Not blocked by our own content rules.
  expect(await picture.evaluate((image: HTMLImageElement) => image.decode().then(() => image.naturalWidth))).toBe(1);
  await expect(page.getByText("valid certificate until February 1, 2027")).toBeVisible();
  await expect(page.getByText("Some scam sites hide from remote browsers")).toBeVisible();
  await expect(title(page)).toHaveText("No threats found");
  expect(sent.filter(({ path }) => path === "look")).toEqual([{ path: "look", body: { url: "https://citylibrary.org/" } }]);
  expect(sent).toHaveLength(4);
});

test("a fake login page inside changes the verdict", async ({ page }) => {
  await server(page, { look: seen("https://citylibrary.org/", { asksFor: ["password"], title: "Log in to PayPal" }) });
  await check(page, "https://citylibrary.org/");
  await lookButton(page).click();

  await expect(title(page)).toHaveText("Suspicious");
  await expect(page.locator("#findings")).toContainText("Uses the name PayPal");
  await expect(openLink(page)).toHaveCount(0);
});

test("checks the page a script leads to", async ({ page }) => {
  const sent = await server(page, { look: seen("https://paypal.com.account-check.com/", { asksFor: ["password"] }) });
  await check(page, "https://citylibrary.org/");
  await lookButton(page).click();

  await expect(title(page)).toHaveText("Dangerous");
  await expect(page.locator("#destination")).toHaveText("https://paypal.com.account-check.com/");
  await expect(page.getByRole("img", { name: /account-check\.com/ })).toBeVisible();
  expect(sent.at(-1)!.body).toEqual(expect.objectContaining({ urls: ["https://paypal.com.account-check.com/"] }));
});

test("waits for the look before offering to open the link", async ({ page }) => {
  await server(page, { look: "hang" });
  await check(page, "https://citylibrary.org/");
  await expect(openLink(page)).toBeVisible();
  await lookButton(page).click();

  await expect(page.getByRole("button", { name: "Looking inside…" })).toBeDisabled();
  await expect(openLink(page)).toHaveCount(0);
});

for (const [answer, message, canTryAgain] of [
  [{ ending: "busy", asksFor: [] }, "The remote browser is busy", true],
  ["fail", "The remote browser didn’t work this time", true],
  [{ ending: "no-https", asksFor: [] }, "The remote browser only opens pages with a protected connection", false],
  [{ ending: "visitor-used-up", asksFor: [] }, "You’ve used your 3 looks for today", false],
  [{ ending: "all-used-up", asksFor: [] }, "Today’s looks are used up", false],
] as const) {
  test(`explains why it couldn't look: ${message}`, async ({ page }) => {
    await server(page, { look: answer });
    await check(page, "https://citylibrary.org/");
    await lookButton(page).click();

    await expect(page.getByText(message)).toBeVisible();
    await expect(page.getByRole("button", { name: "Try again" })).toHaveCount(canTryAgain ? 1 : 0);
    await expect(title(page)).toHaveText("No threats found");
    await expect(openLink(page)).toBeVisible();
  });
}

test("doesn't offer to look inside a link that is already dangerous", async ({ page }) => {
  await server(page, { threats: { google: [], urlhaus: "active" } });
  await check(page, "https://citylibrary.org/");
  await expect(title(page)).toHaveText("Dangerous");
  await expect(lookButton(page)).toHaveCount(0);
});

test.describe("in Spanish", () => {
  test.use({ locale: "es-ES" });
  const checkInSpanish = async (page: Page, text: string) => {
    await page.goto("./");
    await page.getByLabel("Pega un enlace").fill(text);
    await page.getByRole("button", { name: "Revisar", exact: true }).click();
  };
  const shoot = async (page: Page, name: string) => {
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true });
  };

  test("explains the online checks and the look inside", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await server(page, { look: seen("https://citylibrary.org/", { certificate: { until: "2027-02-01" } }) });
    await checkInSpanish(page, "https://citylibrary.org/");
    await expect(title(page)).toHaveText("No se encontraron amenazas");
    await expect(page.locator("#findings")).toContainText("El sitio tiene 25 años");
    await expect(page.locator("#findings")).toContainText("Google Safe Browsing y URLhaus.");
    await page.getByRole("button", { name: "Mirar dentro sin riesgo" }).click();
    await expect(page.getByText("un certificado válido hasta el 1 de febrero de 2027")).toBeVisible();
    await expect(page.getByRole("link", { name: "Abrir enlace" })).toBeVisible();
    await shoot(page, "es-clear");
  });

  test("credits Google in its own Spanish words", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await server(page, { threats: { google: ["scam"], urlhaus: "clear" } });
    await checkInSpanish(page, "https://citylibrary.org/");
    await expect(title(page)).toHaveText("Parece peligroso");
    await expect(page.getByRole("link", { name: "Aviso proporcionado por Google" })).toHaveAttribute("href", /advisory\?hl=es$/);
    await shoot(page, "es-google");
  });
});
