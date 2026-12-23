import { describe, expect, test } from "vitest";
import type { Finding, Severity } from "./types";
import { decideVerdict } from "./verdict";

const finding = (severity: Severity, id = severity): Finding => ({ id, severity, title: id, detail: "" });
const levelOf = (...severities: Severity[]) => decideVerdict(severities.map((s) => finding(s)), []).level;

describe("decideVerdict", () => {
  test.each<[string, Severity[], string]>([
    ["any strong finding is dangerous", ["strong"], "dangerous"],
    ["a strong finding outweighs everything else", ["info", "weak", "strong"], "dangerous"],
    ["one medium finding is suspicious", ["medium"], "suspicious"],
    ["two weak findings are suspicious", ["weak", "weak"], "suspicious"],
    ["one weak finding is not enough", ["weak"], "clear"],
    ["information never counts", ["info", "info", "weak"], "clear"],
    ["no findings is clear", [], "clear"],
  ])("%s", (_, severities, level) => {
    expect(levelOf(...severities)).toBe(level);
  });

  test("says what to do", () => {
    expect(decideVerdict([finding("strong")], [])).toMatchObject({ headline: "Dangerous", advice: "Don’t open this link." });
    expect(decideVerdict([finding("medium")], [])).toMatchObject({
      headline: "Suspicious",
      advice: "Open it only if you trust who sent it.",
    });
    expect(decideVerdict([], [])).toMatchObject({
      headline: "No threats found",
      advice: "We can’t promise it’s safe, so stay alert.",
    });
  });

  test("a clean address alone never earns 'No threats found'", () => {
    expect(decideVerdict([], ["website"])).toMatchObject({
      level: "clear",
      headline: "Nothing suspicious in the address",
      advice: "We haven’t checked the website itself, so stay alert.",
    });
  });

  test("keeps the findings and what was not checked", () => {
    const findings = [finding("strong"), finding("info")];
    expect(decideVerdict(findings, ["website"])).toMatchObject({ findings, notRun: ["website"] });
  });
});
