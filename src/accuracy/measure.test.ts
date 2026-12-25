import { expect, test } from "vitest";
import { hide, isForStudy, measure, sample, showReport } from "./measure";

test("counts verdicts and what caused them", () => {
  const result = measure(["http://paypal.com.account-check.example/", "https://bit.ly/x", "https://example.com/", "not a link"]);
  expect(result).toMatchObject({ total: 3, dangerous: 1, suspicious: 1, clear: 1, unreadable: 1 });
  expect(result.causes).toEqual({ "imitates-brand": 1, "no-https": 1, shortener: 1 });
  expect(result.links.map(({ level }) => level)).toEqual(["dangerous", "suspicious", "clear"]);
});

test("a warning from Google counts too", () => {
  const warned = new Map([["https://example.com/", ["scam" as const]]]);
  expect(measure(["https://example.com/", "https://example.org/"], warned)).toMatchObject({ dangerous: 1, clear: 1 });
});

test("splits links in two halves that never change, by site", () => {
  const links = Array.from({ length: 400 }, (_, i) => `https://site${i}.example/`);
  const study = links.filter(isForStudy).length;
  expect(study).toBeGreaterThan(150);
  expect(study).toBeLessThan(250);
  // Links of one campaign stay together, so what we learn from one can't inflate the result of the other.
  expect(isForStudy("https://a.site1.example/x")).toBe(isForStudy("https://b.site1.example/y"));
});

test("takes an even sample", () => {
  expect(sample([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 5)).toEqual([1, 3, 5, 7, 9]);
  expect(sample([1, 2], 5)).toEqual([1, 2]);
});

test("writes dangerous addresses so nobody can click them", () => {
  expect(hide("https://bad.example/login?id=1")).toBe("hxxps://bad[.]example/login?id=1");
});

test("reports shares of the total", () => {
  const report = showReport("Scams", measure(["https://bit.ly/x", "https://example.com/", "https://example.org/", "https://example.net/"]));
  expect(report).toContain("Scams: 4 links");
  expect(report).toContain("suspicious  1  25.0%");
  expect(report).toContain("shortener  1  25.0%");
});
