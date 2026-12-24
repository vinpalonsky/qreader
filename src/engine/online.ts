import { siteOf } from "./address";
import { checkAddress, isRiskyFile, worstFirst } from "./checks";
import { brandInTitle } from "./lookalike";
import type { Finding } from "./types";
import { decideVerdict, type Check, type Verdict } from "./verdict";

/** What the server answers. Shared by the page and the server. */

export type Refusal = "not-a-website" | "odd-port" | "not-public" | "too-long" | "own-site";
export type Ending = "arrived" | "refused" | "too-many-redirects" | "too-slow" | "unreachable" | "busy";

/** Where a link leads. The steps include the address we stopped at. */
export interface Journey {
  ending: Ending;
  /** Why we didn't visit the last step. */
  refused?: Refusal;
  /** The answer of the last site, such as 200 or 404. */
  status?: number;
  steps: string[];
}

export interface Age {
  /** Such as "2001-01-13", or null when nobody publishes it. */
  registered: string | null;
}

export type GoogleThreat = "scam" | "software" | "app";

/** A list that couldn't be asked is left out, so it never looks like a clean result. */
export interface Threats {
  google?: GoogleThreat[];
  urlhaus?: "clear" | "active" | "past";
}

/** What a remote browser saw when it opened the link. */
export interface Sight {
  ending: "seen" | "refused" | "unreachable" | "no-https" | "failed" | "busy" | "visitor-used-up" | "all-used-up";
  /** Why the browser didn't open the page, or a page it was sent on to. */
  refused?: Refusal;
  /** Where the browser ended, after any script sent it on. */
  finalUrl?: string;
  title?: string;
  /** A JPEG in base64. */
  picture?: string;
  certificate?: { until: string } | "invalid";
  /** What visible forms on the page ask for. */
  asksFor: ("password" | "card")[];
  /** The ending of a file it tried to download, such as "apk". */
  file?: string;
}

/** What came back from the server. A missing answer means that check failed. */
export interface OnlineAnswers {
  journey?: Journey;
  age?: Age;
  threats?: Threats;
  /** Only when someone asked to look inside. */
  sight?: Sight;
}

const DAY = 24 * 60 * 60 * 1000;
/** Most scam sites are used within days of being registered. */
const NEW_SITE = 30;

/** Turns the address, and the server's answers if there are any, into one verdict. */
export function judge(url: URL, answers: OnlineAnswers = {}, now = new Date()): Verdict {
  const { journey, age, threats, sight } = answers;
  const onDevice = checkAddress(url);
  if (!journey && !age && !threats && !sight) return decideVerdict(onDevice, ["website"]);

  const notRun: Check[] = [];
  if (!journey || !sawThePage(journey)) notRun.push("redirects");
  if (!threats?.google) notRun.push("google");
  if (!threats?.urlhaus) notRun.push("urlhaus");

  const findings = [
    ...listed(threats),
    ...(journey ? followed(url, onDevice, journey) : onDevice),
    describeAge(age?.registered ?? undefined, now),
  ];
  return decideVerdict(worstFirst(sight ? withSight(findings, sight) : findings), notRun);
}

/** Adds what the remote browser saw. A look that didn't work changes nothing: the page says so next to it. */
function withSight(findings: Finding[], { asksFor, certificate, file, finalUrl, refused, title = "" }: Sight): Finding[] {
  const has = (id: string, severity?: Finding["severity"]) => findings.some((f) => f.id === id && (!severity || f.severity === severity));
  const seen: Finding[] = [];
  const add = (severity: Finding["severity"], id: string, title: string, detail: string) => seen.push({ id, severity, title, detail });
  const host = finalUrl ? siteOf(new URL(finalUrl)) : undefined;

  if (asksFor.length && host) {
    const imitates = has("imitates-brand") || has("misspells-brand");
    const severity = imitates ? "strong" : has("site-age", "medium") ? "medium" : "info";
    const why = imitates
      ? "The address imitates a known brand, so this is probably a trap."
      : severity === "medium"
        ? "Be careful: the site is very new."
        : `Normal for many sites. Type it only if you expected ${host.site}.`;
    const brand = imitates ? undefined : brandInTitle(title, host);
    if (brand) {
      const wants = asksFor.map((kind) => (kind === "card" ? "card details" : "a password")).join(" and ");
      add("medium", "borrows-name", `Uses the name ${brand.name}`, `The page asks for ${wants}, but as far as we know ${host.site} isn’t ${brand.name}’s site. Don’t type anything there.`);
    } else {
      if (asksFor.includes("password")) add(severity, "asks-password", "Asks for a password", why);
      if (asksFor.includes("card")) add(severity, "asks-card", "Asks for card details", why);
    }
  }
  if (file && isRiskyFile(`.${file}`)) {
    add("medium", "risky-file", "Downloads an app or program", `It tried to save a .${file} file, which could harm your device. Install apps only from the official store.`);
  } else if (file) {
    add("weak", "starts-download", "Starts a download", file === "unknown" ? "It tried to save a file as soon as it opened." : `It tried to save a .${file} file as soon as it opened.`);
  }
  if (certificate === "invalid") {
    add("medium", "bad-certificate", "Can’t prove its identity", "Its security certificate isn’t valid, so someone could be pretending to be this site.");
  }
  if (refused === "not-public") seen.push(LEADS_INSIDE);
  return merge(certificate === "invalid" ? findings.filter(({ id }) => id !== "unreachable") : findings, seen);
}

const withoutHash = (address: string) => address.split("#")[0];

/** The page where the remote browser ended, when that isn't the one we already checked. */
export function movedTo({ journey }: OnlineAnswers, { finalUrl }: Sight): string | undefined {
  const expected = journey?.steps.at(-1);
  return finalUrl && withoutHash(finalUrl) !== withoutHash(expected ?? "") ? finalUrl : undefined;
}

/** Adds a look to the earlier answers. If a script led to another page, `more` has the checks of that page. */
export function addLook(answers: OnlineAnswers, sight: Sight, more: Pick<OnlineAnswers, "age" | "threats"> = {}): OnlineAnswers {
  const { journey } = answers;
  const end = movedTo(answers, sight);
  if (end) {
    return {
      journey: { ending: "arrived", status: 200, steps: [...(journey?.steps ?? []), end] },
      age: more.age,
      threats: worstOf(answers.threats, more.threats),
      sight,
    };
  }
  // Our server couldn't open it, but the browser did.
  const wasOpened = sight.finalUrl && journey && journey.ending !== "arrived";
  return { ...answers, ...(wasOpened && { journey: { ...journey, ending: "arrived" as const, status: 200 } }), sight };
}

/** Any warning counts, but a list is only clean when it was asked about both. */
function worstOf(a: Threats = {}, b: Threats = {}): Threats {
  const warnings = [...new Set([...(a.google ?? []), ...(b.google ?? [])])];
  const google = warnings.length || (a.google && b.google) ? warnings : undefined;
  const states = [a.urlhaus, b.urlhaus];
  const urlhaus = states.includes("active") ? "active" : states.includes("past") ? "past" : states.includes(undefined) ? undefined : "clear";
  return { ...(google && { google }), ...(urlhaus && { urlhaus }) };
}

/** Sites that turn our server away may treat visitors differently, so that isn't a complete check. */
const sawThePage = ({ ending, status = 0 }: Journey) => ending === "arrived" && (status < 400 || status === 404 || status === 410);

const LEADS_INSIDE: Finding = {
  id: "leads-inside",
  severity: "strong",
  title: "Leads into a private network",
  detail: "It tries to reach devices on your own network, such as your router. Normal links never do this.",
};

/** The address findings, updated with where the link really leads. */
function followed(url: URL, onDevice: Finding[], { ending, refused, status, steps }: Journey): Finding[] {
  const last = new URL(steps.at(-1)!);
  const info = (id: string, title: string, detail: string): Finding => ({ id, severity: "info", title, detail });

  if (ending === "refused" && steps.length > 1) {
    if (refused === "not-public") {
      return [...onDevice, LEADS_INSIDE];
    }
    return merge(onDevice, checkAddress(last));
  }
  if (ending === "unreachable") {
    return [...onDevice, info("unreachable", "Couldn’t reach the site", "It may be down, no longer exist, or fail to make a secure connection.")];
  }
  if (ending !== "arrived") return onDevice;

  // Now we know the destination, so these no longer matter for the first address.
  const settled = steps.length > 1 ? onDevice.filter(({ id }) => id !== "shortener" && id !== "no-https") : onDevice;
  const findings = merge(settled, checkAddress(last));
  const { site } = siteOf(last);
  if (site !== siteOf(url).site) findings.push(info("leads-elsewhere", "Sends you to another site", `It ends at ${site}.`));
  if (status === 404 || status === 410) findings.push(info("page-missing", "Page not found", "The site answered, but this page doesn’t exist."));
  return findings;
}

/** Both lists without repeats. The first one wins, because it describes the address people see. */
function merge(first: Finding[], second: Finding[]): Finding[] {
  const known = new Set(first.map(({ id }) => id));
  return [...first, ...second.filter(({ id }) => !known.has(id))];
}

function describeAge(registered: string | undefined, now: Date): Finding {
  const base = { id: "site-age", severity: "info" } as const;
  if (!registered) {
    return { ...base, title: "Site age unknown", detail: "Not every country or service publishes it. This doesn’t count as good or bad." };
  }
  const days = Math.max(0, Math.floor((now.getTime() - Date.parse(registered)) / DAY));
  if (days < NEW_SITE) {
    const age = days === 0 ? "today" : `${count(days, "day")} ago`;
    return { ...base, severity: "medium", title: "Very new site", detail: `It was registered ${age}. Scam sites are often only days old.` };
  }
  const age = days < 365 ? count(Math.floor(days / 30), "month") : count(Math.floor(days / 365.25) || 1, "year");
  return { ...base, title: `Site is ${age} old`, detail: "Older sites are less often scams, but they can be hacked." };
}

const count = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"}`;

const ADVISORY = { text: "Advisory provided by Google", href: "https://developers.google.com/safe-browsing/v4/advisory" };
const ABOUT = "https://developers.google.com/search/docs/monitor-debug/security/";

/** Google's rules: say "may", explain the threat and give credit. */
const GOOGLE_SAYS: Record<GoogleThreat, Pick<Finding, "title" | "detail" | "links">> = {
  scam: {
    title: "May be a scam site",
    detail: "It may trick you into sharing passwords or card numbers, or into installing software.",
    links: [ADVISORY, { text: "About scam sites", href: `${ABOUT}social-engineering` }],
  },
  software: {
    title: "May contain harmful software",
    detail: "It may try to install programs that harm your device or steal your information.",
    links: [ADVISORY, { text: "About harmful software", href: `${ABOUT}malware` }],
  },
  app: {
    title: "May offer a harmful app",
    detail: "Its app may harm your phone or steal your information.",
    links: [ADVISORY, { text: "About harmful apps", href: "https://developers.google.com/android/play-protect/potentially-harmful-applications" }],
  },
};

function listed(threats: Threats | undefined): Finding[] {
  const findings = (threats?.google ?? []).map(
    (kind): Finding => ({ id: `google-${kind}`, severity: "strong", isSuspicion: true, ...GOOGLE_SAYS[kind] }),
  );
  if (threats?.urlhaus === "active") {
    findings.push({
      id: "urlhaus",
      severity: "strong",
      title: "Spreads harmful software",
      detail: "It’s on URLhaus, a public list of addresses that spread harmful software.",
    });
  } else if (threats?.urlhaus === "past") {
    findings.push({
      id: "urlhaus",
      severity: "medium",
      title: "Spread harmful software before",
      detail: "It’s on URLhaus, a public list, but it wasn’t active the last time they looked.",
    });
  }
  return findings;
}

const CODE_NAMES =
  /^(?:.*[_-])?(?:token|code|otp|key|sig|signature|auth|ticket|session|sid|password|pwd|invite|invitation|magic|nonce|hash|secret|jwt)$/i;
const ONE_TIME_WORDS =
  /(?:^|[/_.-])(?:reset|verify|verification|confirm|confirmation|activate|activation|unsubscribe|invite|invitation|magic|magic-link|recover)(?:[/_.-]|$)/i;
/** Long random codes that only say which advert or email someone clicked. */
const TRACKERS = /^(?:utm_.*|gclid|fbclid|msclkid|igshid|igsh|mc_eid|mc_cid|_hsenc|_hsmi|gad_source|gbraid|wbraid|si)$/i;

/** Whether visiting a link could use it up, such as a password reset. Then we ask before checking online. */
export function carriesPersonalCode(url: URL): boolean {
  const values = [...url.searchParams, ...new URLSearchParams(url.hash.slice(1))].filter(([name]) => !TRACKERS.test(name));
  if (values.some(([name, value]) => (CODE_NAMES.test(name) && value.length >= 4) || isRandom(value))) return true;
  return ONE_TIME_WORDS.test(url.pathname) && (values.length > 0 || url.pathname.split("/").some(isRandom));
}

/** Long, without spaces, and mixing letters with digits, as codes do and words don't. */
const isRandom = (text: string) => /^[\w.~+/=-]{20,}$/.test(text) && /\d/.test(text) && /[a-z]/i.test(text) && !/^[a-z]+(?:-[a-z0-9]+)+$/.test(text);
