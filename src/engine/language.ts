import { ES } from "./es";

export const LANGUAGES = ["en", "es"] as const;
export type Language = (typeof LANGUAGES)[number];

/** Every text people can see, in English. Without a translation in es.ts, using one is a type error. */
export type Text = keyof typeof ES;
type ValuesIn<T extends string> = T extends `${string}{${infer Name}}${infer Rest}` ? Name | ValuesIn<Rest> : never;
/** Texts without a `{value}` to fill in. */
export type PlainText = { [T in Text]: [ValuesIn<T>] extends [never] ? T : never }[Text];

let current = (): Language => "en";
export const language = () => current();
/** The page decides the language, and may change it at any time. */
export const followLanguage = (source: () => Language) => void (current = source);

/** The text in the current language, with its values filled in: `say("Ends in .{ending}", { ending: "top" })`. */
export function say<T extends Text>(
  text: T,
  ...[values]: [ValuesIn<T>] extends [never] ? [] : [values: Record<ValuesIn<T>, string | number>]
): string {
  const words: string = language() === "es" ? ES[text] : text;
  return values ? words.replace(/\{(\w+)\}/g, (_, name: ValuesIn<T>) => String(values[name])) : words;
}

const known = (code: string | null) => LANGUAGES.find((one) => one === code);

/** What someone chose before, or else the first language of their browser that we speak. */
export const pickLanguage = (saved: string | null, browser: readonly string[]): Language =>
  known(saved) ?? browser.map((code) => known(code.split("-")[0]!.toLowerCase())).find(Boolean) ?? "en";
