import { parse } from "tldts";

/**
 * The parts of an address that Google Safe Browsing looks up, following
 * https://developers.google.com/safe-browsing/reference/URLs.and.Hashing
 */
export function expressions(url: URL): string[] {
  const host = url.hostname.replace(/^\.+|\.+$/g, "").replace(/\.{2,}/g, ".");
  const path = escape(tidyPath(unescape(url.pathname)));
  const found = new Set<string>();
  for (const h of hosts(host)) for (const p of paths(path, escape(unescape(url.search)))) found.add(h + p);
  return [...found];
}

/** The first 4 bytes of each fingerprint are sent. The rest is only compared here. */
export async function fingerprint(expression: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(expression)));
}

/** The exact host, then the site someone registered with up to three more parts in front. */
function hosts(host: string): string[] {
  const { domain, isIp } = parse(host, { allowPrivateDomains: true });
  if (isIp || !domain || domain === host) return [host];
  const extra = host.slice(0, -domain.length - 1).split(".").slice(-3);
  return [host, domain, ...extra.map((_, i) => `${extra.slice(i).join(".")}.${domain}`)];
}

/** The exact path with and without its question part, then up to four folders from the start. */
function paths(path: string, search: string): string[] {
  const folders = path.split("/").slice(1, -1);
  const starts = ["/"];
  for (const folder of folders.slice(0, 3)) starts.push(`${starts.at(-1)}${folder}/`);
  return [path + search, path, ...starts];
}

/** Undoes %-codes until none are left. Each character stands for one byte. */
function unescape(text: string): string {
  for (;;) {
    const next = text.replace(/%([0-9a-f]{2})/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
    if (next === text) return text;
    text = next;
  }
}

const escape = (text: string) =>
  text.replace(/[^!-~]|[#%]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0")}`);

function tidyPath(path: string): string {
  const parts: string[] = [];
  const all = path.split("/").slice(1);
  for (const [i, part] of all.entries()) {
    const isLast = i === all.length - 1;
    if (part === "..") parts.pop();
    else if (part && part !== ".") parts.push(part);
    if (isLast && (!part || part === "." || part === "..")) parts.push("");
  }
  return `/${parts.join("/")}`;
}
