// Refreshes the list of services that say when a site was registered. Run: npm run update-registries
import { writeFile } from "node:fs/promises";

const response = await fetch("https://data.iana.org/rdap/dns.json");
if (!response.ok) throw new Error(`IANA answered ${response.status}`);
const { publication, services } = await response.json();
const byService = {};
for (const [endings, urls] of services) {
  const url = urls.find((u) => u.startsWith("https://"));
  if (url) (byService[url] ??= []).push(...endings);
}
const file = new URL("../src/worker/registries.json", import.meta.url);
await writeFile(file, `${JSON.stringify({ publication, services: byService })}\n`);
console.log(`${Object.keys(byService).length} services, published ${publication}`);
