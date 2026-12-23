import type { GoogleThreat, Threats } from "../engine/online";
import { expressions, fingerprint } from "./fingerprints";
import { readUpTo } from "./read";

const PATIENCE = 5_000;
const LARGEST_ANSWER = 512 * 1024;
/** Google allows acting on an answer for 30 minutes at most. */
const LONGEST_CACHE = 30 * 60;

const KINDS: Record<string, GoogleThreat> = {
  SOCIAL_ENGINEERING: "scam",
  MALWARE: "software",
  UNWANTED_SOFTWARE: "software",
  POTENTIALLY_HARMFUL_APPLICATION: "app",
};

interface GoogleAnswer {
  fullHashes?: { fullHash: string; fullHashDetails?: { threatType: string; attributes?: string[] }[] }[];
  cacheDuration?: string;
}

/**
 * Asks Google Safe Browsing about several addresses at once. Google gets only the start of each
 * fingerprint, which many addresses share. Nothing back means the question failed.
 */
export async function askGoogle(
  urls: URL[],
  key: string | undefined,
  fetch = globalThis.fetch,
  cache?: Cache,
): Promise<GoogleThreat[] | undefined> {
  if (!key) return undefined;
  const texts = [...new Set(urls.flatMap(expressions))];
  const prints = await Promise.all(texts.map(fingerprint));
  const ours = new Set(prints.map((print) => print.toBase64()));
  const question = new URL("https://safebrowsing.googleapis.com/v5/hashes:search?alt=json");
  for (const prefix of new Set(prints.map((print) => print.slice(0, 4).toBase64()).sort())) {
    question.searchParams.append("hashPrefixes", prefix);
  }

  try {
    const remembered = await cache?.match(question.href);
    let answer: GoogleAnswer;
    if (remembered) {
      answer = await remembered.json();
    } else {
      answer = (await askJson(question.href, { headers: { "x-goog-api-key": key } }, fetch)) as GoogleAnswer;
      const seconds = Math.min(parseFloat(answer.cacheDuration ?? "0") || 0, LONGEST_CACHE);
      if (seconds >= 1) {
        await cache?.put(question.href, Response.json(answer, { headers: { "cache-control": `max-age=${Math.floor(seconds)}` } }));
      }
    }
    const kinds = (answer.fullHashes ?? [])
      .filter(({ fullHash }) => ours.has(fullHash))
      .flatMap(({ fullHashDetails = [] }) => fullHashDetails)
      // Every attribute known today means "don't warn", and Google says to skip unknown ones.
      .filter(({ attributes = [] }) => !attributes.length)
      .flatMap(({ threatType }) => KINDS[threatType] ?? []);
    return [...new Set(kinds)];
  } catch {
    return undefined;
  }
}

/** Asks URLhaus, a public list of addresses that spread harmful software. It needs the full address. */
export async function askUrlhaus(urls: URL[], key: string | undefined, fetch = globalThis.fetch): Promise<Threats["urlhaus"]> {
  if (!key) return undefined;
  const answers = await Promise.all(
    urls.map(async (url) => {
      try {
        const answer = (await askJson(
          "https://urlhaus-api.abuse.ch/v1/url/",
          { method: "POST", headers: { "auth-key": key }, body: new URLSearchParams({ url: url.href }) },
          fetch,
        )) as { query_status?: string; url_status?: string };
        if (answer.query_status === "no_results") return "clear";
        if (answer.query_status === "ok") return answer.url_status === "online" ? "active" : "past";
      } catch {
        // Counted as failed below.
      }
      return undefined;
    }),
  );
  if (answers.includes("active")) return "active";
  if (answers.includes("past")) return "past";
  return answers.includes(undefined) ? undefined : "clear";
}

async function askJson(address: string, init: RequestInit, fetch: typeof globalThis.fetch): Promise<object> {
  const response = await fetch(address, { ...init, signal: AbortSignal.timeout(PATIENCE) });
  if (!response.ok) throw new Error(`Answered ${response.status}`);
  const content: unknown = JSON.parse((await readUpTo(response.body, LARGEST_ANSWER)) ?? "");
  if (typeof content !== "object" || !content) throw new Error("Not an object");
  return content;
}
