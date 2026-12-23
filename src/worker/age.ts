import { siteOf } from "../engine/address";
import type { Age } from "../engine/online";
import { readUpTo } from "./read";
import registries from "./registries.json";

const PATIENCE = 6_000;
const LARGEST_ANSWER = 512 * 1024;

/** The registry to ask for each ending, such as `com`. Some countries don't offer one. */
const REGISTRY = new Map(Object.entries(registries.services).flatMap(([url, endings]) => endings.map((ending) => [ending, url])));

/** Asks the public registry when a site was registered. Only the site's name is sent. */
export async function registeredOn(url: URL, fetch = globalThis.fetch): Promise<Age> {
  const unknown: Age = { registered: null };
  const { site, isShared } = siteOf(url);
  const registry = REGISTRY.get(site.split(".").at(-1)!);
  // On a shared service such as github.io, the age would be the service's and not the page's.
  if (isShared || !registry) return unknown;

  try {
    const response = await fetch(`${registry}domain/${site}`, {
      headers: { accept: "application/rdap+json" },
      signal: AbortSignal.timeout(PATIENCE),
    });
    if (!response.ok) return unknown;
    const record = JSON.parse((await readUpTo(response.body, LARGEST_ANSWER)) ?? "") as {
      events?: { eventAction?: string; eventDate?: string }[];
    };
    const event = record.events?.find(({ eventAction }) => eventAction === "registration");
    const date = new Date(event?.eventDate ?? "");
    return { registered: Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10) };
  } catch {
    return unknown;
  }
}
