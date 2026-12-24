import { exports } from "cloudflare:workers";
import { afterEach, describe, expect, test, vi } from "vitest";
import type { Sight } from "../engine/online";
import { look, Sandbox } from "./sandbox";

const SEEN: Sight = { ending: "seen", finalUrl: "https://a.com/", asksFor: [] };

/** Stands in for Cloudflare's remote browsers, and writes down what we ask of them. */
function setUp({ free = 1, open = 0, turn = "ok" as "ok" | "visitor-used-up" | "all-used-up" } = {}) {
  const did: string[] = [];
  const browser = {
    limits: async () => ({ activeSessions: Array(open).fill({ id: "x" }), maxConcurrentSessions: 3, allowedBrowserAcquisitions: free, timeUntilNextAllowedBrowserAcquisition: 0 }),
    acquire: vi.fn(async () => (did.push("open"), { sessionId: "s1" })),
    connectSession: vi.fn(async (sessionId: string) => ({
      sessionId,
      webSocket: {
        fetch: async () => {
          const [client, server] = Object.values(new WebSocketPair()) as [WebSocket, WebSocket];
          server.accept();
          server.addEventListener("close", () => void did.push("hang up"));
          return new Response(null, { status: 101, webSocket: client });
        },
      },
    })),
    closeSession: vi.fn(async (id: string) => (did.push(`close ${id}`), { status: "closed" as const })),
  };
  const take = vi.fn(async () => (did.push("take"), turn));
  const visit = vi.fn(async () => (did.push("visit"), SEEN));
  return { did, browser, take, visit };
}
const run = (tools: ReturnType<typeof setUp>) => look(new URL("https://a.com/"), "qreader.example.com", tools);

describe("look", () => {
  test("opens a browser, visits, and closes it", async () => {
    const tools = setUp();
    expect(await run(tools)).toEqual(SEEN);
    expect(tools.did.filter((step) => step !== "hang up")).toEqual(["take", "open", "visit", "close s1"]);
  });

  test("never records what the browser does", async () => {
    const tools = setUp();
    await run(tools);
    expect(tools.browser.acquire).toHaveBeenCalledWith(expect.objectContaining({ recording: false }));
  });

  test.each([
    ["one was opened a moment ago", { free: 0 }],
    ["all are in use", { open: 3 }],
  ])("doesn't spend a visitor's look when %s", async (_, state) => {
    const tools = setUp(state);
    expect(await run(tools)).toEqual({ ending: "busy", asksFor: [] });
    expect(tools.did).toEqual([]);
  });

  test.each(["visitor-used-up", "all-used-up"] as const)("opens nothing when the allowance is %s", async (turn) => {
    const tools = setUp({ turn });
    expect(await run(tools)).toEqual({ ending: turn, asksFor: [] });
    expect(tools.browser.acquire).not.toHaveBeenCalled();
  });

  test("is busy when Cloudflare has no browser left after all", async () => {
    const tools = setUp();
    tools.browser.acquire.mockRejectedValue(new Error("429"));
    expect(await run(tools)).toEqual({ ending: "busy", asksFor: [] });
    expect(tools.browser.closeSession).not.toHaveBeenCalled();
  });

  test.each(["connectSession", "visit"] as const)("closes the browser when %s breaks", async (part) => {
    const tools = setUp();
    (part === "visit" ? tools.visit : tools.browser.connectSession).mockRejectedValue(new Error("broken"));
    expect(await run(tools)).toEqual({ ending: "failed", asksFor: [] });
    expect(tools.browser.closeSession).toHaveBeenCalledWith("s1");
  });

  test("keeps the answer when closing breaks", async () => {
    const tools = setUp();
    tools.browser.closeSession.mockRejectedValue(new Error("gone"));
    expect(await run(tools)).toEqual(SEEN);
  });

  test("fails quietly when the service is down", async () => {
    const tools = setUp();
    tools.browser.limits = () => Promise.reject(new Error("down"));
    expect(await run(tools)).toEqual({ ending: "failed", asksFor: [] });
  });
});

describe("POST /api/look", () => {
  const HOME = "https://qreader.example.com";
  const ask = (url: string, headers = {}) =>
    exports.default.fetch(`${HOME}/api/look`, {
      method: "POST",
      body: JSON.stringify({ url }),
      headers: { origin: HOME, "content-type": "application/json", "cf-connecting-ip": "198.51.100.77", ...headers },
    });
  afterEach(() => vi.restoreAllMocks());

  test("answers with what the browser saw", async () => {
    const looked = vi.spyOn(Sandbox.prototype, "look").mockResolvedValue(SEEN);
    const response = await ask("https://a.com/x?y=1");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(SEEN);
    expect(looked).toHaveBeenCalledWith("https://a.com/x?y=1", "qreader.example.com", "198.51.100.77");
  });

  test("has the same gate as the other checks", async () => {
    const looked = vi.spyOn(Sandbox.prototype, "look").mockResolvedValue(SEEN);
    expect((await ask("http://192.168.1.1/")).status).toBe(422);
    expect((await ask("https://a.com/", { origin: "https://evil.com" })).status).toBe(403);
    expect(looked).not.toHaveBeenCalled();
  });

  test("logs nothing about the link, the page or the visitor", async () => {
    vi.spyOn(Sandbox.prototype, "look").mockResolvedValue({ ...SEEN, title: "Private title" });
    const log = vi.spyOn(console, "log");
    await ask("https://secret-site.com/token");
    expect(log).toHaveBeenCalledOnce();
    expect(JSON.parse(log.mock.calls[0]![0])).toEqual({ check: "/api/look", result: "seen", ms: expect.any(Number) });
  });
});
