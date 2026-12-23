import { parse } from "tldts";

export interface SiteInfo {
  /** The real site: the part someone had to register. An IP address counts as its own site. */
  site: string;
  /** Everything before the real site, without the last dot: `www` or `paypal.com`. */
  subdomain: string;
  /** The site without its public ending: `amazon` for `amazon.co.uk`. */
  name: string;
  /** The public ending: `co.uk`. */
  ending: string;
  isIp: boolean;
  /** Anyone can get an address under this ending, such as `github.io`. */
  isShared: boolean;
}

export function siteOf(url: URL): SiteInfo {
  const host = url.hostname.replace(/\.$/, "");
  let found = parse(host, { allowPrivateDomains: true });
  // `www.googleapis.com` is the operator's own page, not one of its customers'.
  if (found.isPrivate && found.domainWithoutSuffix === "www") found = parse(host);
  return {
    site: found.domain ?? host,
    subdomain: found.subdomain ?? "",
    name: found.domainWithoutSuffix ?? "",
    ending: found.publicSuffix ?? "",
    isIp: found.isIp ?? false,
    isShared: found.isPrivate ?? false,
  };
}

export interface AddressParts {
  before: string;
  site: string;
  after: string;
}

/** Splits an address around its real site, so the page can highlight it. */
export function takeApart(url: URL): AddressParts {
  const { href, hostname } = url;
  if (!hostname) return { before: href, site: "", after: "" };

  const { site } = siteOf(url);
  const login = url.username || url.password ? href.indexOf("@") + 1 : 0;
  const hostStart = href.indexOf(hostname, login || url.protocol.length);
  const siteStart = hostStart + hostname.lastIndexOf(site);
  const siteEnd = siteStart + site.length;
  return { before: href.slice(0, siteStart), site: href.slice(siteStart, siteEnd), after: href.slice(siteEnd) };
}
