import { afterEach, describe, expect, test } from "vitest";
import { ES } from "./es";
import { followLanguage, pickLanguage, say } from "./language";
import { judge, type OnlineAnswers } from "./online";
import { describeOther } from "./other";
import { parseInput } from "./parse";

afterEach(() => followLanguage(() => "en"));

const inSpanish = <T>(work: () => T): T => {
  followLanguage(() => "es");
  try {
    return work();
  } finally {
    followLanguage(() => "en");
  }
};

describe("say", () => {
  test("speaks English unless told otherwise", () => {
    expect(say("Dangerous")).toBe("Dangerous");
    expect(inSpanish(() => say("Dangerous"))).toBe("Peligroso");
  });

  test("puts values in their place, exactly as they are", () => {
    expect(say("Pretends to be {name}", { name: "$& {name}" })).toBe("Pretends to be $& {name}");
    expect(inSpanish(() => say("Pretends to be {name}", { name: "PayPal" }))).toBe("Se hace pasar por PayPal");
  });
});

test.each(Object.entries(ES))("the translation is complete: %s", (english, spanish) => {
  const values = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();
  expect(spanish.trim()).toBe(spanish);
  expect(spanish).not.toBe("");
  expect(values(spanish)).toEqual(values(english));
});

describe("chooses a language", () => {
  test.each<[saved: string | null, browser: string[], expected: string]>([
    [null, ["es-MX", "en"], "es"],
    [null, ["en-US", "es"], "en"],
    [null, ["fr-FR", "es-ES", "en"], "es"],
    [null, ["fr-FR"], "en"],
    [null, [], "en"],
    [null, ["est"], "en"], // Not Spanish, although it starts the same
    ["en", ["es"], "en"],
    ["es", ["en"], "es"],
    ["xx", ["es"], "es"],
  ])("saved %s, browser %j: %s", (saved, browser, expected) => {
    expect(pickLanguage(saved, browser)).toBe(expected);
  });
});

describe("no English is left in Spanish results", () => {
  /** The same in both languages. */
  const SAME = new Set(["App"]);
  const now = new Date("2026-12-25");
  const steps = (...all: string[]) => ({ ending: "arrived" as const, status: 200, steps: all });
  const seen = { ending: "seen" as const, asksFor: [], finalUrl: "https://a.example/" };

  const LINKS: [string, OnlineAnswers?][] = [
    ["javascript:alert(1)"], ["file:///etc/passwd"], ["https://paypa1.com/"], ["https://paypal-login.example/"], ["https://paypall.com/"],
    ["https://paypal.site/"], ["https://apple.stackexchange.com/"], ["https://click-paypal.blogspot.com/"], ["https://x@evil.example/"],
    ["https://203.0.113.7/"], ["https://exаmple.org/"], ["https://203-0-113-7.sslip.io/"], ["https://words.pages.dev/"],
    ["https://a.example/a.apk"], ["https://bit.ly/x"], ["http://example.com:8080/"], ["https://a.b.c.d.example.com/"], ["https://prize.click/"],
    ["https://secure.hr-rewards.com/"], ["https://forms.gle/a"], ["https://example.com/"],
    ["https://a.example/", { journey: steps("https://a.example/"), age: { registered: "2026-12-25" } }],
    ["https://a.example/", { journey: steps("https://a.example/", "https://b.example/"), age: { registered: "2026-12-24" } }],
    ["https://a.example/", { journey: { ...steps("https://a.example/"), status: 404 }, age: { registered: "2026-12-20" } }],
    ["https://a.example/", { journey: steps("https://a.example/"), age: { registered: "2026-11-20" } }],
    ["https://a.example/", { journey: steps("https://a.example/"), age: { registered: "2026-06-20" } }],
    ["https://a.example/", { journey: steps("https://a.example/"), age: { registered: "2025-10-20" } }],
    ["https://a.example/", { journey: { ending: "unreachable", steps: ["https://a.example/"] }, age: { registered: "2001-10-20" } }],
    ["https://a.example/", { journey: { ending: "refused", refused: "not-public", steps: ["https://a.example/", "http://10.0.0.1/"] } }],
    ["https://a.example/", { threats: { google: ["scam", "software", "app"], urlhaus: "active" } }],
    ["https://a.example/", { threats: { google: ["scam"], urlhaus: "past" } }],
    ["https://a.example/", { threats: { google: [], urlhaus: "clear" }, journey: steps("https://a.example/") }],
    ["https://a.example/", { sight: { ...seen, asksFor: ["password", "card"], file: "apk", certificate: "invalid" } }],
    ["https://a.example/", { sight: { ...seen, asksFor: ["password", "card"], title: "PayPal", file: "zip" } }],
    ["https://a.example/", { sight: { ...seen, asksFor: ["password"], file: "unknown" }, age: { registered: "2026-12-24" } }],
    ["https://paypa1.com/", { sight: { ...seen, asksFor: ["password"] } }],
  ];
  test.each(LINKS)("%s %j", (address, answers) => {
    const input = parseInput(address);
    if (input.kind !== "link") throw new Error("not a link");
    const texts = () => {
      const { headline, advice, findings } = judge(input.url, answers, now);
      return [headline, advice, ...findings.flatMap(({ title, detail, links = [] }) => [title, detail, ...links.map(({ text }) => text)])];
    };
    const english = texts();
    const spanish = inSpanish(texts);
    expect(spanish).toHaveLength(english.length);
    expect(spanish.filter((text) => english.includes(text))).toEqual([]);
  });

  test.each([
    "WIFI:S:x;T:WPA;P:y;;", "WIFI:S:x;;", "tel:+15550100", "tel:**21*5550100%23", "tel:*123%23", "tel:+9795550100", "smsto:12345:x",
    "mailto:a@b.example?cc=c&bcc=d&subject=e&body=f", "geo:1,2?q=x", "BEGIN:VCARD\nFN:PayPal\nORG:x\nTEL:1\nEMAIL:e\nURL:u\nNOTE:n\nEND:VCARD",
    "BEGIN:VEVENT\nSUMMARY:x\nDTSTART:20270103\nLOCATION:p\nDESCRIPTION:d\nURL:u\nEND:VEVENT",
    "upi://pay?pa=x&pn=y&am=1&tn=z", "otpauth://totp/x:y?issuer=z", "sgnl://linkdevice?x=y", "itms-services://?x", "intent://x", "spotify:track:x",
    "https://a.example https://b.example",
  ])("%s", (text) => {
    const input = parseInput(text);
    if (input.kind !== "other") throw new Error("a link");
    const texts = () => {
      const { action, parts, findings } = describeOther(input);
      return [action!, ...parts.map(({ name }) => name), ...findings.flatMap(({ title, detail }) => [title, detail])];
    };
    const english = texts();
    expect(inSpanish(texts).filter((one) => english.includes(one) && !SAME.has(one))).toEqual([]);
  });
});
