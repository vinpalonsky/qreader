import { exports } from "cloudflare:workers";
import { afterEach, describe, expect, test, vi } from "vitest";

const HOME = "https://qreader.example.com";
let visitor = 0;

interface Ask {
  body?: BodyInit;
  method?: string;
  path?: string;
  headers?: Record<string, string>;
}
function ask({ body = JSON.stringify({ url: "https://a.com/" }), method = "POST", path = "/api/check", headers = {} }: Ask = {}) {
  return exports.default.fetch(`${HOME}${path}`, {
    method,
    body: method === "GET" ? undefined : body,
    headers: { origin: HOME, "content-type": "application/json", "cf-connecting-ip": `198.51.100.${++visitor}`, ...headers },
  });
}
const visit = () => vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("hello"));

afterEach(() => vi.restoreAllMocks());

describe("POST /api/check", () => {
  test("follows a link for our own page", async () => {
    visit();
    const response = await ask();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ending: "arrived", status: 200, steps: ["https://a.com/"] });
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("access-control-allow-origin")).toBeNull();
  });

  test.each<[string, Ask, number, string]>([
    ["other addresses", { path: "/api/other" }, 404, "not-found"],
    ["reading instead of asking", { method: "GET" }, 405, "use-post"],
    ["requests from other sites", { headers: { origin: "https://evil.com" } }, 403, "other-site"],
    ["requests without a page", { headers: { origin: "" } }, 403, "other-site"],
    ["form posts", { headers: { "content-type": "text/plain" } }, 415, "not-json"],
    ["broken JSON", { body: "{" }, 400, "not-json"],
    ["a missing link", { body: "{}" }, 400, "no-link"],
    ["a link that isn't text", { body: '{"url":["https://a.com/"]}' }, 400, "no-link"],
    ["nothing at all", { body: "null" }, 400, "no-link"],
    ["huge requests", { body: JSON.stringify({ url: `https://a.com/${"a".repeat(40_000)}` }) }, 413, "too-big"],
    ["private addresses", { body: JSON.stringify({ url: "http://127.0.0.1/" }) }, 422, "not-public"],
    ["our own address", { body: JSON.stringify({ url: `${HOME}/api/check` }) }, 422, "own-site"],
  ])("refuses %s", async (_, request, status, error) => {
    const visits = visit();
    const response = await ask(request);
    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ error });
    expect(visits).not.toHaveBeenCalled();
  });

  test("stops reading a huge request early", async () => {
    let sent = 0;
    const endless = new ReadableStream({
      pull(controller) {
        sent++;
        controller.enqueue(new Uint8Array(1024).fill(97));
      },
    });
    expect((await ask({ body: endless })).status).toBe(413);
    expect(sent).toBeLessThan(100);
  });

  test("limits how often one visitor can ask", async () => {
    visit();
    const statuses: number[] = [];
    // More than two minutes' worth, in case a new minute starts halfway.
    for (let i = 0; i < 45; i++) {
      const url = `https://site-${i}.com/`;
      statuses.push((await ask({ body: JSON.stringify({ url }), headers: { "cf-connecting-ip": "203.0.113.1" } })).status);
    }
    expect(statuses.slice(0, 20).every((status) => status === 200 || status === 429)).toBe(true);
    expect(statuses[0]).toBe(200);
    expect(statuses.filter((status) => status === 200).length).toBeLessThanOrEqual(40);
    expect(statuses).toContain(429);
    expect((await ask()).status).toBe(200); // Someone else isn't affected.
  });

  test("limits how often everyone together can visit one site", async () => {
    const visits = visit();
    const endings: string[] = [];
    for (let i = 0; i < 125; i++) {
      const response = await ask({ body: JSON.stringify({ url: `https://page-${i}.victim.com/` }), headers: { "cf-connecting-ip": `2001:db8:${i}::1` } });
      endings.push(((await response.json()) as { ending: string }).ending);
    }
    expect(endings).toContain("busy");
    expect(visits.mock.calls.length).toBeLessThanOrEqual(120);
  });

  test("never writes the link or the visitor to the log", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("failed: https://private.com/reset?token=abc"));
    const lines: string[] = [];
    for (const kind of ["log", "info", "warn", "error", "debug"] as const) {
      vi.spyOn(console, kind).mockImplementation((...parts) => void lines.push(JSON.stringify(parts)));
    }
    await ask({ body: JSON.stringify({ url: "https://private.com/reset?token=abc" }), headers: { "cf-connecting-ip": "203.0.113.99" } });
    await ask({ body: '{"url":"https://private.com/reset?token=abc"', headers: { "cf-connecting-ip": "203.0.113.99" } });
    expect(lines.join()).toContain("unreachable");
    expect(lines.join()).not.toMatch(/private\.com|token|203\.0\.113/);
  });
});

describe("POST /api/age", () => {
  test("says when a site was registered", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
      Response.json({ events: [{ eventAction: "registration", eventDate: "2026-12-01T00:00:00Z" }] }),
    );
    const response = await ask({ path: "/api/age" });
    expect(await response.json()).toEqual({ registered: "2026-12-01" });
  });
});

describe("POST /api/threats", () => {
  const threats = (urls: unknown) => ask({ path: "/api/threats", body: JSON.stringify({ urls }) });

  test("asks both lists, and URLhaus only about the first and last address", async () => {
    const asked: string[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      asked.push(String(input).startsWith("https://safebrowsing") ? "google" : String(init!.body));
      return Response.json({ query_status: "no_results", cacheDuration: "300s" });
    });
    const response = await threats(["https://one.com/", "https://two.com/", "https://three.com/"]);
    expect(await response.json()).toEqual({ google: [], urlhaus: "clear" });
    expect(asked.sort()).toEqual(["google", "url=https%3A%2F%2Fone.com%2F", "url=https%3A%2F%2Fthree.com%2F"]);
  });

  test("leaves out a list that fails", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) =>
      String(input).startsWith("https://safebrowsing") ? new Response("", { status: 500 }) : Response.json({ query_status: "no_results" }),
    );
    expect(await (await threats(["https://fails.com/"])).json()).toEqual({ urlhaus: "clear" });
  });

  test("never sends private addresses to the lists", async () => {
    const visits = visit();
    expect((await threats(["http://192.168.1.1/", "http://localhost/"])).status).toBe(422);
    expect(visits).not.toHaveBeenCalled();
  });

  test.each([[undefined], ["https://a.com/"], [[]], [[1]], [Array(10).fill("https://a.com/")]])("refuses %j", async (urls) => {
    expect((await threats(urls)).status).toBe(400);
  });
});

test("each kind of check has its own limit, so one doesn't use up another", async () => {
  visit();
  const headers = { "cf-connecting-ip": "203.0.113.77" };
  for (let i = 0; i < 45; i++) await ask({ body: "{}", headers });
  expect((await ask({ path: "/api/age", headers })).status).toBe(200);
});
