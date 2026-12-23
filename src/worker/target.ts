import { parse } from "tldts";

export type Refusal = "not-a-website" | "odd-port" | "not-public" | "too-long" | "own-site";

/** An empty port is the normal one: 80 for http, 443 for https. */
const PORTS = new Set(["", "80", "443", "8080", "8443"]);
const LONGEST = 2048;
/** Endings on the public list that never lead to a public website. */
const NOT_WEB = /\.(?:arpa|onion)$/;

/**
 * Decides whether our server may visit an address. Call it for every redirect step too:
 * a public site can redirect to a private one.
 *
 * Cloudflare also refuses names that lead to private addresses, which can't be seen here.
 */
export function checkTarget(address: string, ownHost: string): { url: URL } | { refused: Refusal } {
  if (address.length > LONGEST) return { refused: "too-long" };
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return { refused: "not-a-website" };
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return { refused: "not-a-website" };

  // The URL parser already turned every spelling of a number address into the normal one.
  const host = url.hostname.replace(/\.$/, "");
  if (host === ownHost) return { refused: "own-site" };
  const { isIp, isIcann, domain } = parse(host);
  if (isIp || !isIcann || !domain || NOT_WEB.test(host)) return { refused: "not-public" };
  if (!PORTS.has(url.port)) return { refused: "odd-port" };

  url.username = "";
  url.password = "";
  return { url };
}
