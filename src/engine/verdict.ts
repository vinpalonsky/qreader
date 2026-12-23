import type { Finding } from "./types";

export type Level = "dangerous" | "suspicious" | "clear";

/** Checks that can be missing from a verdict. */
export type Check = "website";

export interface Verdict {
  level: Level;
  headline: string;
  advice: string;
  findings: Finding[];
  notRun: Check[];
}

/** Turns findings into one answer. Never says that a link is safe. */
export function decideVerdict(findings: Finding[], notRun: Check[]): Verdict {
  const count = (severity: Finding["severity"]) => findings.filter((f) => f.severity === severity).length;
  const answer = (level: Level, headline: string, advice: string) => ({ level, headline, advice, findings, notRun });

  if (count("strong")) return answer("dangerous", "Dangerous", "Don’t open this link.");
  if (count("medium") || count("weak") >= 2) {
    return answer("suspicious", "Suspicious", "Open it only if you trust who sent it.");
  }
  return notRun.includes("website")
    ? answer("clear", "Nothing suspicious in the address", "We haven’t checked the website itself, so stay alert.")
    : answer("clear", "No threats found", "We can’t promise it’s safe, so stay alert.");
}
