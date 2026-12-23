import { siteOf } from "../engine/address";
import type { Ending, Journey } from "../engine/online";
import { checkTarget } from "./target";

interface Options {
  ownHost: string;
  /** False when a site already got too many visits from us. */
  mayVisit(site: string): Promise<boolean>;
  fetch?: typeof fetch;
  /** Milliseconds for one request, and for the whole journey. */
  stepTime?: number;
  totalTime?: number;
}

const MOST_REDIRECTS = 8;
const REDIRECTS = new Set([301, 302, 303, 307, 308]);
/** Cloudflare's own answers when it can't connect to a site, such as 526 for a bad certificate and 530 for no such site. */
const CANNOT_CONNECT = new Set([520, 521, 522, 523, 524, 525, 526, 530]);

/** Follows a link step by step without reading any page. */
export async function followRedirects(start: URL, options: Options): Promise<Journey> {
  const { ownHost, mayVisit, fetch = globalThis.fetch, stepTime = 5_000, totalTime = 15_000 } = options;
  const wholeJourney = AbortSignal.timeout(totalTime);
  const steps = [start.href];
  const end = (ending: Ending, more: Partial<Journey> = {}): Journey => ({ ending, ...more, steps });

  for (;;) {
    const target = checkTarget(steps.at(-1)!, ownHost);
    if ("refused" in target) return end("refused", { refused: target.refused });
    if (!(await mayVisit(siteOf(target.url).site))) return end("busy");
    if (wholeJourney.aborted) return end("too-slow");

    const signal = AbortSignal.any([AbortSignal.timeout(stepTime), wholeJourney]);
    let response: Response;
    try {
      response = await fetch(target.url.href, {
        redirect: "manual",
        signal,
        headers: { accept: "text/html,*/*;q=0.8", "user-agent": "Mozilla/5.0 (compatible; QReader link checker)" },
      });
    } catch {
      return end(signal.aborted ? "too-slow" : "unreachable");
    }
    // The page itself is never needed, and it could be endless.
    await response.body?.cancel().catch(() => {});

    if (CANNOT_CONNECT.has(response.status)) return end("unreachable");
    const next = response.headers.get("location");
    if (!next || !REDIRECTS.has(response.status)) return end("arrived", { status: response.status });
    if (steps.length > MOST_REDIRECTS) return end("too-many-redirects");
    try {
      steps.push(new URL(next, target.url).href);
    } catch {
      return end("unreachable");
    }
  }
}
