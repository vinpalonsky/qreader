import { describe, expect, test } from "vitest";
import { addLook, carriesPersonalCode, judge, movedTo, type Journey, type OnlineAnswers, type Sight } from "./online";

const NOW = new Date("2026-12-23T12:00:00Z");
const arrived = (...steps: string[]): Journey => ({ ending: "arrived", status: 200, steps });
const allGood = (address: string, extra: OnlineAnswers = {}): OnlineAnswers => ({
  journey: arrived(address),
  age: { registered: "2001-01-13" },
  threats: { google: [], urlhaus: "clear" },
  ...extra,
});
const verdict = (address: string, answers?: OnlineAnswers) => judge(new URL(address), answers, NOW);
const found = (address: string, answers: OnlineAnswers) => verdict(address, answers).findings.map((f) => `${f.severity} ${f.id}`);

describe("judge", () => {
  test("only a complete check earns 'No threats found'", () => {
    const url = "https://citylibrary.org/";
    expect(verdict(url, allGood(url))).toMatchObject({ level: "clear", headline: "No threats found", notRun: [] });
  });

  test("without a server, it says only the address was checked", () => {
    expect(verdict("https://citylibrary.org/")).toMatchObject({ headline: "Nothing suspicious in the address", notRun: ["website"] });
    expect(verdict("https://citylibrary.org/", {})).toMatchObject({ headline: "Nothing suspicious in the address", notRun: ["website"] });
  });

  test.each<[string, OnlineAnswers, string[]]>([
    ["no journey", { journey: undefined }, ["redirects"]],
    ["a slow site", { journey: { ending: "too-slow", steps: ["https://citylibrary.org/"] } }, ["redirects"]],
    ["a busy site", { journey: { ending: "busy", steps: ["https://citylibrary.org/"] } }, ["redirects"]],
    ["circles", { journey: { ending: "too-many-redirects", steps: ["https://citylibrary.org/"] } }, ["redirects"]],
    ["no lists", { threats: undefined }, ["google", "urlhaus"]],
    ["one list missing", { threats: { google: [] } }, ["urlhaus"]],
  ])("lists what didn't run: %s", (_, extra, notRun) => {
    const url = "https://citylibrary.org/";
    expect(verdict(url, allGood(url, extra))).toMatchObject({
      level: "clear",
      headline: "Nothing suspicious found",
      advice: "Some checks didn’t run, so stay alert.",
      notRun,
    });
  });

  test("a problem on the device never disappears online", () => {
    const url = "https://paypa1.com/";
    expect(verdict(url, allGood(url)).level).toBe("dangerous");
  });

  describe("where it leads", () => {
    test("a short link is judged by its destination", () => {
      const answers = allGood("", { journey: arrived("https://bit.ly/x", "https://www.wikipedia.org/") });
      expect(verdict("https://bit.ly/x", answers)).toMatchObject({ level: "clear", headline: "No threats found" });
      expect(found("https://bit.ly/x", answers)).toEqual(["info leads-elsewhere", "info site-age"]);
    });

    test("a short link that hides a scam is dangerous", () => {
      const answers = allGood("", { journey: arrived("https://bit.ly/x", "https://paypal.com.account-check.com/") });
      expect(found("https://bit.ly/x", answers)).toContain("strong imitates-brand");
      expect(verdict("https://bit.ly/x", answers).level).toBe("dangerous");
    });

    test("a short link we couldn't follow stays suspicious", () => {
      const answers = allGood("", { journey: { ending: "too-slow", steps: ["https://bit.ly/x"] } });
      expect(verdict("https://bit.ly/x", answers).level).toBe("suspicious");
    });

    test("moving to the protected version of the same site is no warning", () => {
      expect(found("http://a.com/", allGood("", { journey: arrived("http://a.com/", "https://www.a.com/") }))).toEqual(["info site-age"]);
    });

    test("moving to an unprotected page is", () => {
      expect(found("https://a.com/", allGood("", { journey: arrived("https://a.com/", "http://a.com/") }))).toContain("weak no-https");
    });

    test("the same warning isn't shown twice", () => {
      const answers = allGood("", { journey: arrived("https://paypa1.com/", "https://paypa1.com/login") });
      expect(found("https://paypa1.com/", answers).filter((f) => f.includes("imitates-brand"))).toHaveLength(1);
    });

    test("a redirect into a private network is dangerous", () => {
      const journey: Journey = { ending: "refused", refused: "not-public", steps: ["https://a.com/", "http://192.168.1.1/reboot"] };
      expect(found("https://a.com/", allGood("", { journey }))).toContain("strong leads-inside");
    });

    test("a redirect into an app is suspicious", () => {
      const journey: Journey = { ending: "refused", refused: "not-a-website", steps: ["https://a.com/", "intent://pay#Intent;end"] };
      expect(found("https://a.com/", allGood("", { journey }))).toContain("medium not-a-website");
    });

    test.each(["odd-port", "too-long", "own-site"] as const)("a stop we chose (%s) is never a complete check", (refused) => {
      const journey: Journey = { ending: "refused", refused, steps: ["https://a.com/", "https://b.com:9999/"] };
      const result = verdict("https://a.com/", allGood("", { journey }));
      expect(result.notRun).toContain("redirects");
      expect(result.headline).not.toBe("No threats found");
    });

    test.each([401, 403, 429, 500, 503])("a site that turns us away (%d) was not really checked", (status) => {
      const journey: Journey = { ending: "arrived", status, steps: ["https://a.com/"] };
      expect(verdict("https://a.com/", allGood("", { journey }))).toMatchObject({ headline: "Nothing suspicious found", notRun: ["redirects"] });
    });

    test("a missing page or site is information", () => {
      const gone: Journey = { ending: "arrived", status: 404, steps: ["https://a.com/x"] };
      expect(found("https://a.com/x", allGood("", { journey: gone }))).toContain("info page-missing");
      const dead: Journey = { ending: "unreachable", steps: ["https://a.com/"] };
      expect(found("https://a.com/", allGood("", { journey: dead }))).toContain("info unreachable");
      expect(verdict("https://a.com/", allGood("", { journey: dead })).notRun).toEqual(["redirects"]);
    });
  });

  test.each([
    ["2026-12-22", "medium site-age", "1 day"],
    ["2026-12-23", "medium site-age", "today"],
    ["2026-12-01", "medium site-age", "22 days"],
    ["2026-11-23", "info site-age", "1 month"],
    ["2026-01-23", "info site-age", "11 months"],
    ["2024-12-24", "info site-age", "1 year"],
    ["2001-01-13", "info site-age", "25 years"],
  ])("a site registered on %s: %s", (registered, expected, words) => {
    const answers = allGood("https://a.com/", { age: { registered } });
    expect(found("https://a.com/", answers)).toEqual([expected]);
    const finding = verdict("https://a.com/", answers).findings[0]!;
    expect(`${finding.title} ${finding.detail}`).toContain(words);
  });

  test("an unknown age never counts", () => {
    const answers = allGood("https://a.es/", { age: { registered: null } });
    expect(verdict("https://a.es/", answers)).toMatchObject({ headline: "No threats found", notRun: [] });
    expect(found("https://a.es/", answers)).toEqual(["info site-age"]);
    expect(found("https://a.es/", allGood("https://a.es/", { age: undefined }))).toEqual(["info site-age"]);
  });

  describe("threat lists", () => {
    const listed = (threats: OnlineAnswers["threats"]) => verdict("https://a.com/", allGood("https://a.com/", { threats }));

    test("Google's warnings are cautious and give credit, as Google requires", () => {
      for (const kind of ["scam", "software", "app"] as const) {
        const { headline, level, findings } = listed({ google: [kind], urlhaus: "clear" });
        expect({ headline, level }).toEqual({ headline: "Likely dangerous", level: "dangerous" });
        expect(findings[0]!.title).toMatch(/\bmay\b/i);
        expect(findings[0]!.links).toContainEqual({
          text: "Advisory provided by Google",
          href: "https://developers.google.com/safe-browsing/v4/advisory",
        });
        expect(findings[0]!.links).toHaveLength(2);
      }
    });

    test("only Google's warnings carry its credit", () => {
      const { headline, findings } = listed({ google: [], urlhaus: "active" });
      expect(headline).toBe("Dangerous");
      expect(JSON.stringify(findings)).not.toContain("Google");
    });

    test("a listing from the past is suspicious", () => expect(listed({ google: [], urlhaus: "past" }).level).toBe("suspicious"));
  });
});

describe("carriesPersonalCode", () => {
  test.each([
    "https://shop.com/reset?token=8f14e45fceea167a5a36dedd4bea2543",
    "https://shop.com/reset-password/8f14e45fceea167a5a36dedd4bea2543",
    "https://shop.com/verify-email?code=482913",
    "https://shop.com/invite/Zk3hT9xQpL2vB7nM4sR8",
    "https://shop.com/?k=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIi",
    "https://news.com/unsubscribe?id=99812",
    "https://shop.com/login#access_token=8f14e45fceea167a5a36dedd4bea2543",
  ])("yes: %s", (address) => expect(carriesPersonalCode(new URL(address))).toBe(true));

  test.each([
    "https://example.com/",
    "https://bit.ly/3xYzAbC",
    "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    "https://docs.google.com/forms/d/e/1FAIpQLSdXyZ0123456789abcdefghijklmnopqrstuvwxyz/viewform",
    "https://shop.com/?utm_source=newsletter-december-2026&fbclid=IwAR0abcdefghijklmnop1234567890abcdef",
    "https://shop.com/products/very-long-product-name-with-many-words-in-it?color=dark-blue",
    "https://restaurant.com/menu?table=12",
    "https://help.shop.com/how-to-reset-my-password",
    "https://maps.google.com/?q=40.4168,-3.7038&zoom=15",
  ])("no: %s", (address) => expect(carriesPersonalCode(new URL(address))).toBe(false));
});

describe("what the remote browser saw", () => {
  const url = "https://citylibrary.org/";
  const saw = (sight: Partial<Sight>, address = url, extra: OnlineAnswers = {}) =>
    allGood(address, { sight: { ending: "seen", finalUrl: address, asksFor: [], ...sight }, ...extra });

  test("a harmless page changes nothing", () => {
    expect(found(url, saw({}))).toEqual(found(url, allGood(url)));
  });

  test.each<[string, string, Partial<Sight>, string]>([
    ["a password on an old site", url, { asksFor: ["password"] }, "info asks-password"],
    ["a card on an old site", url, { asksFor: ["card"] }, "info asks-card"],
    ["a password on a misspelled brand", "https://paypaal.com/", { asksFor: ["password"] }, "strong asks-password"],
    ["an app", url, { file: "apk" }, "medium risky-file"],
    ["another file", url, { file: "zip" }, "weak starts-download"],
    ["a bad certificate", url, { ending: "unreachable", finalUrl: undefined, certificate: "invalid" }, "medium bad-certificate"],
    ["a script leading into a private network", url, { refused: "not-public" }, "strong leads-inside"],
    ["a login page that calls itself PayPal", url, { asksFor: ["password"], title: "PayPal: Log in" }, "medium borrows-name"],
    ["a card form that calls itself Netflix", url, { asksFor: ["card"], title: "Update your payment | NETFLIX" }, "medium borrows-name"],
  ])("reports %s", (_, address, sight, finding) => {
    expect(found(address, saw(sight, address))).toContain(finding);
  });

  test("doesn't call a form normal on a page that borrows a name", () => {
    expect(found(url, saw({ asksFor: ["password"], title: "PayPal" })).join()).not.toContain("asks-password");
  });

  test("a password or card on a new site is suspicious", () => {
    const answers = saw({ asksFor: ["password", "card"] }, url, { age: { registered: "2026-12-20" } });
    expect(found(url, answers)).toEqual(expect.arrayContaining(["medium asks-password", "medium asks-card"]));
  });

  test.each<[string, string, Partial<Sight>]>([
    ["the brand's own site", "https://www.paypal.com/signin", { asksFor: ["password"], title: "Log in to PayPal" }],
    ["an article about the brand", url, { title: "How to use PayPal" }],
    ["a name inside another word", url, { asksFor: ["password"], title: "Paypalooza" }],
  ])("doesn't accuse %s of borrowing a name", (_, address, sight) => {
    expect(found(address, saw(sight, address)).join()).not.toContain("borrows-name");
  });

  test("counts even when every other check failed", () => {
    const answers = addLook({}, { ending: "seen", finalUrl: url, asksFor: [], file: "apk" });
    expect(verdict(url, answers)).toMatchObject({ level: "suspicious", notRun: ["google", "urlhaus"] });
  });

  test("a certificate problem replaces 'couldn't reach'", () => {
    const answers = saw({ ending: "unreachable", certificate: "invalid" }, url, { journey: { ending: "unreachable", steps: [url] } });
    expect(found(url, answers).filter((f) => /unreachable|certificate/.test(f))).toEqual(["medium bad-certificate"]);
  });

  test.each(["busy", "failed", "no-https", "visitor-used-up", "all-used-up", "unreachable"] as const)("a look that ends %s doesn't change the verdict", (ending) => {
    expect(verdict(url, allGood(url, { sight: { ending, asksFor: [] } }))).toEqual(verdict(url, allGood(url)));
  });
});

describe("addLook", () => {
  const first = "https://citylibrary.org/";
  const before = allGood(first);
  const sight = (finalUrl: string): Sight => ({ ending: "seen", finalUrl, asksFor: ["password"] });
  const clean = { google: [], urlhaus: "clear" } as const;

  test("keeps the answers when the page stayed where we expected", () => {
    expect(movedTo(before, sight(`${first}#top`))).toBeUndefined();
    expect(addLook(before, sight(first))).toEqual({ ...before, sight: sight(first) });
  });

  test("judges the page a script led to", () => {
    const end = "https://paypal.com.account-check.com/";
    expect(movedTo(before, sight(end))).toBe(end);
    const after = addLook(before, sight(end), { age: { registered: "2026-12-22" }, threats: { ...clean, google: [] } });
    expect(after.journey).toEqual(arrived(first, end));
    expect(found(first, after)).toEqual(expect.arrayContaining(["strong imitates-brand", "medium site-age", "info leads-elsewhere"]));
  });

  test("a later clean answer never hides an earlier warning, and a missing one isn't clean", () => {
    const end = "https://other.org/";
    const warned = { ...before, threats: { google: ["scam" as const], urlhaus: "active" as const } };
    expect(addLook(warned, sight(end), { threats: { ...clean, google: [] } }).threats).toEqual({ google: ["scam"], urlhaus: "active" });
    expect(addLook(warned, sight(end), {}).threats).toEqual({ google: ["scam"], urlhaus: "active" });
    expect(verdict(first, addLook(before, sight(end), {})).notRun).toEqual(["google", "urlhaus"]);
  });

  test("a page we could open wasn't unreachable", () => {
    const failed = { ...before, journey: { ending: "unreachable" as const, steps: [first] } };
    expect(verdict(first, addLook(failed, sight(first))).notRun).toEqual([]);
  });
});
