import { describe, expect, test } from "vitest";
import { parseInput } from "./parse";

/** The address a text leads to, or a readable note when it isn't a link. */
const linkIn = (text: string) => {
  const input = parseInput(text);
  return input.kind === "link" ? input.url.href : `not a link: ${input.label}`;
};
const labelOf = (text: string) => {
  const input = parseInput(text);
  return input.kind === "other" ? input.label : `link: ${input.url.href}`;
};

describe("links", () => {
  test.each([
    ["https://example.com/a", "https://example.com/a"],
    ["HTTP://EXAMPLE.COM/Menu", "http://example.com/Menu"],
    ["example.com/a", "https://example.com/a"],
    ["www.example.com", "https://www.example.com/"],
    ["example.com:8080/a", "https://example.com:8080/a"],
    ["españa.example/ñ", "https://xn--espaa-rta.example/%C3%B1"],
    ["203.0.113.7/login", "https://203.0.113.7/login"],
  ])("%s", (text, href) => {
    expect(linkIn(text)).toBe(href);
  });

  test("ignores spaces, line breaks and invisible characters around the link", () => {
    expect(linkIn("\u200B \n https://example.com/a\u00A0\uFEFF\n")).toBe("https://example.com/a");
  });

  test("finds the one link inside a pasted message", () => {
    expect(linkIn("Your parcel is waiting: https://example.com/pay. Reply STOP")).toBe("https://example.com/pay");
    expect(linkIn("Pay here (https://example.com/a_(b))")).toBe("https://example.com/a_(b)");
  });

  test.each(["javascript:alert(1)", "data:text/html,<b>x</b>", "file:///etc/passwd", "vbscript:x"])(
    "keeps %s as a link, so the checks can flag it",
    (text) => {
      expect(parseInput(text).kind).toBe("link");
    },
  );

  test("keeps the text exactly as it was received", () => {
    expect(parseInput(" example.com ").raw).toBe(" example.com ");
  });
});

describe("everything else", () => {
  test.each([
    ["WIFI:S:Cafe;T:WPA;P:secret;;", "Wi-Fi network"],
    ["tel:+15550100", "Phone number"],
    ["SMSTO:+15550100:hello", "Text message"],
    ["sms:+15550100", "Text message"],
    ["mailto:a@example.com", "Email"],
    ["a@example.com", "Email"],
    ["geo:40.7,-74.0", "Location"],
    ["BEGIN:VCARD\nFN:Ana\nEND:VCARD", "Contact card"],
    ["MECARD:N:Ana;;", "Contact card"],
    ["BEGIN:VEVENT\nSUMMARY:x\nEND:VEVENT", "Calendar event"],
    ["bitcoin:1BoatSLRHtKNngkdXEeobR76b53LETtpyT", "Payment request"],
    ["whatsapp://send?text=https://example.com", "App link"],
    ["Table 12", "Plain text"],
    ["3.14", "Plain text"],
    ["Hello. World", "Plain text"],
    ["https://a.example and https://b.example", "Text with several links"],
    ["https://", "Broken link"],
    ["", "Nothing"],
    [" \u200B ", "Nothing"],
  ])("%j is %s", (text, label) => {
    expect(labelOf(text)).toBe(label);
  });
});
