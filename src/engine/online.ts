import { siteOf } from "./address";
import { checkAddress, worstFirst } from "./checks";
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

/** What came back from the server. A missing answer means that check failed. */
export interface OnlineAnswers {
  journey?: Journey;
  age?: Age;
  threats?: Threats;
}

const DAY = 24 * 60 * 60 * 1000;
/** Most scam sites are used within days of being registered. */
const NEW_SITE = 30;

/** Turns the address, and the server's answers if there are any, into one verdict. */
export function judge(url: URL, answers: OnlineAnswers = {}, now = new Date()): Verdict {
  const { journey, age, threats } = answers;
  const onDevice = checkAddress(url);
  if (!journey && !age && !threats) return decideVerdict(onDevice, ["website"]);

  const notRun: Check[] = [];
  if (!journey || !sawThePage(journey)) notRun.push("redirects");
  if (!threats?.google) notRun.push("google");
  if (!threats?.urlhaus) notRun.push("urlhaus");

  const findings = [
    ...listed(threats),
    ...(journey ? followed(url, onDevice, journey) : onDevice),
    describeAge(age?.registered ?? undefined, now),
  ];
  return decideVerdict(worstFirst(findings), notRun);
}

/** Sites that turn our server away may treat visitors differently, so that isn't a complete check. */
const sawThePage = ({ ending, status = 0 }: Journey) => ending === "arrived" && (status < 400 || status === 404 || status === 410);

/** The address findings, updated with where the link really leads. */
function followed(url: URL, onDevice: Finding[], { ending, refused, status, steps }: Journey): Finding[] {
  const last = new URL(steps.at(-1)!);
  const info = (id: string, title: string, detail: string): Finding => ({ id, severity: "info", title, detail });

  if (ending === "refused" && steps.length > 1) {
    if (refused === "not-public") {
      return [
        ...onDevice,
        {
          id: "leads-inside",
          severity: "strong",
          title: "Leads into a private network",
          detail: "It tries to reach devices on your own network, such as your router. Normal links never do this.",
        },
      ];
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
