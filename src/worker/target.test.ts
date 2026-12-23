import { describe, expect, test } from "vitest";
import { checkTarget } from "./target";

const check = (address: string) => {
  const target = checkTarget(address, "qreader.example.com");
  return "refused" in target ? target.refused : target.url.href;
};

describe("checkTarget", () => {
  test.each([
    ["https://example.com/menu?table=4", "https://example.com/menu?table=4"],
    ["http://example.com:8080/", "http://example.com:8080/"],
    ["https://bücher.de/", "https://xn--bcher-kva.de/"],
    ["https://my-shop.github.io/", "https://my-shop.github.io/"],
  ])("allows %s", (address, href) => expect(check(address)).toBe(href));

  test("drops user names and passwords", () => {
    expect(check("https://ana:secret@example.com/a")).toBe("https://example.com/a");
  });

  test.each([
    ["ftp://example.com/", "not-a-website"],
    ["file:///etc/passwd", "not-a-website"],
    ["javascript:alert(1)", "not-a-website"],
    ["data:text/html,hi", "not-a-website"],
    ["not an address", "not-a-website"],
    ["https://example.com:22/", "odd-port"],
    ["http://example.com:6379/", "odd-port"],
    [`https://example.com/${"a".repeat(2100)}`, "too-long"],
    ["https://qreader.example.com/api/check", "own-site"],
    ["https://QREADER.example.com./", "own-site"],
  ])("refuses %s", (address, reason) => expect(check(address)).toBe(reason));

  test.each([
    // The same private computer, spelled in different ways.
    "http://127.0.0.1/", "http://127.1/", "http://2130706433/", "http://0x7f.0.0.1/", "http://0177.0.0.1/", "http://127.0.0.1./",
    "http://[::1]/", "http://[::ffff:127.0.0.1]/", "http://①②⑦.0.0.1/", "http://localhost/", "http://LOCALHOST./", "http://a.localhost/",
    // Private networks and cloud settings.
    "http://10.0.0.1/", "http://192.168.1.1/", "http://169.254.169.254/latest/meta-data/", "http://[fd00::1]/",
    "http://metadata.google.internal/", "http://router/", "http://printer.local/", "http://nas.lan/", "http://db.corp/",
    "http://router.home.arpa/", "http://hidden.onion/",
    // Public number addresses can't be visited from Cloudflare either.
    "http://8.8.8.8/",
    // Endings nobody can register.
    "http://shop.example/", "http://shop.test/", "http://shop.invalid/", "http://com/", "http://co.uk/",
  ])("refuses the non-public address %s", (address) => expect(check(address)).toBe("not-public"));
});
