import { BAIT_WORDS, BRANDS, type Brand } from "./brands";

/** Characters that pass for a Latin letter at a glance. */
const LOOKALIKES: Record<string, string> = {
  "0": "o", "1": "l", "3": "e", "4": "a", "5": "s", "7": "t", "8": "b", "9": "g",
  // Cyrillic
  а: "a", в: "b", с: "c", ԁ: "d", е: "e", ғ: "f", һ: "h", і: "i", ј: "j", к: "k", ӏ: "l", м: "m", п: "n", о: "o",
  р: "p", ԛ: "q", г: "r", ѕ: "s", т: "t", ц: "u", ѵ: "v", ԝ: "w", х: "x", у: "y",
  // Greek
  α: "a", ε: "e", ι: "i", κ: "k", ν: "v", ο: "o", ρ: "p", τ: "t", υ: "u", χ: "x", ω: "w",
  // Latin letters that don't lose their mark on their own
  ł: "l", ı: "i", ø: "o", đ: "d", ɡ: "g", ɑ: "a",
};

/** How a word looks at a glance: `rnícr0soft` becomes `microsoft`. */
function glance(word: string): string {
  const plain = word.normalize("NFKD").replace(/\p{Mn}/gu, "");
  return [...plain].map((letter) => LOOKALIKES[letter] ?? letter).join("").replaceAll("rn", "m").replaceAll("vv", "w");
}

function looksLike(word: string, brandWord: string): boolean {
  if (word === brandWord) return false;
  const seen = glance(word);
  const real = glance(brandWord);
  if (seen === real) return true;
  // Swapping "l" and "i" makes other real words out of short names, so those need a "1" as well.
  const mayMixLAndI = brandWord.length >= 6 || word.includes("1");
  return mayMixLAndI && seen.replaceAll("i", "l") === real.replaceAll("i", "l");
}

/** A letter doubled, left out or swapped with its neighbor. Other changes match too many real short names. */
function isMisspelling(word: string, brandWord: string): boolean {
  if (word === brandWord) return false;
  if (brandWord.length >= 8 && word.length - brandWord.length <= 2 && word.includes(brandWord)) return true;
  if (brandWord.length < 6 || Math.abs(word.length - brandWord.length) > 1) return false;
  for (let i = 0; i < brandWord.length; i++) {
    const start = brandWord.slice(0, i);
    const letter = brandWord[i]!;
    const next = brandWord[i + 1];
    if (word === start + letter + brandWord.slice(i)) return true;
    // Without its last letter, "barclays" is a common name. Without its first, "icloud" is a common word.
    if (i && next && word === start + brandWord.slice(i + 1)) return true;
    if (next && next !== letter && word === start + next + letter + brandWord.slice(i + 2)) return true;
    // In a long name, one wrong letter is no coincidence, except at the end: a "telegraf" is a newspaper.
    const isLong = brandWord.length >= 8;
    if (isLong && i && next && word.length === brandWord.length && word.startsWith(start) && word.endsWith(brandWord.slice(i + 1))) return true;
  }
  return false;
}

/** One or more bait words, with or without numbers: `login24`. */
const BAIT_ONLY = new RegExp(`^\\d*(?:(?:${BAIT_WORDS.join("|")})\\d*)+$`);
const WORLDWIDE_ENDINGS = ["com", "org", "net"];

/** `com`, `es`, `co.uk` or `com.mx`: endings where big brands own their name. */
const isUsualEnding = (ending: string) => WORLDWIDE_ENDINGS.includes(ending) || /^(?:[a-z]{2,3}\.)?[a-z]{2}$/.test(ending);

export type BrandMatch = {
  brand: Brand;
  how: "lookalike" | "wrong-place" | "misspelled" | "unusual-ending" | "mentioned";
};

export interface HostWords {
  site: string;
  /** Without its public ending, and readable rather than `xn--`. */
  name: string;
  subdomain: string;
  ending: string;
  isShared: boolean;
}

export function isBrandSite({ site, name, ending, isShared }: HostWords): boolean {
  if (isShared) return false;
  return BRANDS.some(
    (brand) =>
      (brand.words.includes(name) && (brand.isWorldwide ? WORLDWIDE_ENDINGS.includes(ending) : isUsualEnding(ending))) ||
      brand.words.includes(ending) ||
      brand.sites?.some((real) => site === real),
  );
}

/** The brand a page calls itself in its title, when the page isn't on that brand's site. */
export function brandInTitle(title: string, host: HostWords): Brand | undefined {
  if (isBrandSite(host)) return undefined;
  const words = ` ${title.toLowerCase().split(/[^\p{L}\p{N}]+/u).join(" ")} `;
  return BRANDS.find((brand) => [brand.name.toLowerCase(), ...brand.words].some((name) => words.includes(` ${name} `)));
}

/** Writes `wells-fargo-login` as `wellsfargo-login`, so split names are recognized too. */
function joinSplitBrands(text: string): string {
  return BRANDS.reduce((result, { hyphenated, words }) => {
    if (!hyphenated) return result;
    return result.replace(new RegExp(`(^|[.-])${hyphenated}(?=$|[.-])`, "g"), `$1${words[0]}`);
  }, text);
}

/** The most worrying way in which an address uses a well-known brand, if any. */
export function findBrand(host: HostWords): BrandMatch | undefined {
  if (isBrandSite(host)) return undefined;

  const name = joinSplitBrands(host.name);
  const nameWords = name.split("-");
  const words = [...joinSplitBrands(host.subdomain).split(/[.-]/), ...nameWords].filter(Boolean);
  const hasBait = words.some((word) => BAIT_WORDS.includes(word));
  const candidates = BRANDS.flatMap((brand) => brand.words.map((brandWord) => ({ brand, brandWord })));

  const match = (how: BrandMatch["how"], test: (brandWord: string) => boolean): BrandMatch | undefined => {
    const hit = candidates.find(({ brandWord }) => test(brandWord));
    return hit && { brand: hit.brand, how };
  };

  return (
    match("lookalike", (brandWord) => words.some((word) => looksLike(word, brandWord))) ??
    match("wrong-place", (brandWord) =>
      words.some((word, i) => {
        if (word !== brandWord) return word.includes(brandWord) && BAIT_ONLY.test(word.replace(brandWord, ""));
        const next = words[i + 1] ?? "";
        const looksLikeEnding = WORLDWIDE_ENDINGS.includes(next) || (next === "co" && /^[a-z]{2}$/.test(words[i + 2] ?? ""));
        return hasBait || looksLikeEnding;
      }),
    ) ??
    match("misspelled", (brandWord) => nameWords.some((word) => isMisspelling(word, brandWord))) ??
    match("unusual-ending", (brandWord) => name === brandWord && !host.isShared) ??
    match("mentioned", (brandWord) => words.includes(brandWord))
  );
}
