import { expect, test, vi } from "vitest";
import { registeredOn } from "./age";
import { askJson } from "./ask";
import { followRedirects } from "./follow";

const lost = () => new Error("Network connection lost.");

test("asks once more when the connection drops", async () => {
  const fetch = vi.fn().mockRejectedValueOnce(lost()).mockResolvedValueOnce(Response.json({ fine: true }));
  expect(await askJson("https://list.com/", {}, 1000, fetch)).toEqual({ fine: true });
  expect(fetch).toHaveBeenCalledTimes(2);
});

test("gives up after the second time", async () => {
  const fetch = vi.fn().mockRejectedValue(lost());
  await expect(askJson("https://list.com/", {}, 1000, fetch)).rejects.toThrow("lost");
  expect(fetch).toHaveBeenCalledTimes(2);
});

test("doesn't repeat a question that was answered, even badly", async () => {
  const fetch = vi.fn(async () => new Response("busy", { status: 503 }));
  await expect(askJson("https://list.com/", {}, 1000, fetch)).rejects.toThrow("503");
  expect(fetch).toHaveBeenCalledTimes(1);
});

test("doesn't start again when the time is up", async () => {
  const fetch = vi.fn((_: RequestInfo | URL, init?: RequestInit) =>
    new Promise<Response>((_, fail) => init!.signal!.addEventListener("abort", () => fail(new Error("timeout")))),
  );
  await expect(askJson("https://list.com/", {}, 20, fetch)).rejects.toThrow("timeout");
  expect(fetch).toHaveBeenCalledTimes(1);
});

test("the site age survives a dropped connection too", async () => {
  const record = { events: [{ eventAction: "registration", eventDate: "2001-01-13T00:00:00Z" }] };
  const fetch = vi.fn().mockRejectedValueOnce(lost()).mockResolvedValueOnce(Response.json(record));
  expect(await registeredOn(new URL("https://a.com/"), fetch)).toEqual({ registered: "2001-01-13" });
});

test("a link is never visited twice, because it may work only once", async () => {
  const fetch = vi.fn().mockRejectedValue(lost());
  await followRedirects(new URL("https://a.com/"), { ownHost: "q.example.com", mayVisit: async () => true, fetch });
  expect(fetch).toHaveBeenCalledTimes(1);
});
