import { readdirSync, readFileSync } from "node:fs";
import { parse } from "svelte/compiler";
import { expect, test } from "vitest";
import { ES } from "../engine/es";

const files = (folder: string) => readdirSync(folder).map((name) => `${folder}/${name}`);
const SOURCES = [...files("src/web"), ...files("src/engine")].filter((path) => /\.(svelte|ts)$/.test(path) && !/\.test\.ts$|\/es\.ts$/.test(path));

/** Names, and an example address. They're the same in every language. */
const NAMES = new Set(["QReader", "example.com/page…"]);
const READ_ALOUD = ["aria-label", "alt", "placeholder", "title", "label"];

/** Text that a component shows without asking for its translation. */
function untranslated(path: string): string[] {
  const found: string[] = [];
  const check = (text: string) => {
    if (/\p{L}{2}/u.test(text) && !NAMES.has(text.trim())) found.push(text.trim());
  };
  const visit = (node: unknown) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) return node.forEach(visit);
    const { type, name, data, value } = node as { type?: string; name?: string; data?: string; value?: unknown };
    if (type === "Text") check(data!);
    if (type === "Attribute") {
      if (READ_ALOUD.includes(name!) && Array.isArray(value)) value.forEach((part) => part.type === "Text" && check(part.data));
      return;
    }
    Object.values(node).forEach(visit);
  };
  visit(parse(readFileSync(path, "utf8"), { modern: true }).fragment);
  return found;
}

test.each(SOURCES.filter((path) => path.endsWith(".svelte")))("every text in %s can be translated", (path) => {
  expect(untranslated(path)).toEqual([]);
});

test("every translation is used", () => {
  const code = SOURCES.map((path) => readFileSync(path, "utf8")).join("\n");
  expect(Object.keys(ES).filter((text) => !code.includes(JSON.stringify(text)))).toEqual([]);
});
