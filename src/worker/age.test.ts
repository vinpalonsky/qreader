import { expect, test, vi } from "vitest";
import { registeredOn } from "./age";

const record = (events: unknown) => vi.fn(async (_: RequestInfo | URL, __?: RequestInit) => Response.json({ events }));
const registered = [{ eventAction: "last changed", eventDate: "2026-01-01T00:00:00Z" }, { eventAction: "registration", eventDate: "2001-01-13T00:12:14Z" }];

test("asks the right registry about the site only", async () => {
  const fetch = record(registered);
  expect(await registeredOn(new URL("https://www.deep.wikipedia.com/private?token=1"), fetch)).toEqual({ registered: "2001-01-13" });
  expect(fetch.mock.calls[0]![0]).toBe("https://rdap.verisign.com/com/v1/domain/wikipedia.com");
});

test("handles endings with two parts", async () => {
  const fetch = record(registered);
  await registeredOn(new URL("https://www.bbc.co.uk/"), fetch);
  expect(fetch.mock.calls[0]![0]).toBe("https://rdap.nominet.uk/uk/domain/bbc.co.uk");
});

test.each(["https://example.io/", "https://example.es/", "https://my-shop.github.io/"])("doesn't ask about %s", async (address) => {
  const fetch = record(registered);
  expect(await registeredOn(new URL(address), fetch)).toEqual({ registered: null });
  expect(fetch).not.toHaveBeenCalled();
});

test.each([
  ["no registration date", record([{ eventAction: "expiration", eventDate: "2030-01-01T00:00:00Z" }])],
  ["a broken date", record([{ eventAction: "registration", eventDate: "soon" }])],
  ["strange content", record("nothing")],
  ["an unknown site", vi.fn(async () => new Response("{}", { status: 404 }))],
  ["no JSON", vi.fn(async () => new Response("<html>"))],
  ["a huge answer", vi.fn(async () => Response.json({ events: registered, more: "a".repeat(600_000) }))],
  ["no answer", vi.fn().mockRejectedValue(new Error("offline"))],
])("%s means the age is unknown", async (_, fetch) => {
  expect(await registeredOn(new URL("https://a.com/"), fetch)).toEqual({ registered: null });
});
