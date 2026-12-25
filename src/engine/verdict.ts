import { say } from "./language";
import type { Finding } from "./types";

export type Level = "dangerous" | "suspicious" | "clear";

/** Checks that can be missing from a verdict. "website" means that nothing was checked online. */
export type Check = "website" | "redirects" | "google" | "urlhaus";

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

  if (count("strong")) {
    const isCertain = findings.some((f) => f.severity === "strong" && !f.isSuspicion);
    return answer("dangerous", isCertain ? say("Dangerous") : say("Likely dangerous"), say("Don’t open this link."));
  }
  if (count("medium") || count("weak") >= 2) {
    return answer("suspicious", say("Suspicious"), say("Open it only if you trust who sent it."));
  }
  if (notRun.includes("website")) {
    return answer("clear", say("Nothing suspicious in the address"), say("We haven’t checked the website itself, so stay alert."));
  }
  return notRun.length
    ? answer("clear", say("Nothing suspicious found"), say("Some checks didn’t run, so stay alert."))
    : answer("clear", say("No threats found"), say("We can’t promise it’s safe, so stay alert."));
}
