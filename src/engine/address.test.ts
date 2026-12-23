import { describe, expect, test } from "vitest";
import { takeApart } from "./address";

describe("takeApart", () => {
  test.each([
    ["https://paypal.com.account-check.example/verify", "https://paypal.com.", "account-check.example", "/verify"],
    ["https://www.amazon.co.uk/dp/1?a=b#c", "https://www.", "amazon.co.uk", "/dp/1?a=b#c"],
    ["https://example.com:8443/", "https://", "example.com", ":8443/"],
    ["https://paypal.com@evil.example/", "https://paypal.com@", "evil.example", "/"],
    ["http://203.0.113.7/login", "http://", "203.0.113.7", "/login"],
    ["http://[2001:db8::1]/a", "http://", "[2001:db8::1]", "/a"],
    ["https://someone.github.io/page", "https://", "someone.github.io", "/page"],
    ["http://localhost:3000/", "http://", "localhost", ":3000/"],
    ["javascript:alert(1)", "javascript:alert(1)", "", ""],
  ])("%s", (href, before, site, after) => {
    expect(takeApart(new URL(href))).toEqual({ before, site, after });
  });

  test("is not fooled by the site's name appearing earlier", () => {
    expect(takeApart(new URL("https://evil.example.evil.example/evil.example"))).toEqual({
      before: "https://evil.example.",
      site: "evil.example",
      after: "/evil.example",
    });
  });
});
