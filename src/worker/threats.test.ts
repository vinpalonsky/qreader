import { describe, expect, test, vi } from "vitest";
import { askGoogle, askUrlhaus } from "./threats";

const URLS = [new URL("https://bad.com/login")];
const hashOf = async (text: string) => {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return new Uint8Array(hash).toBase64();
};
const answer = (content: unknown, status = 200) => vi.fn(async (_: RequestInfo | URL, __?: RequestInit) => Response.json(content, { status }));
const match = async (text: string, ...details: object[]) => ({ fullHashes: [{ fullHash: await hashOf(text), fullHashDetails: details }], cacheDuration: "300s" });

describe("askGoogle", () => {
  test("sends only short fingerprints, and keeps the key out of the address", async () => {
    const fetch = answer({ cacheDuration: "300s" });
    expect(await askGoogle(URLS, "secret-key", fetch)).toEqual([]);
    const [address, init] = fetch.mock.calls[0]!;
    const asked = new URL(String(address));
    expect(asked.origin + asked.pathname).toBe("https://safebrowsing.googleapis.com/v5/hashes:search");
    expect(asked.searchParams.getAll("hashPrefixes")).toHaveLength(2);
    for (const prefix of asked.searchParams.getAll("hashPrefixes")) expect(atob(prefix)).toHaveLength(4);
    expect(String(address)).not.toMatch(/bad\.com|secret-key/);
    expect(new Headers(init!.headers).get("x-goog-api-key")).toBe("secret-key");
  });

  test.each(["bad.com/login", "bad.com/"])("reports a match on %s", async (text) => {
    expect(await askGoogle(URLS, "k", answer(await match(text, { threatType: "SOCIAL_ENGINEERING" })))).toEqual(["scam"]);
  });

  test("reports each kind of threat once", async () => {
    const content = await match("bad.com/", { threatType: "MALWARE" }, { threatType: "UNWANTED_SOFTWARE" }, { threatType: "POTENTIALLY_HARMFUL_APPLICATION" });
    expect(await askGoogle(URLS, "k", answer(content))).toEqual(["software", "app"]);
  });

  test("ignores another address with the same short fingerprint", async () => {
    expect(await askGoogle(URLS, "k", answer(await match("other.com/", { threatType: "MALWARE" })))).toEqual([]);
  });

  test("ignores test entries, frame-only entries and kinds it doesn't know", async () => {
    const content = await match(
      "bad.com/",
      { threatType: "MALWARE", attributes: ["CANARY"] },
      { threatType: "MALWARE", attributes: ["FRAME_ONLY"] },
      { threatType: "MALWARE", attributes: ["SOMETHING_NEW"] },
      { threatType: "SOMETHING_NEW" },
    );
    expect(await askGoogle(URLS, "k", answer(content))).toEqual([]);
  });

  test("a failure is never 'no threats'", async () => {
    expect(await askGoogle(URLS, undefined, answer({}))).toBeUndefined();
    expect(await askGoogle(URLS, "k", answer({ error: "quota" }, 429))).toBeUndefined();
    expect(await askGoogle(URLS, "k", vi.fn(async () => new Response("not json")))).toBeUndefined();
    expect(await askGoogle(URLS, "k", vi.fn().mockRejectedValue(new Error("offline")))).toBeUndefined();
  });
});

describe("askUrlhaus", () => {
  test("asks about the address with the key in a header", async () => {
    const fetch = answer({ query_status: "no_results" });
    expect(await askUrlhaus(URLS, "secret-key", fetch)).toBe("clear");
    const [address, init] = fetch.mock.calls[0]!;
    expect(address).toBe("https://urlhaus-api.abuse.ch/v1/url/");
    expect(String(init!.body)).toBe("url=https%3A%2F%2Fbad.com%2Flogin");
    expect(new Headers(init!.headers).get("auth-key")).toBe("secret-key");
  });

  test.each([["online", "active"], ["unknown", "past"], ["offline", "past"]])("%s means %s", async (url_status, expected) => {
    expect(await askUrlhaus(URLS, "k", answer({ query_status: "ok", url_status }))).toBe(expected);
  });

  test("the worst of several addresses counts, even when one question fails", async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json({ query_status: "no_results" }))
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(Response.json({ query_status: "ok", url_status: "online" }));
    expect(await askUrlhaus([...URLS, new URL("https://b.com/"), new URL("https://c.com/")], "k", fetch)).toBe("active");
  });

  test("a failure is never 'clear'", async () => {
    expect(await askUrlhaus(URLS, undefined, answer({}))).toBeUndefined();
    expect(await askUrlhaus(URLS, "k", answer({}, 403))).toBeUndefined();
    expect(await askUrlhaus(URLS, "k", answer({ query_status: "invalid_url" }))).toBeUndefined();
    const half = vi.fn().mockResolvedValueOnce(Response.json({ query_status: "no_results" })).mockRejectedValueOnce(new Error("offline"));
    expect(await askUrlhaus([...URLS, new URL("https://b.com/")], "k", half)).toBeUndefined();
  });
});
