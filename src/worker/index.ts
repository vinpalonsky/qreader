import { exports } from "cloudflare:workers";
import { registeredOn } from "./age";
import { followRedirects } from "./follow";
import { visitorOf } from "./limits";
import { readUpTo } from "./read";
import { checkTarget } from "./target";
import { askGoogle, askUrlhaus } from "./threats";

export { SandboxAllowance } from "./allowance";
export { Sandbox } from "./sandbox";

/** Enough for a whole journey of the longest links we accept. */
const LARGEST_REQUEST = 24 * 1024;
/** The start and 8 redirects. */
const MOST_ADDRESSES = 9;

interface Question {
  /** Checked: public web addresses only. */
  urls: URL[];
  ownHost: string;
  visitor: string;
  env: Env;
}

/** Each answers with its content, and a word for the log that says nothing about the link. */
const CHECKS: Record<string, (question: Question) => Promise<{ content: object; result: string }>> = {
  "/api/check": async ({ urls, ownHost, env }) => {
    const mayVisit = async (site: string) => (await env.SITE_LIMIT.limit({ key: site })).success;
    const journey = await followRedirects(urls[0]!, { ownHost, mayVisit });
    return { content: journey, result: journey.ending };
  },
  "/api/age": async ({ urls }) => {
    const age = await registeredOn(urls[0]!);
    return { content: age, result: age.registered ? "known" : "unknown" };
  },
  "/api/threats": async ({ urls, env }) => {
    const [google, urlhaus] = await Promise.all([
      askGoogle(urls, env.GOOGLE_KEY, undefined, caches.default),
      askUrlhaus([...new Set([urls[0]!, urls.at(-1)!])], env.URLHAUS_KEY),
    ]);
    return { content: { google, urlhaus }, result: `google ${google ? "ok" : "failed"}, urlhaus ${urlhaus ? "ok" : "failed"}` };
  },
  "/api/look": async ({ urls, ownHost, visitor }) => {
    const sandbox = exports.Sandbox.get(exports.Sandbox.newUniqueId());
    const sight = await sandbox.look(urls[0]!.href, ownHost, visitor);
    return { content: sight, result: sight.ending };
  },
};

export default {
  async fetch(request, env): Promise<Response> {
    const { origin, hostname, pathname } = new URL(request.url);
    const check = Object.hasOwn(CHECKS, pathname) ? CHECKS[pathname] : undefined;
    if (!check) return refuse(404, "not-found");
    if (request.method !== "POST") return refuse(405, "use-post");
    // Other websites can't spend our visitors' limits or use QReader as their own checker.
    if (request.headers.get("origin") !== origin) return refuse(403, "other-site");
    if (!request.headers.get("content-type")?.startsWith("application/json")) return refuse(415, "not-json");
    const visitor = visitorOf(request);
    const limit = await env.VISITOR_LIMIT.limit({ key: `${pathname} ${visitor}` });
    if (!limit.success) return refuse(429, "too-many-checks");

    const body = await readUpTo(request.body, LARGEST_REQUEST);
    if (body === undefined) return refuse(413, "too-big");
    const links = linksIn(body);
    if (!links) return refuse(400, "not-json");
    if (!links.length || links.length > MOST_ADDRESSES || !links.every((link) => typeof link === "string")) {
      return refuse(400, "no-link");
    }
    const targets = links.map((link) => checkTarget(link, hostname));
    const urls = targets.flatMap((target) => ("url" in target ? target.url : []));
    if (!urls.length) return refuse(422, "refused" in targets[0]! ? targets[0].refused : "not-public");

    const started = Date.now();
    const { content, result } = await check({ urls, ownHost: hostname, visitor, env });
    // Privacy: never add the link, the site or the visitor here.
    console.log(JSON.stringify({ check: pathname, result, ms: Date.now() - started }));
    return answer(200, content);
  },
} satisfies ExportedHandler<Env>;

/** The `url` or `urls` in a request, whatever they are. Nothing when it isn't JSON. */
function linksIn(body: string): unknown[] | undefined {
  try {
    const { url, urls } = (JSON.parse(body) ?? {}) as { url?: unknown; urls?: unknown };
    if (Array.isArray(urls)) return urls;
    return url === undefined ? [] : [url];
  } catch {
    return undefined;
  }
}

function answer(status: number, content: object): Response {
  return Response.json(content, {
    status,
    headers: { "cache-control": "no-store", "x-content-type-options": "nosniff" },
  });
}

const refuse = (status: number, error: string) => answer(status, { error });
