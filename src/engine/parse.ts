import type { ParsedInput } from "./types";

/** Spaces, control characters and characters that take no visible space. */
const INVISIBLE_EDGES =
  /^[\s\p{Cc}\u200B-\u200F\u2028-\u202E\u2060-\u2069\uFEFF]+|[\s\p{Cc}\u200B-\u200F\u2028-\u202E\u2060-\u2069\uFEFF]+$/gu;

/** `example.com`, `example.com:8080/a` or `203.0.113.7`, typed without `https://`. */
const BARE_ADDRESS =
  /^(?:(?:[\p{L}\p{N}_-]+\.)+(?=[\p{L}\p{N}-]*\p{L})[\p{L}\p{N}-]{2,}|(?:\d{1,3}\.){3}\d{1,3})\.?(?::\d+)?(?:[/?#]\S*)?$/u;

const LINK_IN_TEXT = /https?:\/\/[^\s<>"]+/giu;

/** Not web pages, but a browser would open them, so they go through the checks. */
const BROWSER_SCHEMES = /^(?:https?|javascript|data|vbscript|file|blob):/i;

const OTHER_KINDS: [pattern: RegExp, label: string][] = [
  [/^wifi:/i, "Wi-Fi network"],
  [/^tel:/i, "Phone number"],
  [/^(?:sms|smsto|mms|mmsto):/i, "Text message"],
  [/^(?:mailto|matmsg):/i, "Email"],
  [/^[^\s@:/]+@[^\s@:/]+\.[^\s@:/]+$/, "Email"],
  [/^geo:/i, "Location"],
  [/^(?:begin:vcard|mecard:)/i, "Contact card"],
  [/^begin:(?:vevent|vcalendar)/i, "Calendar event"],
  [/^(?:bitcoin|ethereum|lightning|litecoin|upi):/i, "Payment request"],
];

/** Works out what a scanned, pasted or uploaded text is. Never opens or requests anything. */
export function parseInput(raw: string): ParsedInput {
  const text = raw.replace(INVISIBLE_EDGES, "");
  const other = (label: string): ParsedInput => ({ kind: "other", raw, label });
  const link = (address: string): ParsedInput => {
    try {
      return { kind: "link", raw, url: new URL(address) };
    } catch {
      return other("Broken link");
    }
  };

  if (!text) return other("Nothing");

  const known = OTHER_KINDS.find(([pattern]) => pattern.test(text));
  if (known) return other(known[1]);

  if (BARE_ADDRESS.test(text)) return link(`https://${text}`);
  if (BROWSER_SCHEMES.test(text) && !(/^https?:/i.test(text) && /\s/.test(text))) return link(text);
  if (/^[a-z][a-z0-9+.-]*:\S/i.test(text) && !/\s/.test(text)) return other("App link");

  const links = [...text.matchAll(LINK_IN_TEXT)].map(([found]) => withoutSentenceEnd(found));
  if (links.length > 1) return other("Text with several links");
  return links[0] ? link(links[0]) : other("Plain text");
}

/** Drops the punctuation that ends a sentence, and a closing bracket the link didn't open. */
function withoutSentenceEnd(link: string): string {
  let end = link.length;
  for (; end > 0; end--) {
    const last = link[end - 1]!;
    const kept = link.slice(0, end);
    const unopened = last === ")" && kept.split(")").length > kept.split("(").length;
    if (!/[.,;:!?'\]]/.test(last) && !unopened) break;
  }
  return link.slice(0, end);
}
