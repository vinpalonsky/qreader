import { exports } from "cloudflare:workers";
import { afterEach, describe, expect, test, vi } from "vitest";
import type { Sight } from "../engine/online";
import { look, Sandbox } from "./sandbox";

const SEEN: Sight = { ending: "seen", finalUrl: "https://a.com/", asksFor: [] };

/** Stands in for Cloudflare's remote browsers, and writes down what we ask of them. */
function setUp({ free = 1, open = 0, turn = "ok" as "ok" | "visitor-used-up" | "all-used-up" } = {}) {
  const did: string[] = [];
  const answers: Record<string, () => Response | Promise<Response>> = {
    "GET /v1/limits": () => Response.json({ activeSessions: Array(open).fill({ id: "x" }), maxConcurrentSessions: 3, allowedBrowserAcquisitions: free }),
    "POST /v1/devtools/browser?keep_alive=15000": () => Response.json({ sessionId: "s1" }),
    "GET /v1/devtools/browser/s1": () => {
      const [client, server] = Object.values(new WebSocketPair()) as [WebSocket, WebSocket];
      server.accept();
      return new Response(null, { status: 101, webSocket: client });
    },
    "DELETE /v1/devtools/browser/s1": () => Response.json({ status: "closed" }),
  };
  const browser = {
    fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      const { pathname, search } = new URL(request.url);
      const question = `${request.method} ${pathname}${search}`;
      did.push(question);
      return answers[question]!();
    },
  };
  const take = vi.fn(async () => (did.push("take"), turn));
  const visit = vi.fn(async () => (did.push("visit"), SEEN));
  return { did, answers, browser, take, visit };
}
const LIMITS = "GET /v1/limits";
const OPEN = "POST /v1/devtools/browser?keep_alive=15000";
const CONNECT = "GET /v1/devtools/browser/s1";
const CLOSE = "DELETE /v1/devtools/browser/s1";
const run = (tools: ReturnType<typeof setUp>) => look(new URL("https://a.com/"), "qreader.example.com", tools);

describe("look", () => {
  // Without "recording", Cloudflare doesn't record what the browser does.
  test("opens a browser, visits, and closes it", async () => {
    const tools = setUp();
    expect(await run(tools)).toEqual(SEEN);
    expect(tools.did).toEqual([LIMITS, "take", OPEN, CONNECT, "visit", CLOSE]);
  });

  test("works when the open browsers aren't listed, as on our own computers", async () => {
    const tools = setUp();
    tools.answers[LIMITS] = () => Response.json({ maxConcurrentSessions: 6, allowedBrowserAcquisitions: 6 });
    expect(await run(tools)).toEqual(SEEN);
  });

  test.each([
    ["one was opened a moment ago", { free: 0 }],
    ["all are in use", { open: 3 }],
  ])("doesn't spend a visitor's look when %s", async (_, state) => {
    const tools = setUp(state);
    expect(await run(tools)).toEqual({ ending: "busy", asksFor: [] });
    expect(tools.did).toEqual([LIMITS]);
  });

  test.each(["visitor-used-up", "all-used-up"] as const)("opens nothing when the allowance is %s", async (turn) => {
    const tools = setUp({ turn });
    expect(await run(tools)).toEqual({ ending: turn, asksFor: [] });
    expect(tools.did).toEqual([LIMITS, "take"]);
  });

  test("is busy when Cloudflare has no browser left after all", async () => {
    const tools = setUp();
    tools.answers[OPEN] = () => new Response("Rate limit exceeded", { status: 429 });
    expect(await run(tools)).toEqual({ ending: "busy", asksFor: [] });
    expect(tools.did).not.toContain(CLOSE);
  });

  test.each(["connection", "visit"])("closes the browser when the %s breaks", async (part) => {
    const tools = setUp();
    if (part === "visit") tools.visit.mockRejectedValue(new Error("broken"));
    else tools.answers[CONNECT] = () => new Response("not ready", { status: 500 });
    expect(await run(tools)).toEqual({ ending: "failed", asksFor: [] });
    expect(tools.did.at(-1)).toBe(CLOSE);
  });

  test("keeps the answer when closing breaks", async () => {
    const tools = setUp();
    tools.answers[CLOSE] = () => Promise.reject(new Error("gone"));
    expect(await run(tools)).toEqual(SEEN);
  });

  test.each([
    ["down", () => Promise.reject(new Error("down"))],
    ["broken", () => new Response("oops", { status: 500 })],
  ])("fails quietly when the service is %s", async (_, answer) => {
    const tools = setUp();
    tools.answers[LIMITS] = answer;
    expect(await run(tools)).toEqual({ ending: "failed", asksFor: [] });
    expect(tools.did).toEqual([LIMITS]);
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
