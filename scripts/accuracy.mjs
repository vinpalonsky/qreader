// Measures how many scam links QReader notices, and how many normal links it warns about by mistake.
//   npm run accuracy -- download   Gets fresh lists into .accuracy/, which Git ignores: real scam links don't belong in a repository.
//   npm run accuracy               Judges them by their address. Opens and sends nothing.
//   npm run accuracy -- mistakes   Also shows mistakes from the study half, never from the half that gives the honest result.
//   npm run accuracy -- google     Also asks Google Safe Browsing about the scam links, with the key in .dev.vars.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { inflateRawSync } from "node:zlib";
import { runnerImport } from "vite";

const FOLDER = new URL(process.env.ACCURACY_LISTS ?? "../.accuracy/", import.meta.url);
const todo = new Set(process.argv.slice(2));
const load = async (path) => (await runnerImport(path, { configFile: false, logLevel: "error" })).module;
const { hide, isForStudy, measure, sample, showReport } = await load("./src/accuracy/measure.ts");

async function get(url, largest) {
  const response = await fetch(url, { headers: { "user-agent": "Mozilla/5.0 (compatible; QReader accuracy test)" } });
  if (!response.ok) throw new Error(`${new URL(url).host} answered ${response.status}`);
  const body = Buffer.from(await response.arrayBuffer());
  if (body.length > largest) throw new Error(`${new URL(url).host} sent more than expected`);
  return body;
}

/** The only file inside a zip. */
function unzip(zip) {
  if (zip.readUInt32LE(0) !== 0x04034b50 || zip.readUInt16LE(8) !== 8) throw new Error("Not the zip file we expected");
  return inflateRawSync(zip.subarray(30 + zip.readUInt16LE(26) + zip.readUInt16LE(28)));
}

async function download() {
  await mkdir(FOLDER, { recursive: true });
  const save = async (name, links) => {
    const all = [...new Set(links)];
    await writeFile(new URL(name, FOLDER), `${all.join("\n")}\n`);
    console.log(`${name}: ${all.length} links`);
  };

  const scams = await get("https://raw.githubusercontent.com/openphish/public_feed/refs/heads/main/feed.txt", 2e6);
  await save("scam.txt", scams.toString().split("\n").filter(Boolean));

  const ranking = unzip(await get("https://tranco-list.eu/top-1m.csv.zip", 3e7)).toString().split("\n");
  const sites = ranking.map((line) => line.trim().split(",")[1]).filter(Boolean);
  await save("popular.txt", [...sites.slice(0, 1000), ...sample(sites.slice(1000), 4000)].map((site) => `https://${site}/`));

  // Pages that Wikipedia articles link to: normal links with long addresses, from small sites too.
  const pages = [];
  for (const [language, ending] of Object.entries({ en: "org", es: "es", pt: "br", fr: "fr", de: "de" })) {
    let next = {};
    for (let page = 0; page < 2 && next; page++) {
      const question = new URLSearchParams({
        action: "query", format: "json", list: "exturlusage", eunamespace: 0, eulimit: 500, euprop: "url", euquery: `*.${ending}`, ...next,
      });
      const answer = JSON.parse(await get(`https://${language}.wikipedia.org/w/api.php?${question}`, 2e6));
      pages.push(...(answer.query?.exturlusage ?? []).map(({ url }) => url));
      next = answer.continue;
    }
  }
  await save("pages.txt", pages);
}

const read = async (name) => (await readFile(new URL(name, FOLDER), "utf8")).split("\n").filter(Boolean);

async function askGoogleAbout(links) {
  const key = (await readFile(".dev.vars", "utf8")).match(/^GOOGLE_KEY="?([^"\n]+)/m)?.[1];
  if (!key) throw new Error("No GOOGLE_KEY in .dev.vars");
  // Cloudflare's servers have this, but Node 24 doesn't yet.
  Uint8Array.prototype.toBase64 ??= function () {
    return Buffer.from(this).toString("base64");
  };
  const { askGoogle } = await load("./src/worker/threats.ts");
  const answers = new Map();
  let failed = 0;
  const waiting = [...links];
  const worker = async () => {
    for (let link; (link = waiting.pop()); ) {
      const threats = URL.canParse(link) ? await askGoogle([new URL(link)], key) : undefined;
      if (threats) answers.set(link, threats);
      else failed++;
    }
  };
  await Promise.all(Array.from({ length: 5 }, worker));
  console.log(`Google answered about ${answers.size} links${failed ? `, and not about ${failed}` : ""}.\n`);
  return answers;
}

if (todo.has("download")) {
  await download();
} else {
  const lists = { "Scam links": await read("scam.txt"), "Popular sites": await read("popular.txt"), "Pages linked from Wikipedia": await read("pages.txt") };
  const google = todo.has("google") ? await askGoogleAbout(lists["Scam links"]) : undefined;
  for (const [name, links] of Object.entries(lists)) {
    const isScam = name === "Scam links";
    console.log(`${showReport(`${name}, honest half`, measure(links.filter((link) => !isForStudy(link))))}\n`);
    if (isScam && google) console.log(`${showReport(`${name}, honest half, with Google`, measure(links.filter((link) => !isForStudy(link)), google))}\n`);
    if (!todo.has("mistakes")) continue;
    const study = measure(links.filter(isForStudy));
    console.log(showReport(`${name}, study half`, study));
    const mistakes = study.links.filter(({ level }) => (level === "clear") === isScam);
    for (const { link, level, causes } of mistakes) console.log(`    ${level} ${hide(link).slice(0, 160)} ${causes.join(" ")}`);
    console.log();
  }
}
