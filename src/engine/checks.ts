import punycode from "punycode/punycode.js";
import { siteOf, type SiteInfo } from "./address";
import { BAIT_WORDS } from "./brands";
import { say } from "./language";
import { brandInTitle, findBrand, isBrandSite, type BrandMatch } from "./lookalike";
import type { Finding, Severity } from "./types";

const RUNS_CODE = ["javascript:", "data:", "vbscript:"];
const RISKY_FILE = /\.(apk|xapk|exe|scr|msi|msix|appx|bat|cmd|vbs|ps1|hta|jar|lnk|iso|dmg|pkg)$/i;
/** For a name or address that ends in a dot and one of these. */
export const isRiskyFile = (name: string) => RISKY_FILE.test(name);

/** Services that turn any link into a short one. */
const SHORTENERS = new Set([
  "bit.ly", "tinyurl.com", "t.co", "goo.gl", "ow.ly", "is.gd", "v.gd", "buff.ly", "rebrand.ly", "cutt.ly", "shorturl.at",
  "rb.gy", "t.ly", "tiny.cc", "qrco.de", "lnkd.in", "s.id", "bl.ink", "dub.sh", "short.io", "soo.gd", "bit.do", "tiny.one",
  "u.gy", "urlto.me", "shorturl.com", "qr.page", "l.ead.me", "me-qr.com", "scnv.io", "urlz.fr", "u.to",
]);
/** Short addresses that only lead to one well-known service. */
const SAFE_SHORT_HOSTS = new Set(["maps.app.goo.gl"]);

/** Well-known services where anyone can publish a page or form. */
const ANYONE_CAN_PUBLISH = [
  "docs.google.com", "sites.google.com", "drive.google.com", "forms.gle", "forms.office.com", "forms.cloud.microsoft",
  "typeform.com", "jotform.com", "linktr.ee", "notion.site", "canva.site", "surveymonkey.com",
];

/**
 * Free hosting that gives anyone an address within minutes, without asking who they are.
 * In the accuracy test, about half of the recent scams were on services like these.
 */
const ANONYMOUS_HOSTS = [
  "pages.dev", "workers.dev", "r2.dev", "vercel.app", "netlify.app", "web.app", "firebaseapp.com", "onrender.com", "fly.dev",
  "up.railway.app", "herokuapp.com", "glitch.me", "replit.app", "repl.co", "surge.sh", "wasmer.app", "pinme.dev", "lovable.app",
  "framer.app", "framer.website", "framer.ai", "gitbook.io", "weeblysite.com", "trycloudflare.com", "ngrok-free.app", "ngrok.app",
];
/** Our own page, so that QReader doesn't warn about itself. */
const OUR_HOST = "qreader.vpalonsky.workers.dev";

/** Cheap endings that scams use far more often than other sites do. */
const CHEAP_ENDINGS = new Set([
  "top", "click", "cc", "bond", "help", "icu", "cfd", "sbs", "cyou", "buzz", "rest", "lol", "vip", "win", "loan", "monster", "quest",
  "autos", "hair", "skin", "beauty", "mom", "pics",
]);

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
        title: say("Runs code instead of opening a website"),
        detail: say("Normal links never do this. Opening it could let someone control the page you’re on."),
      }
    : {
        id: "not-a-website",
        severity: "medium",
        title: say("Doesn’t lead to a website"),
        detail: say("It tries to open something on your own device."),
      };
}

function checkWebAddress(url: URL): Finding[] {
  const host = readable(siteOf(url));
  const findings: Finding[] = [];
  const add = (severity: Severity, id: string, title: string, detail: string) =>
    findings.push({ id, severity, title, detail });

  const isUnder = (services: string[]) => services.some((one) => url.hostname === one || url.hostname.endsWith(`.${one}`));

  const brand = host.isIp ? undefined : (findBrand(host) ?? brandInSharedPath(url, host));
  if (brand) findings.push(describeBrand(brand, host));
  const imitates = brand?.how === "lookalike" || brand?.how === "wrong-place";

  if (url.username || url.password) {
    const decoy = decode(url.username);
    const inDisguise = decoy.includes(".") || isBrandSite({ ...host, name: decoy.toLowerCase(), ending: "com", isShared: false });
    add(
      inDisguise ? "strong" : "medium",
      "hidden-destination",
      say("Hides where it really goes"),
      say("Everything before the @ is a decoy."),
    );
  }
  if (host.isIp) {
    add("medium", "raw-ip", say("Uses numbers instead of a name"), say("Real companies almost always use a name, not an address like this."));
  }
  if (!imitates && mixesAlphabets(url.hostname)) {
    add("medium", "mixed-letters", say("Mixes letters from different alphabets"), say("Some letters look the same but aren’t. It’s a way to imitate another site."));
  }
  if (hasServerNumber(url.hostname)) {
    add("medium", "server-address", say("Uses a server’s number as its name"), say("Real companies use their own name. Addresses like this are often temporary."));
  }
  if (isUnder(ANONYMOUS_HOSTS) && !ANONYMOUS_HOSTS.includes(url.hostname) && url.hostname !== OUR_HOST && !imitates) {
    add("medium", "anonymous-host", say("Free address without a known owner"), say("Anyone can get one in minutes, and many scams do. Don’t enter passwords or card details."));
  }
  const file = decode(url.pathname).match(RISKY_FILE);
  if (file && !isServerProgram(url)) {
    add("medium", "risky-file", say("Downloads an app or program"), say("It leads to a .{file} file, which could harm your device. Install apps only from the official store.", { file: file[1]!.toLowerCase() }));
  }
  if (SHORTENERS.has(host.site) && !SAFE_SHORT_HOSTS.has(url.hostname) && url.pathname !== "/") {
    add("medium", "shortener", say("Short link"), say("It hides where it really goes."));
  }
  if (url.protocol === "http:") {
    add("weak", "no-https", say("Connection isn’t protected"), say("Others on the same network could see or change what you send."));
  }
  if (url.port) {
    add("weak", "odd-port", say("Unusual address format"), say("It uses port {port}, which public websites rarely do.", { port: url.port }));
  }
  if (!imitates && host.subdomain.split(".").length >= 4) {
    add("weak", "many-subdomains", say("Very long site name"), say("The part that counts is at the end: {site}.", { site: host.site }));
  }
  if (CHEAP_ENDINGS.has(host.ending)) {
    add("weak", "cheap-ending", say("Ends in .{ending}", { ending: host.ending }), say("Scams use this ending more often than most."));
  }
  const [first, second] = new Set(`${host.subdomain}.${host.name}`.split(/[.-]/).filter((word) => BAIT_WORDS.includes(word)));
  if (!imitates && first && second) {
    add("weak", "official-words", say("Tries to sound official"), say("Words like “{first}” and “{second}” prove nothing. Anyone can put them in an address.", { first, second }));
  }
  if (url.hostname !== OUR_HOST && (imitates || !isUnder(ANONYMOUS_HOSTS)) && (host.isShared || isUnder(ANYONE_CAN_PUBLISH))) {
    add("info", "anyone-can-publish", say("Anyone can publish here"), say("The address doesn’t tell you who made this page. Don’t enter passwords or card details."));
  }
  return findings;
}

/** `someone.github.io/amazon-login`: on a shared service, the name that matters can come after the host. */
function brandInSharedPath(url: URL, host: SiteInfo): BrandMatch | undefined {
  const brand = host.isShared ? brandInTitle(decode(url.pathname), host) : undefined;
  return brand && { brand, how: "mentioned" };
}

/** `login-203-0-113-7.example.com` or `203-0-113-7.sslip.io`. */
function hasServerNumber(hostname: string): boolean {
  const [, ...numbers] = hostname.match(/(?:^|[a-z.]-?)(\d{1,3})-(\d{1,3})-(\d{1,3})-(\d{1,3})(?=[.-])/) ?? [];
  return numbers.length === 4 && numbers.every((number) => Number(number) < 256 && !/^0\d/.test(number));
}

/** Old websites run a program on their server to show a page: `/cgi/view.exe?id=1`. */
const isServerProgram = ({ pathname, search }: URL) =>
  search.includes("=") && (/\.cmd$/i.test(pathname) || /\/[^/]*cgi[^/]*\//i.test(pathname));

function describeBrand({ brand, how }: BrandMatch, { site, isShared }: SiteInfo): Finding {
  const { name } = brand;
  switch (how) {
    case "lookalike":
      return {
        id: "imitates-brand",
        severity: "strong",
        title: say("Pretends to be {name}", { name }),
        detail: say("The name uses lookalike letters. It isn’t {name}’s site.", { name }),
      };
    case "wrong-place":
      return {
        id: "imitates-brand",
        severity: "strong",
        title: say("Pretends to be {name}", { name }),
        detail: say("The name is there, but it isn’t {name}’s site.", { name }),
      };
    case "misspelled":
      return {
        id: "misspells-brand",
        severity: "medium",
        title: say("Looks like a misspelled {name}", { name }),
        detail: say("If you expected {name}, this isn’t it.", { name }),
      };
    case "unusual-ending":
      return {
        id: "brand-unusual-ending",
        severity: "medium",
        title: say("Unusual address for {name}", { name }),
        detail: say("We don’t know {site} as a {name} site.", { site, name }),
      };
    case "mentioned":
      return {
        id: "mentions-brand",
        severity: isShared ? "medium" : "weak",
        title: say("Mentions {name}", { name }),
        detail: isShared
          ? say("It isn’t {name}’s site. Anyone can get an address like this.", { name })
          : say("The name is there, but as far as we know this isn’t {name}’s site.", { name }),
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
