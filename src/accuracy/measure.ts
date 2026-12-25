import { siteOf } from "../engine/address";
import { judge, type GoogleThreat } from "../engine/online";
import { parseInput } from "../engine/parse";
import type { Level } from "../engine/verdict";

export interface Result {
  total: number;
  dangerous: number;
  suspicious: number;
  clear: number;
  /** Lines that aren't links, which count for nothing. */
  unreadable: number;
  /** How many links each warning appeared on. */
  causes: Record<string, number>;
  links: { link: string; level: Level; causes: string[] }[];
}

/** Judges links by their address, and by Google's answers when given. Never opens them. */
export function measure(links: string[], google: ReadonlyMap<string, GoogleThreat[]> = new Map()): Result {
  const result: Result = { total: 0, dangerous: 0, suspicious: 0, clear: 0, unreadable: 0, causes: {}, links: [] };
  for (const link of links) {
    const input = parseInput(link);
    if (input.kind !== "link") {
      result.unreadable++;
      continue;
    }
    const threats = google.get(link);
    const { level, findings } = judge(input.url, threats ? { threats: { google: threats } } : {});
    const causes = findings.filter(({ severity }) => severity !== "info").map(({ id }) => id);
    result.total++;
    result[level]++;
    for (const cause of causes) result.causes[cause] = (result.causes[cause] ?? 0) + 1;
    result.links.push({ link, level, causes });
  }
  return result;
}

/**
 * Half of the sites are for study: we read our mistakes there and improve the checks.
 * The other half gives the honest result, because no check was written with it in mind.
 */
export function isForStudy(link: string): boolean {
  const input = parseInput(link);
  const site = input.kind === "link" ? siteOf(input.url).site : link;
  let hash = 0x811c9dc5; // FNV-1a
  for (const letter of site) hash = Math.imul(hash ^ letter.codePointAt(0)!, 0x01000193) >>> 0;
  return ((hash >>> 16) ^ hash) % 2 === 0;
}

export function sample<T>(all: T[], count: number): T[] {
  if (all.length <= count) return all;
  return Array.from({ length: count }, (_, i) => all[Math.floor((i * all.length) / count)]!);
}

export const hide = (link: string) =>
  link.replace(/^http/i, "hxxp").replace(/^([^/]*\/\/[^/?#]*)/, (address) => address.replaceAll(".", "[.]"));

export function showReport(name: string, result: Result): string {
  const line = (label: string, count: number) =>
    `  ${label}  ${count}  ${((100 * count) / Math.max(1, result.total)).toFixed(1)}%`;
  const causes = Object.entries(result.causes).sort(([, a], [, b]) => b - a);
  return [
    `${name}: ${result.total} links`,
    line("dangerous", result.dangerous),
    line("suspicious", result.suspicious),
    line("clear", result.clear),
    "  Warnings:",
    ...causes.map(([id, count]) => `  ${line(id, count)}`),
  ].join("\n");
}
