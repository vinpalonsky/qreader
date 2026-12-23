# Wave 1 Implementation Plan: a useful checker without a backend

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Stop after every task: the owner tries it and says when to start the next one.

**Goal:** A person scans, pastes or uploads a link and gets a clear risk verdict, worked out entirely on their device.

**Architecture:** A pure TypeScript check engine turns text into findings and a verdict. A Svelte page handles the camera, photos and pasting, and shows the result. GitHub Pages publishes the built page until wave 2 moves it to Cloudflare.

**Tech Stack:** Vite, TypeScript, Svelte, Vitest, Playwright, `zxing-wasm`, `tldts`

**Spec:** `docs/superpowers/specs/2026-12-22-link-safety-checker-design.md`

Wave 2 (ideas 21, 3, 4, 7) gets its own plan when wave 1 is done, because it depends on accounts and on what wave 1 teaches us.

## Global Constraints

- Free services only.
- Never say a link is safe. The best wave 1 result reads "Nothing suspicious in the address" and says only the address was checked.
- Verdict names: "Dangerous", "Suspicious", "No threats found".
- Links never leave the device in wave 1, and are never logged.
- Scanned text is always shown as text, never as HTML.
- All code and fonts are served from our own site.
- Colors: `#0A4DA6`, `#B8202A`, `#FFC20E`, `#00713D`, `#20262C`, white. Fonts: Overpass, Overpass Mono.
- Never push, merge or deploy without asking.

## Review Focus

1. A pasted link without `https://` (`example.com/a`): treated as a link, not as plain text. Task 3.
2. Spaces, line breaks or invisible characters around or inside pasted text: trimmed or flagged, never a crash. Task 3.
3. A real brand site on its own country domain (`amazon.es`) or subdomain (`mail.google.com`): no false alarm. Task 4.
4. A photo with no QR code, or with several: a clear message, or a choice between them. Task 3.
5. Leaving the page or pressing Stop while the camera is still starting: the camera turns off. Task 3.

---

### Task 1: Remove the desktop app (idea 8)

**Files:** Delete `src/main.rs`, `Cargo.toml`, `Cargo.lock`, generated `target/`. Modify `README.md`, `.gitignore`.

- [x] Confirm `target/` holds only generated files, then delete the files above
- [x] Rewrite `README.md` for the website only; drop the Rust lines from `.gitignore`
- [x] Run `git grep -niE 'cargo|rust|desktop app' -- ':!docs/IMPROVEMENTS.md' ':!docs/superpowers'`. Expected: no output
- [x] Load the page with a simulated camera. Expected: it still reads a QR code
- [x] Commit

### Task 2: Foundation (idea 23)

**Files:** Create `package.json`, `tsconfig.json`, `vite.config.ts`, `playwright.config.ts`, `src/engine/types.ts`, `src/web/main.ts`, `src/web/App.svelte`, `e2e/scan.spec.ts`. Move `docs/index.html`, `docs/app.js` and `docs/styles.css` into the new page. Modify `.github/workflows/pages.yml`, `README.md`.

**Interfaces, produces:**

```ts
type Severity = "strong" | "medium" | "weak" | "info";
interface Finding { id: string; severity: Severity; title: string; detail: string }
type ParsedInput =
  | { kind: "link"; raw: string; url: URL }
  | { kind: "other"; raw: string; label: string };
```

- [x] Before moving anything, write `e2e/scan.spec.ts` against the current page: a simulated camera showing a QR code puts its text in the result; Stop turns the camera off. Expected: PASS
- [x] Scaffold the project and port the page with the same behavior. Vite `base` is `"./"`, so it works under `/qreader/`
- [x] Scripts: `dev`, `build`, `check` (types), `test` (Vitest), `e2e` (Playwright, installed Chrome)
- [x] Workflow: `npm ci`, `npm run check`, `npm test`, `npm run build`, then publish `dist/`
- [x] Run `npm run check && npm test && npm run build && npm run e2e`. Expected: all pass
- [x] Commit

**Decided while building:**
- TypeScript 6, not 7: Svelte's type checker only has experimental support for 7.
- The same QR library version now ships with our page instead of loading from an outside site. Task 3 still replaces it.
- The workflow also runs the browser tests before publishing, which completes idea 25.

### Task 3: Scan, paste or upload (ideas 1, 9, 10)

**Files:** Create `src/engine/parse.ts` with `parse.test.ts`, `src/web/scanner.ts`, `src/web/decode.ts`, `src/web/Start.svelte`. Modify `src/web/App.svelte`, `e2e/scan.spec.ts`. Remove the ZXing script tag.

**Interfaces, produces:**

```ts
parseInput(text: string): ParsedInput
decodeImage(source: ImageData | Blob): Promise<string[]>        // every code found
startScanner(video: HTMLVideoElement, on: ScannerEvents): Promise<ScannerHandle>
interface ScannerEvents { onStatus(s: ScannerStatus): void; onCode(text: string): void }
type ScannerStatus = "starting" | "looking" | "denied" | "in-use" | "no-camera" | "failed";
interface ScannerHandle { stop(): void }
```

- [x] Tests for `parseInput`: `example.com/a` gives `https://example.com/a`; surrounding spaces are trimmed; `WIFI:S:x;;` is "Wi-Fi network"; `tel:`, `sms:`, `mailto:` and plain text are "other"; `javascript:alert(1)` is a link, so the checks can flag it; an empty string is "other"
- [x] Implement `parseInput`, tests pass
- [x] Browser tests for each status bug: an unexpected camera error ends in "failed" with a retry; "looking" appears once the camera runs; the same code scans again after Stop; partly read codes show no error; stopping during start turns the camera off
- [x] Browser tests: a pasted link, a photo with one code, a photo with none, a photo with two
- [x] Implement with `zxing-wasm`, its `.wasm` file served from our site
- [x] Run all checks, commit

**Decided while building:**
- `startScanner(video, chosenCamera, events)` returns its handle at once, not as a promise, so Stop works while the camera is still starting.
- `onCode(text)` became `onCodes(texts)`: with several codes in view, the person chooses.
- The camera turns off after a successful scan, so the result can't change while someone reads it. Start scans again.
- Two more statuses: "lost" (the camera turned off by itself) and "reader-failed" (the QR reader didn't load).
- One link inside a longer pasted message is found and used. With several links, the page says so.

### Task 4: Instant checks (idea 2)

**Files:** Create `src/engine/address.ts`, `src/engine/checks.ts`, `src/engine/brands.ts`, and a test file for each of the first two.

**Interfaces, produces:**

```ts
takeApart(url: URL): { before: string; site: string; after: string }   // site = real domain
checkAddress(url: URL): Finding[]
```

| `id` | Severity | Example that triggers it |
|---|---|---|
| `runs-code` | strong | `javascript:alert(1)`, `data:text/html,x` |
| `imitates-brand` | strong | `paypa1.com`, `paypal.com.account-check.example` |
| `hidden-destination` | strong | `https://paypal.com@evil.example` |
| `raw-ip` | medium | `http://203.0.113.7/login` |
| `mixed-letters` | medium | a domain mixing Latin and Cyrillic letters |
| `risky-file` | medium | a path ending in `.apk`, `.exe`, `.scr`, `.msi` |
| `shortener` | medium | `https://bit.ly/x` |
| `no-https` | weak | `http://example.com` |
| `odd-port` | weak | `https://example.com:8443` |
| `many-subdomains` | weak | four or more labels before the real domain |

- [x] One test per row, and one that these give no findings: `https://amazon.es/`, `https://mail.google.com/`, `https://www.paypal.com/signin`, `https://en.wikipedia.org/wiki/PayPal`
- [x] Implement with `tldts` for the real domain; run tests; commit

**Decided while building:**
- Brand logic lives in `src/engine/lookalike.ts`, apart from the other checks.
- Five more findings: `misspells-brand` and `brand-unusual-ending` (medium), `not-a-website` (medium), `mentions-brand` (weak) and `anyone-can-publish` (information only, for form services and free hosting).
- `hidden-destination` is strong when the decoy looks like a site or brand, and medium otherwise.
- Bait words cover English, Spanish and Portuguese.
- The page shows a plain list of findings until Task 5 designs the verdict.

**Known limits:** a brand not on our list isn't recognized, and a scam on a country ending (`brand.com.ge`) looks like the brand's own site. The online checks in wave 2 help with both.

### Task 5: Verdict and new look (ideas 5, 6)

**Files:** Create `src/engine/verdict.ts` with tests, `src/web/Verdict.svelte`, `src/web/Sign.svelte`, `src/web/Address.svelte`, `src/web/theme.css`, `public/fonts/`. Modify `src/web/App.svelte`, `src/web/Start.svelte`.

**Interfaces, produces:**

```ts
type Level = "dangerous" | "suspicious" | "clear";
interface Verdict { level: Level; headline: string; advice: string; findings: Finding[]; notRun: string[] }
decideVerdict(findings: Finding[], notRun: string[]): Verdict
```

- [x] Tests: any strong gives dangerous; one medium or two weak give suspicious; one weak gives clear; `notRun` is never dropped; an address-only clear result reads "Nothing suspicious in the address"
- [x] Build the four mockup screens, using the `frontend-design` skill
- [x] Browser tests: each level shows its shape and name; a code containing `<img onerror>` appears as text; keyboard use; dark mode
- [x] Review with the `web-design-guidelines` skill and by eye at 375 px and desktop width; fix findings; commit

**Decided while building:**
- Fonts come from the `@fontsource-variable` packages and ship with the page, so there is no `public/fonts/`.
- `src/web/Choose.svelte` is the screen for photos with several codes.
- A clean address gets the blue information sign. The green sign is kept for links whose website was checked too (wave 2).
- "Open link" appears only for clear web links, never for suspicious or dangerous ones.
- The phone's Back button returns to the start. The checked link never goes into the page's address or history.
- The debug log moved to "Camera trouble?" on the start screen.

### Task 6: Private by default (idea 20)

**Files:** Create `src/web/Privacy.svelte`. Modify `src/web/App.svelte`, `README.md`.

- [x] Browser test: scanning and checking a link makes no request outside our own site, and the link appears in no console message
- [x] Remove the visible debug log's link content; add the short notice: checks happen on this device, nothing is sent
- [x] Run all checks, commit

**Decided while building:**
- The built page carries a Content Security Policy (a list of what the browser may load), added by `vite.config.ts`. The development server doesn't have it, because live updates need inline code.
- The log never contained links, so nothing had to be removed. A test now guards that.
- **Wave 2 must update** the notice and `connect-src` when online checks start sending addresses, and replace "GitHub hosts this page" when the site moves to Cloudflare.
