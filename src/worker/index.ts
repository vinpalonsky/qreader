import { followRedirects } from "./follow";
import { visitorOf } from "./limits";
import { checkTarget } from "./target";

export { SandboxAllowance } from "./allowance";

/** Enough for the longest link we accept. */
const LARGEST_REQUEST = 8 * 1024;

export default {
  async fetch(request, env): Promise<Response> {
    const { origin, hostname, pathname } = new URL(request.url);
    if (pathname !== "/api/check") return refuse(404, "not-found");
    if (request.method !== "POST") return refuse(405, "use-post");
    // Other websites can't spend our visitors' limits or use QReader as their own checker.
    if (request.headers.get("origin") !== origin) return refuse(403, "other-site");
    if (!request.headers.get("content-type")?.startsWith("application/json")) return refuse(415, "not-json");
    if (!(await env.VISITOR_LIMIT.limit({ key: visitorOf(request) })).success) return refuse(429, "too-many-checks");

    const body = await readUpTo(request, LARGEST_REQUEST);
    if (body === undefined) return refuse(413, "too-big");
    let link: unknown;
    try {
      link = (JSON.parse(body) as { url?: unknown } | null)?.url;
    } catch {
      return refuse(400, "not-json");
    }
    if (typeof link !== "string") return refuse(400, "no-link");
    const target = checkTarget(link, hostname);
    if ("refused" in target) return refuse(422, target.refused);

    const started = Date.now();
    const journey = await followRedirects(target.url, {
      ownHost: hostname,
      mayVisit: async (site) => (await env.SITE_LIMIT.limit({ key: site })).success,
    });
    // Privacy: never add the link, the site or the visitor here.
    console.log(JSON.stringify({ check: "redirects", result: journey.ending, ms: Date.now() - started }));
    return answer(200, journey);
  },
} satisfies ExportedHandler<Env>;

function answer(status: number, content: object): Response {
  return Response.json(content, {
    status,
    headers: { "cache-control": "no-store", "x-content-type-options": "nosniff" },
  });
}

const refuse = (status: number, error: string) => answer(status, { error });

/** The request's text, or nothing when it is larger than allowed. Stops reading at the limit. */
async function readUpTo(request: Request, most: number): Promise<string | undefined> {
  if (!request.body) return "";
  const decoder = new TextDecoder();
  let size = 0;
  let text = "";
  for await (const chunk of request.body) {
    size += chunk.byteLength;
    if (size > most) return undefined;
    text += decoder.decode(chunk, { stream: true });
  }
  return text + decoder.decode();
}
