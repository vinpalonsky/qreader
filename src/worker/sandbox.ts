import { DurableObject, exports } from "cloudflare:workers";
import type { Sight } from "../engine/online";
import { visitPage } from "./visit";

interface Tools {
  browser: Pick<BrowserRun, "limits" | "acquire" | "closeSession"> & {
    connectSession(sessionId: string): Promise<{ webSocket: Pick<Fetcher, "fetch"> }>;
  };
  /** Uses up one of the day's looks. */
  take(): Promise<"ok" | "visitor-used-up" | "all-used-up">;
  visit?: typeof visitPage;
}

/** If we ever fail to close a browser, it closes itself after this long without orders. Longer than any wait in a visit. */
const KEEP_ALIVE = 15_000;

const nothing = (ending: Sight["ending"]): Sight => ({ ending, asksFor: [] });

/** Opens a link in a new remote browser that is thrown away afterwards. */
export async function look(url: URL, ownHost: string, { browser, take, visit = visitPage }: Tools): Promise<Sight> {
  let sessionId: string | undefined;
  try {
    // Asked first, so that being busy doesn't cost anyone a look.
    const { activeSessions, maxConcurrentSessions, allowedBrowserAcquisitions } = await browser.limits();
    if (allowedBrowserAcquisitions < 1 || activeSessions.length >= maxConcurrentSessions) return nothing("busy");
    const turn = await take();
    if (turn !== "ok") return nothing(turn);

    try {
      ({ sessionId } = await browser.acquire({ keepAlive: KEEP_ALIVE, recording: false }));
    } catch {
      return nothing("busy");
    }
    const { webSocket } = await browser.connectSession(sessionId);
    const { webSocket: socket } = await webSocket.fetch("http://browser/", { headers: { Upgrade: "websocket" } });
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
    if (sessionId) await browser.closeSession(sessionId).catch(() => {});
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
