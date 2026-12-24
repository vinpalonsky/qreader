import { DurableObject, exports } from "cloudflare:workers";
import type { Sight } from "../engine/online";
import { visitPage } from "./visit";

interface Tools {
  browser: Pick<Fetcher, "fetch">;
  /** Uses up one of the day's looks. */
  take(): Promise<"ok" | "visitor-used-up" | "all-used-up">;
  visit?: typeof visitPage;
}

/** If we ever fail to close a browser, it closes itself after this long without orders. Longer than any wait in a visit. */
const KEEP_ALIVE = 15_000;

/**
 * Where Cloudflare's own Puppeteer library sends its orders. The host is never looked up.
 * The binding also has methods such as `acquire()`, but not on our own computers, so we couldn't test those.
 */
const SERVICE = "https://browser.invalid/v1";

const nothing = (ending: Sight["ending"]): Sight => ({ ending, asksFor: [] });

/** Opens a link in a new remote browser that is thrown away afterwards. */
export async function look(url: URL, ownHost: string, { browser, take, visit = visitPage }: Tools): Promise<Sight> {
  let session: string | undefined;
  try {
    // Asked first, so that being busy doesn't cost anyone a look.
    const limits = await browser.fetch(`${SERVICE}/limits`);
    if (!limits.ok) return nothing("failed");
    const { activeSessions = [], maxConcurrentSessions, allowedBrowserAcquisitions } = await limits.json<Partial<BrowserRunLimits>>();
    if (allowedBrowserAcquisitions === 0 || activeSessions.length >= (maxConcurrentSessions ?? Infinity)) return nothing("busy");
    const turn = await take();
    if (turn !== "ok") return nothing(turn);

    const opened = await browser.fetch(`${SERVICE}/devtools/browser?keep_alive=${KEEP_ALIVE}`, { method: "POST" });
    if (!opened.ok) return nothing(opened.status === 429 ? "busy" : "failed");
    session = `${SERVICE}/devtools/browser/${(await opened.json<{ sessionId: string }>()).sessionId}`;

    const { webSocket: socket } = await browser.fetch(session, { headers: { Upgrade: "websocket" } });
    if (!socket) return nothing("failed");
    socket.accept();
    try {
      return await visit(socket, url, { ownHost });
    } finally {
      socket.close();
    }
  } catch {
    // The error could contain the link, so it isn't logged.
    return nothing("failed");
  } finally {
    // An open browser keeps using up the free minutes.
    if (session) await browser.fetch(session, { method: "DELETE" }).catch(() => {});
  }
}

/**
 * Runs one look and stores nothing. A normal request may compute for only 10 ms on the free plan,
 * and following a busy page takes about 50. Objects like this one get 30 seconds.
 */
export class Sandbox extends DurableObject<Env> {
  look(link: string, ownHost: string, visitor: string): Promise<Sight> {
    return look(new URL(link), ownHost, {
      browser: this.env.BROWSER,
      take: () => exports.SandboxAllowance.getByName("everyone").take(visitor),
    });
  }
}
