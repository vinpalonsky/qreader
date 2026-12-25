import { expect, test, type Page } from "@playwright/test";

const check = async (page: Page, text: string) => {
  await page.getByLabel("Pega un enlace").fill(text);
  await page.getByRole("button", { name: "Revisar", exact: true }).click();
};
const h1 = (page: Page) => page.getByRole("heading", { level: 1 });

test("starts in English, and remembers a switch to Spanish", async ({ page }) => {
  await page.goto("./");
  await expect(h1(page)).toHaveText("Check it before you open it");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await page.getByLabel("Paste a link").fill("https://bit.ly/x");

  await page.getByRole("button", { name: "Español" }).click();
  await expect(h1(page)).toHaveText("Revísalo antes de abrirlo");
  await expect(page.locator("html")).toHaveAttribute("lang", "es");
  await expect(page).toHaveTitle("QReader: revisa un código QR o un enlace antes de abrirlo");
  // Nothing that was already typed gets lost.
  await expect(page.getByLabel("Pega un enlace")).toHaveValue("https://bit.ly/x");
  await expect(page.getByRole("button", { name: "English" })).toBeFocused();

  await page.reload();
  await expect(h1(page)).toHaveText("Revísalo antes de abrirlo");
  await page.getByRole("button", { name: "English" }).click();
  await page.reload();
  await expect(h1(page)).toHaveText("Check it before you open it");
});

test("switches language even when the browser can't remember it", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, "localStorage", { get: () => { throw new Error("blocked"); } }));
  await page.goto("./");
  await page.getByRole("button", { name: "Español" }).click();
  await expect(h1(page)).toHaveText("Revísalo antes de abrirlo");
});

test.describe("in a Spanish browser", () => {
  test.use({ locale: "es-MX" });

  test("looks right", async ({ page }) => {
    test.skip(!process.env.SHOTS, "only takes pictures");
    for (const [size, width, height] of [["phone", 390, 844], ["wide", 1280, 800]] as const) {
      await page.setViewportSize({ width, height });
      for (const [name, text] of [["start", ""], ["danger", "https://paypa1.com/"], ["payment", "upi://pay?pa=shop@bank&pn=Tea&am=120&cu=INR"]] as const) {
        await page.goto("./");
        if (text) await check(page, text);
        await page.waitForTimeout(400);
        await page.screenshot({ path: `${process.env.SHOTS}/es-${name}-${size}.png` });
      }
      await page.getByRole("button", { name: "Ya lo usé" }).click();
      await page.screenshot({ path: `${process.env.SHOTS}/es-guide-${size}.png` });
    }
  });

  test("speaks Spanish from the start, and saves nothing until someone chooses", async ({ page }) => {
    await page.goto("./");
    await expect(h1(page)).toHaveText("Revísalo antes de abrirlo");
    expect(await page.evaluate(() => localStorage.length)).toBe(0);
  });

  test("explains a link, another code and what to do after a scam", async ({ page }) => {
    await page.goto("./");
    await check(page, "https://paypa1.com/");
    await expect(h1(page)).toHaveText("Peligroso");
    await expect(page.getByText("Se hace pasar por PayPal")).toBeVisible();

    await page.getByRole("button", { name: "Ya lo abrí" }).click();
    const guide = page.getByRole("dialog", { name: "¿Qué pasó?" });
    await guide.getByText("Escribí una contraseña").click();
    await expect(guide.getByText("Cámbiala ahora.")).toBeVisible();
    await expect(guide.getByRole("link").first()).toHaveAttribute("href", /\/\/(www\.incibe\.es|consumidor\.ftc\.gov)\//);
    await guide.getByRole("button", { name: "Cerrar" }).click();

    await page.getByRole("button", { name: "Revisar otro" }).click();
    await check(page, "WIFI:S:Cafe;;");
    await expect(h1(page)).toHaveText("Red wifi");
    await expect(page.getByText("Conecta tu dispositivo a esta red.")).toBeVisible();
  });

  for (const width of [320, 390]) {
    test(`fits a screen ${width} wide without cutting words`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      for (const text of ["", "https://paypa1.com/", "https://bit.ly/x", "https://example.com/", "otpauth://totp/x", "sgnl://linkdevice?x", "upi://pay?pa=x", "https://a.example https://b.example", "BEGIN:VEVENT\nSUMMARY:x\nEND:VEVENT"]) {
        await page.goto("./");
        if (text) await check(page, text);
        // A word that doesn't fit gets split, which shows as one word on two lines.
        const problems = await page.evaluate(() => {
          const cut: string[] = [];
          if (document.documentElement.scrollWidth > innerWidth) cut.push("page scrolls sideways");
          for (const element of document.querySelectorAll("h1, .button, strong, summary")) {
            const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
            for (let node; (node = walker.nextNode()); ) {
              for (const word of node.textContent!.matchAll(/[\p{L}]+/gu)) {
                const range = document.createRange();
                range.setStart(node, word.index);
                range.setEnd(node, word.index + word[0].length);
                if (new Set([...range.getClientRects()].map(({ top }) => Math.round(top))).size > 1) cut.push(word[0]);
              }
            }
          }
          return cut;
        });
        expect(problems, text).toEqual([]);
      }
    });
  }
});
