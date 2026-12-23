import { expect, test } from "vitest";
import { expressions } from "./fingerprints";

const of = (address: string) => expressions(new URL(address)).sort();

// The examples from Google's documentation.
test.each<[string, string[]]>([
  ["http://a.b.com/1/2.html?param=1", [
    "a.b.com/1/2.html?param=1", "a.b.com/1/2.html", "a.b.com/", "a.b.com/1/",
    "b.com/1/2.html?param=1", "b.com/1/2.html", "b.com/", "b.com/1/",
  ]],
  ["http://a.b.c.d.e.f.com/1.html", [
    "a.b.c.d.e.f.com/1.html", "a.b.c.d.e.f.com/", "c.d.e.f.com/1.html", "c.d.e.f.com/", "d.e.f.com/1.html",
    "d.e.f.com/", "e.f.com/1.html", "e.f.com/", "f.com/1.html", "f.com/",
  ]],
  ["http://1.2.3.4/1/", ["1.2.3.4/1/", "1.2.3.4/"]],
  ["http://example.co.uk/1", ["example.co.uk/1", "example.co.uk/"]],
])("%s", (address, expected) => expect(of(address)).toEqual(expected.sort()));

test("ignores the port, the login and the part after #", () => {
  expect(of("https://ana:pw@b.com:8443/x#y")).toEqual(of("http://b.com/x"));
});

test.each([
  ["http://host.com/%25%32%35", "host.com/%25"],
  ["http://host.com/%2525252525252525", "host.com/%25"],
  ["http://host.com/asdf%25%32%35asd", "host.com/asdf%25asd"],
  ["http://host.com/%%%25%32%35asd%%", "host.com/%25%25%25asd%25%25"],
  ["http://host.com/a//b/%2e%2e/c", "host.com/a/c"],
  ["http://host.com/caf%c3%a9", "host.com/caf%C3%A9"],
  ["http://host.com/a?u=http://x.com//y", "host.com/a?u=http://x.com//y"],
  ["http://host.com./a", "host.com/a"],
])("writes %s the way Google does", (address, expected) => expect(expressions(new URL(address))[0]).toBe(expected));

test("never makes more than 30, even for long paths", () => {
  expect(of("https://a.b.c.d.e.f.com/1/2/3/4/5/6/7/8/9.html?q=1")).toHaveLength(30);
});
