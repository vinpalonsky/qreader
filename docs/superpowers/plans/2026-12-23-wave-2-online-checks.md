# Wave 2 Implementation Plan: online checks and sandbox

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Stop after every task: the owner tries it and says when to start the next one.

**Goal:** QReader also checks where a link really leads, whether it is on threat lists and how old the site is, and can show the page from a remote browser.

**Architecture:** One Cloudflare Worker (a small server program) serves the page and answers `POST /api/...`. Each request passes the same gate: right kind of request, then limits, then a check that the address is public. Only then does it visit anything. The engine in `src/engine/` turns the answers into findings.

**Tech Stack:** Cloudflare Workers, `cf`, `@cloudflare/vite-plugin`, `@cloudflare/vitest-plugin`, Durable Objects (small strict counters), Browser Run

**Spec:** `docs/superpowers/specs/2026-12-22-link-safety-checker-design.md`

## Global Constraints

- Free services only. Free plan per day: 100,000 server requests, 10 minutes of remote browser. Per request: 10 ms of computing, 50 outgoing requests.
- Never say a link is safe. A check that fails or hits a limit is listed as not run.
- The server never logs or stores links. Cloudflare's traces and invocation logs stay off, because traces record every address the server visits.
- Links travel in the request body, never in an address.
- Every address, including each redirect step, must be `http` or `https`, on port 80, 443, 8080 or 8443, and public.
- Up to 8 redirects, 5 seconds per request, 15 seconds in total. The sandbox gets 15 seconds.
- Everything runs locally until Task 10. Never push, merge or deploy without asking.
- The page on GitHub Pages must keep working from `npm run build` until Task 10.

## Review Focus

1. Someone checks QReader's own address: refused, so the server never calls itself in a loop. Task 7.
2. A public site redirects to a private address: stopped at that step. Task 7.
3. A site answers slowly, forever or with an endless page: cut off on time, body never read. Task 7.
4. Many people on one mobile network share an address: limits must not lock them out after a few checks. Task 7.
5. The server is down or out of its free allowance: the on-device verdict still works and says what did not run. Task 8.

### Task 7: Abuse protection (idea 21)

**Files:** Create `cloudflare.config.ts`, `tsconfig.worker.json`, `src/worker/{index,target,follow,limits,allowance}.ts` with tests. Modify `vite.config.ts`, `package.json`, `tsconfig.json`, `.gitignore`, `README.md`.

**Interfaces, produces:**

```ts
// target.ts
type Refusal = "not-a-website" | "odd-port" | "not-public" | "too-long" | "own-site";
checkTarget(address: string, ownHost: string): { url: URL } | { refused: Refusal }
// follow.ts
type Ending = "arrived" | "refused" | "too-many-redirects" | "too-slow" | "unreachable" | "busy";
interface Journey { ending: Ending; status?: number; steps: string[] }
followRedirects(start: URL, options: { ownHost: string; mayVisit(site: string): Promise<boolean>; fetch?: typeof fetch }): Promise<Journey>
// limits.ts
visitorOf(request: Request): string            // IPv6 is grouped by /64, the part one home gets
// allowance.ts, a Durable Object
SandboxAllowance.take(visitor: string): Promise<"ok" | "visitor-used-up" | "all-used-up">
// index.ts
POST /api/check  { url }  ->  200 Journey | 4xx { error }
```

**Limits:** 20 checks a minute per visitor. 60 visits a minute to any one site, from everyone together. Sandbox: 3 runs a day per visitor, 40 in total (40 x 15 seconds = the free 10 minutes).

- [x] Set up the local server and its tests inside Cloudflare's engine
- [x] Tests, then code: `checkTarget` refuses other protocols, odd ports, IP addresses in every spelling, internal names and our own site
- [x] Tests, then code: `followRedirects` checks every step, stops on time, never reads the body, sends no cookies or passwords
- [x] Tests, then code: the gate accepts only small JSON `POST` requests from our own page, and applies the limits
- [x] Tests, then code: `SandboxAllowance` counts strictly, stores only a scrambled visitor code, and clears itself daily
- [x] Test: nothing in the log contains the link
- [x] Try to break it on a running local server, run all checks, commit

**Decided while building:**
- Tests run inside Cloudflare's engine through `vitest.config.ts`. The server has its own `tsconfig.worker.json`, because its built-in types clash with the browser's.
- `npm run dev` also starts the server. `npm run build` still makes only the page, so GitHub Pages is unaffected.
- `SandboxAllowance` is ready but nothing calls it until Task 9.
- `/api/check` returns the raw journey. Task 8 turns it into findings and connects the page.

**Known limits:**
- The per-minute limits are approximate and counted per Cloudflare location. The sandbox limit is exact.
- Many attackers together could still use up the day's 100,000 free requests. Online checks would then stop until the next day, and the on-device checks would keep working.
- Names that lead to private addresses are blocked by Cloudflare's network, not by our code, so that protection is missing when the server runs locally.

### Task 8: Online checks (idea 3)

**Files:** Create `src/worker/{age,threats}.ts`, `src/engine/online.ts` with tests. Modify `src/worker/index.ts`, `src/engine/verdict.ts`, `src/web/{Verdict,Privacy}.svelte`, `e2e/privacy.spec.ts`.

**Interfaces, consumes:** `Journey`, `checkTarget`. **Produces:** `judge(url, answers?: OnlineAnswers, now?): Verdict`, and one endpoint per check so slow ones don't hold back fast ones.

- [x] Redirects: show the final address and run the address checks on it. Refused internal steps are a strong finding
- [x] Domain age through RDAP: under 30 days is medium. "Age unknown" never counts
- [x] Google Safe Browsing with address fingerprints, and URLhaus. A match is strong. Missing keys count as "not run"
- [x] Links that seem to carry a personal code: ask before checking online
- [x] The page shows the on-device verdict at once, then updates it. Every failure lists what did not run
- [x] Update the privacy notice, before the first online check, with what is sent and to whom

**Needs from the owner:** a Google Safe Browsing key and a URLhaus key. Everything is built and tested with simulated answers first.

**Decided while building:**
- A link that already looks dangerous isn't visited: it can't improve the verdict, and it would tell scammers that someone got it.
- "No threats found" needs a complete check. A site that turns our server away, a refused step or a silent list gives "Nothing suspicious found" instead.
- A match only on Google's list says "Likely dangerous", because Google's rules forbid sounding certain. Only those warnings carry its credit.
- Certificate details move to Task 9. A site with a bad certificate counts as unreachable until then.
- The online part is built only in development and with `--mode online`, until Task 10. The page on GitHub Pages has no server.
- Site age is unknown for endings whose registry isn't in IANA's directory, such as `.es`, `.io` and `.co`.

- Questions to the lists and registries are asked once more when the connection drops, which happened with URLhaus. Links are never visited twice.

**Verified with real answers (2026-12-23):** Google flags its phishing, malware and unwanted software test pages (`http://testsafebrowsing.appspot.com/s/phishing.html`), URLhaus flags an active entry, and Wikipedia is on neither list.

### Task 9: Sandbox (idea 4)

**Files:** Create `src/worker/sandbox.ts` (gets and closes a browser), `visit.ts` (the visit), `devtools.ts`, `forms.ts`, `src/web/Preview.svelte`, `e2e/sandbox/`. Modify `cloudflare.config.ts`, `src/worker/index.ts`, `src/engine/online.ts`.

**Interfaces, consumes:** `SandboxAllowance.take`, `checkTarget`. **Produces:** `POST /api/look -> Sight` (see `src/engine/online.ts`)

- [x] Every request the remote page makes passes `checkTarget`; downloads are blocked and reported; it never types or clicks
- [x] A password or card form on a site that imitates a brand is strong; on another new site, medium
- [x] The result says some scam sites hide from automated browsers
- [x] Try it with Cloudflare's local tools and their Chrome

**Decided while building:**
- The visitor presses "Look inside safely". Looking at every link would use up the free 10 minutes at once. Links already known to be dangerous get no look.
- It speaks Chrome's own control language directly, without an extra package. That allows checking every request.
- A look runs in a Durable Object. A busy page takes about 50 ms of computing, and a normal request gets 10 ms.
- A page can't open direct connections (WebSocket, WebRTC, WebTransport), because those can't be checked. Service workers never start.
- New: a page that asks for a password or card and calls itself a known brand, on another site, is medium.
- If a script leads to another page, that page's address, age and threat lists are checked too.
- It asks for browsers through `BROWSER.fetch`, as Cloudflare's Puppeteer library does. The binding's own methods, such as `acquire()`, don't exist in the local tools, so they couldn't be tested.
- Cloudflare's Chrome refuses pages without https and offers no way to continue. The page says so.
- Only a certificate's end date is shown. The issuer's name, such as "YE1", means nothing to most people.

**Verified (2026-12-23):** 31 tests with a real Chrome against hostile pages on this computer. Copies without the guards fail them. Real visits to Wikipedia, GitHub's login and BBC News work, and an expired certificate is noticed.

**To check in Task 10:** the same looks with the real service, including the "busy" answer.

### Task 10: Launch on Cloudflare (idea 7)

- [x] The owner has a free Cloudflare account; the keys were sent from `.dev.vars` with the first launch
- [x] Real security headers (idea 22), from `HEADERS` in `vite.config.ts`
- [x] Deploy, after approval: https://qreader.vpalonsky.workers.dev/
- [x] The privacy notice names the new host
- [ ] The GitHub Pages address redirects to the new one: ready in `moved/`, published by the next push to `main`
- [ ] After the launch: remove the version without a server, if nothing needs it any more

**Decided while building:**
- `vite build` makes the version for Cloudflare. The browser tests run against that same build.
- The sign-in asks for 4 permissions instead of the default 477.
- The first launch sent the keys with `--secrets-file .dev.vars`. Later ones keep them.
- The redirect comes last, once the new address works.

**Verified live (2026-12-24):** security headers, refusals of private addresses and other sites, redirects, age, both threat lists, and looks at GitHub's login and Wikipedia (3 s). "Busy" works and costs nobody a look: the free plan opens one new browser every 20 seconds for everyone together.
