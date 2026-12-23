import type { Age, Journey, OnlineAnswers, Threats } from "../engine/online";

/** The server gives up after 15 seconds, and the lists after 6 more. */
const PATIENCE = 25_000;

/** Asks our server about a link. Checks that fail are left out of the answers. */
export async function askServer(url: URL, stop: AbortSignal): Promise<OnlineAnswers> {
  const late = new AbortController();
  const giveUp = () => late.abort();
  const timer = setTimeout(giveUp, PATIENCE);
  stop.addEventListener("abort", giveUp);

  async function ask<T>(check: string, question: object): Promise<T | undefined> {
    try {
      const response = await fetch(`./api/${check}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(question),
        signal: late.signal,
      });
      return response.ok ? ((await response.json()) as T) : undefined;
    } catch {
      return undefined;
    }
  }

  const journey = await ask<Journey>("check", { url: url.href });
  const steps = journey?.steps.filter((step) => /^https?:/.test(step)) ?? [url.href];
  const [age, threats] = await Promise.all([
    ask<Age>("age", { url: steps.at(-1) }),
    ask<Threats>("threats", { urls: steps }),
  ]);
  clearTimeout(timer);
  stop.removeEventListener("abort", giveUp);
  return { journey, age, threats };
}
