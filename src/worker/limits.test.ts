import { expect, test } from "vitest";
import { visitorOf } from "./limits";

const from = (ip?: string) =>
  visitorOf(new Request("https://qreader.example.com/", { headers: ip ? { "cf-connecting-ip": ip } : {} }));

test("tells visitors apart by their network address", () => {
  expect(from("203.0.113.7")).toBe("203.0.113.7");
  expect(from("203.0.113.7")).not.toBe(from("203.0.113.8"));
});

test("treats all addresses of one home as one visitor", () => {
  // One home gets billions of IPv6 addresses, so counting each would make the limit useless.
  expect(from("2001:db8:1:2::1")).toBe(from("2001:db8:1:2:ffff:1:2:3"));
  expect(from("2001:db8:1:2::1")).not.toBe(from("2001:db8:1:3::1"));
  expect(from("2001:db8::1")).toBe(from("2001:0db8:0000:0000:0000:0000:0000:0002"));
});

test("still limits visitors it can't identify", () => expect(from()).toBe("unknown"));
