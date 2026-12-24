import punycode from "punycode/punycode.js";
import { siteOf, type SiteInfo } from "./address";
import { findBrand, isBrandSite, type BrandMatch } from "./lookalike";
import type { Finding, Severity } from "./types";

const RUNS_CODE = ["javascript:", "data:", "vbscript:"];
const RISKY_FILE = /\.(apk|xapk|exe|scr|msi|msix|appx|bat|cmd|vbs|ps1|hta|jar|lnk|iso|dmg|pkg)$/i;
/** For a name or address that ends in a dot and one of these. */
export const isRiskyFile = (name: string) => RISKY_FILE.test(name);

/** Services that turn any link into a short one. */
const SHORTENERS = new Set([
  "bit.ly", "tinyurl.com", "t.co", "goo.gl", "ow.ly", "is.gd", "v.gd", "buff.ly", "rebrand.ly", "cutt.ly", "shorturl.at",
  "rb.gy", "t.ly", "tiny.cc", "qrco.de", "lnkd.in", "s.id", "bl.ink", "dub.sh", "short.io", "soo.gd", "bit.do", "tiny.one",
  "shorturl.com", "qr.page", "l.ead.me", "me-qr.com", "scnv.io", "urlz.fr", "u.to",
]);
/** Short addresses that only lead to one well-known service. */
const SAFE_SHORT_HOSTS = new Set(["maps.app.goo.gl"]);

/** Well-known services where anyone can publish a page or form. */
const ANYONE_CAN_PUBLISH = [
  "docs.google.com", "sites.google.com", "drive.google.com", "forms.gle", "forms.office.com", "forms.cloud.microsoft",
  "typeform.com", "jotform.com", "linktr.ee", "notion.site", "canva.site", "surveymonkey.com",
];

const ORDER: Severity[] = ["strong", "medium", "weak", "info"];

/** Looks for warning signs in the address alone. Never opens or requests anything. */
export function checkAddress(url: URL): Finding[] {
  const findings =
    url.protocol === "http:" || url.protocol === "https:" ? checkWebAddress(url) : [notAWebsite(url.protocol)];
  return worstFirst(findings);
}

export const worstFirst = (findings: Finding[]) =>
  findings.toSorted((a, b) => ORDER.indexOf(a.severity) - ORDER.indexOf(b.severity));

function notAWebsite(protocol: string): Finding {
  return RUNS_CODE.includes(protocol)
    ? {
        id: "runs-code",
        severity: "strong",
        title: "Runs code instead of opening a website",
        detail: "Normal links never do this. Opening it could let someone control the page you’re on.",
      }
    : {
        id: "not-a-website",
        severity: "medium",
        title: "Doesn’t lead to a website",
        detail: "It tries to open something on your own device.",
      };
}

function checkWebAddress(url: URL): Finding[] {
  const host = readable(siteOf(url));
  const findings: Finding[] = [];
  const add = (severity: Severity, id: string, title: string, detail: string) =>
    findings.push({ id, severity, title, detail });

  const brand = host.isIp ? undefined : findBrand(host);
  if (brand) findings.push(describeBrand(brand, host.site));
  const imitates = brand?.how === "lookalike" || brand?.how === "wrong-place";

  if (url.username || url.password) {
    const decoy = decode(url.username);
    const inDisguise = decoy.includes(".") || isBrandSite({ ...host, name: decoy.toLowerCase(), ending: "com", isShared: false });
    add(
      inDisguise ? "strong" : "medium",
      "hidden-destination",
      "Hides where it really goes",
      "Everything before the @ is a decoy.",
    );
  }
  if (host.isIp) {
    add("medium", "raw-ip", "Uses numbers instead of a name", "Real companies almost always use a name, not an address like this.");
  }
  if (!imitates && mixesAlphabets(url.hostname)) {
    add("medium", "mixed-letters", "Mixes letters from different alphabets", "Some letters look the same but aren’t. It’s a way to imitate another site.");
  }
  const file = decode(url.pathname).match(RISKY_FILE);
  if (file) {
    add("medium", "risky-file", "Downloads an app or program", `It leads to a .${file[1]!.toLowerCase()} file, which could harm your device. Install apps only from the official store.`);
  }
  if (SHORTENERS.has(host.site) && !SAFE_SHORT_HOSTS.has(url.hostname)) {
    add("medium", "shortener", "Short link", "It hides where it really goes.");
  }
  if (url.protocol === "http:") {
    add("weak", "no-https", "Connection isn’t protected", "Others on the same network could see or change what you send.");
  }
  if (url.port) {
    add("weak", "odd-port", "Unusual address format", `It uses port ${url.port}, which public websites rarely do.`);
  }
  if (!imitates && host.subdomain.split(".").length >= 4) {
    add("weak", "many-subdomains", "Very long site name", `The part that counts is at the end: ${host.site}.`);
  }
  if (host.isShared || ANYONE_CAN_PUBLISH.some((shared) => url.hostname === shared || url.hostname.endsWith(`.${shared}`))) {
    add("info", "anyone-can-publish", "Anyone can publish here", "The address doesn’t tell you who made this page. Don’t enter passwords or card details.");
  }
  return findings;
}

function describeBrand({ brand, how }: BrandMatch, site: string): Finding {
  const { name } = brand;
  switch (how) {
    case "lookalike":
      return {
        id: "imitates-brand",
        severity: "strong",
        title: `Pretends to be ${name}`,
        detail: `The name uses lookalike letters. It isn’t ${name}’s site.`,
      };
    case "wrong-place":
      return {
        id: "imitates-brand",
        severity: "strong",
        title: `Pretends to be ${name}`,
        detail: `The name is there, but it isn’t ${name}’s site.`,
      };
    case "misspelled":
      return {
        id: "misspells-brand",
        severity: "medium",
        title: `Looks like a misspelled ${name}`,
        detail: `If you expected ${name}, this isn’t it.`,
      };
    case "unusual-ending":
      return {
        id: "brand-unusual-ending",
        severity: "medium",
        title: `Unusual address for ${name}`,
        detail: `We don’t know ${site} as a ${name} site.`,
      };
    case "mentioned":
      return {
        id: "mentions-brand",
        severity: "weak",
        title: `Mentions ${name}`,
        detail: `The name is there, but as far as we know this isn’t ${name}’s site.`,
      };
  }
}

/** Turns `xn--` names back into the letters people would see. */
function readable(host: SiteInfo): SiteInfo {
  return { ...host, name: punycode.toUnicode(host.name), subdomain: punycode.toUnicode(host.subdomain) };
}

function mixesAlphabets(hostname: string): boolean {
  return punycode
    .toUnicode(hostname)
    .split(".")
    .some((label) => /\p{Script=Latin}/u.test(label) && /[\p{Script=Cyrillic}\p{Script=Greek}\p{Script=Armenian}]/u.test(label));
}

function decode(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}
