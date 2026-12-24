import { addLook, movedTo, type Age, type Journey, type OnlineAnswers, type Sight, type Threats } from "../engine/online";

/** The server gives up after 15 seconds, and the lists after 6 more. */
const PATIENCE = 25_000;
/** Starting a remote browser takes a few seconds more. */
const LOOK_PATIENCE = 30_000;

type Ask = <T>(check: string, question: object) => Promise<T | undefined>;

/** Lets `work` ask our server until time is up or the person leaves. A failed question has no answer. */
async function withServer<T>(patience: number, stop: AbortSignal, work: (ask: Ask) => Promise<T>): Promise<T> {
  const late = new AbortController();
  const giveUp = () => late.abort();
  const timer = setTimeout(giveUp, patience);
  stop.addEventListener("abort", giveUp);
  try {
    return await work(async (check, question) => {
      try {
        const response = await fetch(`./api/${check}`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(question),
          signal: late.signal,
        });
        return response.ok ? await response.json() : undefined;
      } catch {
        return undefined;
      }
    });
  } finally {
    clearTimeout(timer);
    stop.removeEventListener("abort", giveUp);
  }
}

/** Age and threat lists. The age is that of the last address. */
async function askAbout(ask: Ask, addresses: string[]): Promise<Pick<OnlineAnswers, "age" | "threats">> {
  const [age, threats] = await Promise.all([
    ask<Age>("age", { url: addresses.at(-1) }),
    ask<Threats>("threats", { urls: addresses }),
  ]);
  return { age, threats };
}

/** Asks our server about a link. Checks that fail are left out of the answers. */
export const askServer = (url: URL, stop: AbortSignal): Promise<OnlineAnswers> =>
  withServer(PATIENCE, stop, async (ask) => {
    const journey = await ask<Journey>("check", { url: url.href });
    const steps = journey?.steps.filter((step) => /^https?:/.test(step)) ?? [url.href];
    return { journey, ...(await askAbout(ask, steps)) };
  });

/** Opens the link in a remote browser, and adds what it saw to the earlier answers. */
export const lookInside = (url: URL, answers: OnlineAnswers, stop: AbortSignal): Promise<OnlineAnswers> =>
  withServer(LOOK_PATIENCE, stop, async (ask) => {
    const sight = (await ask<Sight>("look", { url: url.href })) ?? { ending: "failed", asksFor: [] };
    // A script can lead to a page that our first check never saw.
    const end = movedTo(answers, sight);
    return addLook(answers, sight, end ? await askAbout(ask, [end]) : {});
  });
