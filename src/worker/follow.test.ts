import { describe, expect, test, vi } from "vitest";
import { followRedirects } from "./follow";

type Answer = Response | Error | "hang";

/** A tiny internet: each address gives one answer. */
function internet(pages: Record<string, () => Answer>) {
  return vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const answer = pages[String(input)]?.() ?? new Error("no such site");
    if (answer === "hang") {
      return new Promise<Response>((_, reject) => {
        init!.signal!.addEventListener("abort", () => reject(init!.signal!.reason));
      });
    }
    if (answer instanceof Error) throw answer;
    return answer;
  });
}
const redirect = (to: string, status = 302) => () => new Response(null, { status, headers: { location: to } });
const page = () => new Response("hello");
const follow = (start: string, fetch: ReturnType<typeof internet>, extra = {}) =>
  followRedirects(new URL(start), { ownHost: "qreader.example.com", mayVisit: async () => true, fetch, ...extra });

describe("followRedirects", () => {
  test("arrives at once without redirects", async () => {
    expect(await follow("https://a.com/", internet({ "https://a.com/": page }))).toEqual({
      ending: "arrived",
      status: 200,
      steps: ["https://a.com/"],
    });
  });

  test("follows every kind of redirect, also relative ones", async () => {
    const fetch = internet({
      "https://a.com/": redirect("/b", 301),
      "https://a.com/b": redirect("//b.com/", 303),
      "https://b.com/": redirect("https://c.com/", 307),
      "https://c.com/": redirect("https://d.com/", 308),
      "https://d.com/": page,
    });
    const journey = await follow("https://a.com/", fetch);
    expect(journey.ending).toBe("arrived");
    expect(journey.steps).toEqual(["https://a.com/", "https://a.com/b", "https://b.com/", "https://c.com/", "https://d.com/"]);
  });

  test.each([
    ["http://169.254.169.254/latest/meta-data/", "not-public"],
    ["http://localhost:8080/", "not-public"],
    ["file:///etc/passwd", "not-a-website"],
    ["https://qreader.example.com/api/check", "own-site"],
    ["https://b.com:22/", "odd-port"],
  ])("stops before a redirect to %s", async (to, refused) => {
    const fetch = internet({ "https://a.com/": redirect(to) });
    expect(await follow("https://a.com/", fetch)).toMatchObject({ ending: "refused", refused, steps: ["https://a.com/", to] });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  test("refuses a private start without visiting it", async () => {
    const fetch = internet({});
    expect(await follow("http://10.0.0.1/", fetch)).toMatchObject({ ending: "refused", refused: "not-public" });
    expect(fetch).not.toHaveBeenCalled();
  });

  test("gives up after 8 redirects", async () => {
    const fetch = internet({ "https://a.com/": redirect("https://a.com/") });
    const journey = await follow("https://a.com/", fetch);
    expect(journey.ending).toBe("too-many-redirects");
    expect(fetch).toHaveBeenCalledTimes(9);
  });

  test("gives up on a site that never answers", async () => {
    const fetch = internet({ "https://a.com/": () => "hang" });
    expect(await follow("https://a.com/", fetch, { stepTime: 30 })).toMatchObject({ ending: "too-slow" });
  });

  test("gives up when many slow steps add up", async () => {
    const slow = vi.fn(async () => {
      await new Promise((done) => setTimeout(done, 25));
      return redirect("https://a.com/")();
    });
    expect(await follow("https://a.com/", slow as never, { stepTime: 1000, totalTime: 60 })).toMatchObject({ ending: "too-slow" });
    expect(slow.mock.calls.length).toBeLessThan(5);
  });

  test("never reads an endless page", async () => {
    let stopped = false;
    const endless = () =>
      new Response(new ReadableStream({ pull: (c) => c.enqueue(new Uint8Array(1024)), cancel: () => void (stopped = true) }));
    expect(await follow("https://a.com/", internet({ "https://a.com/": endless }))).toMatchObject({ ending: "arrived" });
    expect(stopped).toBe(true);
  });

  test("says when a site can't be reached", async () => {
    expect(await follow("https://a.com/", internet({}))).toMatchObject({ ending: "unreachable" });
    // Cloudflare answers 530 when a name doesn't exist or leads to a private address.
    const fetch = internet({ "https://a.com/": () => new Response("error 1016", { status: 530 }) });
    expect(await follow("https://a.com/", fetch)).toMatchObject({ ending: "unreachable" });
    const broken = internet({ "https://a.com/": redirect("https://") });
    expect(await follow("https://a.com/", broken)).toMatchObject({ ending: "unreachable" });
  });

  test("stops when a site gets too many visits", async () => {
    const visited: string[] = [];
    const mayVisit = async (site: string) => visited.push(site) < 2;
    const fetch = internet({ "https://www.a.com/": redirect("https://b.com/"), "https://b.com/": page });
    expect(await follow("https://www.a.com/", fetch, { mayVisit })).toMatchObject({ ending: "busy" });
    expect(visited).toEqual(["a.com", "b.com"]);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  test("sends no password and names itself", async () => {
    const fetch = internet({ "https://a.com/": page });
    await follow("https://ana:secret@a.com/", fetch);
    const [address, init] = fetch.mock.calls[0]!;
    expect(String(address)).toBe("https://a.com/");
    expect(init).toMatchObject({ redirect: "manual" });
    expect(Object.keys(init!.headers!)).toEqual(["accept", "user-agent"]);
  });
});

test.each([521, 522, 523, 525, 526, 530])("Cloudflare's own error %d means the site can't be reached", async (status) => {
  const fetch = async () => new Response("", { status });
  const journey = await followRedirects(new URL("https://a.com/"), { ownHost: "qreader.example.com", mayVisit: async () => true, fetch });
  expect(journey).toEqual({ ending: "unreachable", steps: ["https://a.com/"] });
});
