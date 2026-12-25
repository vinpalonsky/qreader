import { describe, expect, test } from "vitest";
import { checkAddress } from "./checks";
import { parseInput } from "./parse";

const found = (address: string) => checkAddress(new URL(address)).map((f) => `${f.severity} ${f.id}`);

describe("tricks", () => {
  test.each([
    // Runs code or opens something that isn’t a website
    ["javascript:alert(1)", "strong runs-code"],
    ["data:text/html,<b>x</b>", "strong runs-code"],
    ["vbscript:x", "strong runs-code"],
    ["file:///etc/passwd", "medium not-a-website"],

    // Lookalike letters
    ["https://paypa1.com/", "strong imitates-brand"],
    ["https://paypai.com/", "strong imitates-brand"],
    ["https://g00gle.com/", "strong imitates-brand"],
    ["https://rnicrosoft.com/", "strong imitates-brand"],
    ["https://arnazon.com/", "strong imitates-brand"],
    ["https://netfl1x-billing.example/", "strong imitates-brand"],
    ["https://paypa1.example.com/", "strong imitates-brand"],
    ["https://pаypal.com/", "strong imitates-brand"], // Cyrillic "а"
    ["https://аррӏе.com/", "strong imitates-brand"], // all Cyrillic
    ["https://páypal.com/", "strong imitates-brand"],

    // The brand’s name in the wrong place
    ["https://paypal.com.account-check.example/verify", "strong imitates-brand"],
    ["https://paypal.com-secure.example/", "strong imitates-brand"],
    ["https://www.amazon.co.uk.orders.example/", "strong imitates-brand"],
    ["https://paypal-login.example/", "strong imitates-brand"],
    ["https://secure.apple.verify-id.example/", "strong imitates-brand"],
    ["https://paypallogin.example/", "strong imitates-brand"],
    ["https://verifypaypal24.example/", "strong imitates-brand"],

    ["https://wells-fargo-login.example/", "strong imitates-brand"],
    ["https://mercado-libre-premio.example/", "strong imitates-brand"],
    ["https://santander-seguridad.example/", "strong imitates-brand"],
    ["https://bbva-verificacion.example/", "strong imitates-brand"],
    ["https://login-microsoftonline.example/", "strong imitates-brand"],
    ["https://microsoft0nline.com/", "strong imitates-brand"],
    ["https://amazon-prime-renewal.example/", "strong imitates-brand"],

    // Near misses
    ["https://pay-pal.com/", "medium brand-unusual-ending"],
    ["https://bank-of-america.example/", "medium brand-unusual-ending"],
    ["https://paypall.com/", "medium misspells-brand"],
    ["https://gogle.com/", "medium misspells-brand"],
    ["https://netflxi.com/", "medium misspells-brand"],
    ["https://paypal.site/", "medium brand-unusual-ending"],

    ["https://paypal.com@evil.example/", "strong hidden-destination"],
    ["https://google@evil.example/", "strong hidden-destination"],
    ["https://someone@evil.example/", "medium hidden-destination"],

    ["https://203.0.113.7/login", "medium raw-ip"],
    ["https://3405803783/", "medium raw-ip"], // the same address as one number
    ["https://[2001:db8::1]/", "medium raw-ip"],
    ["https://exаmple.org/", "medium mixed-letters"], // Cyrillic "а"
    ["https://files.example/update.apk", "medium risky-file"],
    ["https://files.example/a/Setup.EXE?x=1", "medium risky-file"],
    ["https://files.example/bill.pdf.scr", "medium risky-file"],
    ["https://files.example/bill%2Eexe", "medium risky-file"],
    ["https://bit.ly/x", "medium shortener"],
    ["https://www.tinyurl.com/x", "medium shortener"],

    // Learned from the accuracy test
    ["https://some-words.pages.dev/", "medium anonymous-host"],
    ["https://x.someone.workers.dev/verify", "medium anonymous-host"],
    ["https://coinbase.com.mw/users/1/profile", "medium brand-unusual-ending"],
    ["https://discord.et/", "medium brand-unusual-ending"],
    ["https://twiter.com/", "medium misspells-brand"],
    ["https://whstsapp.com/", "medium misspells-brand"],
    ["https://mfacebooks.com/", "medium misspells-brand"],
    ["https://activate-203-0-113-7.example.com/", "medium server-address"],
    ["https://203-0-113-7.sslip.io/", "medium server-address"],
    ["https://some-prize.click/", "weak cheap-ending"],
    ["https://secure.hr-rewards.com/", "weak official-words"],

    ["http://example.com/", "weak no-https"],
    ["https://example.com:8443/", "weak odd-port"],
    ["https://a.b.c.d.example.com/", "weak many-subdomains"],
    ["https://apple.stackexchange.com/", "weak mentions-brand"],

    ["https://docs.google.com/forms/d/e/abc/viewform", "info anyone-can-publish"],
    ["https://forms.gle/abc", "info anyone-can-publish"],
    ["https://someone.github.io/", "info anyone-can-publish"],
  ])("%s: %s", (address, expected) => {
    expect(found(address)).toEqual([expected]);
  });

  test("lists the most serious finding first", () => {
    expect(found("http://paypa1.com:8080/a.apk")).toEqual([
      "strong imitates-brand",
      "medium risky-file",
      "weak no-https",
      "weak odd-port",
    ]);
  });

  test("catches a brand imitated on a free hosting site", () => {
    expect(found("https://microsoft-support.web.app/")).toEqual(["strong imitates-brand", "info anyone-can-publish"]);
    expect(found("https://paypal-login.s3.amazonaws.com/")).toContain("strong imitates-brand");
  });

  test("a brand’s name where anyone can publish is worse than elsewhere", () => {
    expect(found("https://facebook-example.blogspot.com/")).toEqual(["medium mentions-brand", "info anyone-can-publish"]);
    expect(found("https://someone.github.io/Amazon-homepage/")).toEqual(["medium mentions-brand", "info anyone-can-publish"]);
  });

  test("names the imitated brand", () => {
    const [finding] = checkAddress(new URL("https://paypal.com.account-check.example/verify"));
    expect(finding!.title).toBe("Pretends to be PayPal");
    expect(finding!.detail).toBe("The name is there, but it isn’t PayPal’s site.");
  });

  test("describes no-https on a numeric address without repeating the port check", () => {
    expect(found("http://192.168.1.1/")).toEqual(["medium raw-ip", "weak no-https"]);
  });
});

describe("no false alarms", () => {
  test.each([
    "https://example.com/",
    "https://amazon.es/",
    // Learned from the accuracy test
    "https://cloud-line.com/",
    "https://t.co/",
    "https://tinyurl.com/",
    "https://museum.example/cgi/mweb.exe?request=browse",
    "https://library.example/images/grupo.cmd?path=3706407",
    "https://www.telegraf.rs/",
    "https://metamask.io/",
    "https://www.binance.us/",
    "https://x.com/someone",
    "https://twitter.com/someone",
    "https://youtu.be/abc",
    "https://uk.yahoo.com/",
    "https://trezor.io/",
    "https://phone.example/call-555-0100-22-1",
    "https://1-800-555-0100.example/",
    "https://qreader.vpalonsky.workers.dev/",
    "https://vercel.app/", // the service itself, not one of its users
    "https://www.amazon.com.mx/gp/help/customer/account",
    "https://aws.amazon.com/",
    "https://mail.google.com/",
    "https://accounts.google.com/signin",
    "https://www.google.co.uk/search?q=paypal+login",
    "https://about.google/",
    "https://www.google-analytics.com/",
    "https://www.googleapis.com/",
    "https://www.paypal.com/signin",
    "https://paypal.me/someone",
    "https://www.paypalobjects.com/x.png",
    "https://support.apple.com/",
    "https://appleid.apple.com/",
    "https://apple.co/x",
    "https://www.icloud.com/",
    "https://login.microsoftonline.com/",
    "https://support.microsoft.com/",
    "https://www.office365.com/",
    "https://discord.gg/abc",
    "https://web.whatsapp.com/",
    "https://wa.me/15550100",
    "https://web.telegram.org/",
    "https://www.dhl.de/",
    "https://www.usps.com/",
    "https://www.mercadolibre.com.ar/",
    "https://www.mercadopago.com.br/",
    "https://www.netflix.com/login",
    "https://help.netflix.com/",
    "https://amazon.jobs/",
    "https://en.wikipedia.org/wiki/PayPal",
    "https://finance.yahoo.com/",
    "https://www.finance.com/",
    "https://paypay.ne.jp/",
    "https://www.discard.com/",
    "https://www.microsoft365.com/",
    "https://www.santanderbank.com/",
    "https://www.bancosantander.es/",
    "https://web.archive.org/web/2020/https://example.com", // ends in ".com", but isn’t a program
    "https://amazon2.example/",
    "https://www.amazone.de/", // makes farm machines
    "https://www.barclay.com/",
    "https://pineapple.com/",
    "https://www.applebees.com/",
    "https://www.xn--fiqs8s/", // a Chinese ending
    "https://españa.example/",
    "https://пример.example/", // all Cyrillic, no mixing
    "https://日本語abc.jp/", // Japanese names often mix scripts
    "https://maps.app.goo.gl/abc",
    "https://youtu.be/abc",
    "https://www.gov.uk/",
    "https://www.bbc.co.uk/news",
    "https://shop.example.co.uk/menu.pdf",
    "https://example.com/apk",
    "https://example.com/docs/exe.html",
  ])("%s", (address) => {
    expect(found(address)).toEqual([]);
  });
});

describe("huge input", () => {
  test.each([
    ["many dots", `https://${"a.".repeat(20_000)}com/`],
    ["many hyphens", `https://${"paypal-".repeat(10_000)}x.com/`],
    ["repeated bait words", `https://paypal${"accounts".repeat(8_000)}x.example/`],
    ["a long path", `https://example.com/${".apk".repeat(30_000)}x`],
    ["a long plain text", "a".repeat(200_000)],
    ["many short words", "a.".repeat(100_000)],
    ["many brackets", `https://example.com/${")".repeat(20_000)} end`],
  ])("%s is checked quickly", (_, text) => {
    const start = performance.now();
    const input = parseInput(text);
    if (input.kind === "link") checkAddress(input.url);
    expect(performance.now() - start).toBeLessThan(200);
  });
});
