# QReader link safety checker: design

Status: waiting for the owner's approval. Idea numbers refer to `docs/IMPROVEMENTS.md`.

## Intent

People meet QR codes and links they can't judge: on a parking meter, in a message, on a poster. QReader takes one in, checks it, and says in plain words how risky it is before they open it.

**Goals**

- Someone with no technical knowledge understands the answer in a few seconds, on a phone.
- Every verdict shows its reasons.
- It runs on free services only.

**Non-goals for these two waves:** accounts, history, browser extension, bots, languages other than English, scanning downloaded files for viruses.

**Anti-goals: what would make this a failure even if it works**

- Telling someone a link is safe when we only failed to find a problem.
- Hiding that some checks did not run.
- Leaking private links by logging or publishing them.
- Becoming a free tool for attacking other sites.

## Approaches considered

1. **Everything in the browser, on GitHub Pages.** Simple and private, but it can't follow redirects, keep keys secret or open links in a sandbox. Rejected: it can't deliver the owner's idea.
2. **TypeScript page and backend on Cloudflare Workers (chosen).** One project, one language, one free host with a remote browser included. Cost: the sandbox is limited to 10 minutes a day.
3. **Own server with Docker and Chrome, backend in Rust.** No daily sandbox cap and full control. Rejected: needs a paid or home server, and we would have to secure a machine that opens hostile pages.

The owner handed over the technology choice and approved using the researched stack.

## Parts

| Part | Folder | Job |
|---|---|---|
| Check engine | `src/engine/` | Pure functions: text in, findings and verdict out. No network, no page access. Used by the page and the backend. |
| Page | `src/web/` | Svelte interface, camera, image upload, paste |
| Backend | `src/worker/` | Online checks and sandbox. Holds the keys. |
| Tests | next to the code, `e2e/` for the browser | |

Tools: Vite, TypeScript, Svelte, Vitest, Playwright (using the Chrome already installed), `zxing-wasm`, `tldts` (finds the real domain in an address) and Cloudflare's `cf` tool. Cloudflare recommends `cf` over `wrangler` for new projects.

## Flow

1. A person scans, pastes or uploads. Everything becomes text on the device.
2. If it is not a web link, the page shows the text and says what kind of code it is. Detailed explanations are idea 11, for later.
3. The engine checks the address on the device and shows a first verdict at once.
4. The page asks the backend for online checks and updates the verdict. If the link seems to carry a personal code (such as a password reset), the page asks first: visiting such a link can use it up.
5. The person may press "Look inside safely" to run the sandbox.

## Checks

**On the device (2):** lookalike letters and known brand names in the wrong place, `@` trick, raw IP address, many subdomains, link shorteners, unusual port, no HTTPS, risky file types, `javascript:` and `data:` links.

**Online (3):** redirect chain, domain age, threat lists, and whether HTTPS works.

- Domain age comes from RDAP, the public domain registry service. Some endings, including `.io`, `.co`, `.me`, `.es`, `.de` and `.mx`, are missing from its public directory. Those show "age unknown", which never counts as good or bad.
- Google Safe Browsing is asked with partial fingerprints of the address, not the address itself. Its warnings use Google's required wording and credit.
- URLhaus needs the full address. The privacy notice says so.
- Workers can't read certificate details, so those come from the sandbox.

**Sandbox (4):** Cloudflare Browser Run opens the link in a fresh remote browser, never on the visitor's device. It returns a screenshot, the final address, certificate details, and whether the page asks for a password or card or starts a download. It never types, clicks or saves files. The result says that some scam sites hide from automated browsers.

## Verdict (5)

Each finding is strong, medium, weak or information only.

| Verdict | When |
|---|---|
| Dangerous | Any strong finding |
| Suspicious | One medium finding, or two weak ones |
| No threats found | Anything else, listing what was checked |

If a check fails or hits a limit, the verdict says which one did not run. Before online checks exist (wave 1), the best result reads "Nothing suspicious in the address" and says that only the address was checked.

## Look (6)

Road signs: the visual language people already obey without reading instructions.

- **Shape and color together:** red octagon for Dangerous, yellow triangle for Suspicious, green circle for No threats found. Color is never the only signal.
- **The address is the hero.** It is shown large, taken apart, with the real domain marked.
- **Type:** Overpass, based on the US highway sign alphabet. Overpass Mono for addresses, where `l` and `1` must look different. Both are served from our own site.
- **Palette:** sign blue `#0A4DA6`, stop red `#B8202A`, warning yellow `#FFC20E`, go green `#00713D`, asphalt `#20262C`, white.
- Dark mode, visible keyboard focus and reduced motion are supported.

## Privacy and abuse (20, 21)

- The backend never logs or stores links. Request logging records only the check type, time taken and result.
- A short notice says what is sent, to whom, before the first online check.
- Every address, including each redirect step, must be `http` or `https`, on a normal port, and not internal.
- Up to 8 redirects, 5 seconds per request, 15 seconds per sandbox run.
- Per-visitor limits by the minute. The sandbox also has a daily limit per visitor, so one person can't use up everyone's 10 minutes. It keeps only a scrambled visitor code, cleared daily.
- Text from codes and pages is always shown as text, never run as code.

## Testing

- Engine: automated tests for each check, with scam-style and normal addresses.
- Backend: tests with simulated services, including failures, limits and redirects to internal addresses.
- Page: browser tests with a simulated camera, a pasted link and an uploaded image, including the status bugs from idea 9.

## Order of work

One idea at a time, checked with the owner after each.

1. **8** Remove the desktop app.
2. **23** Foundation. GitHub Pages keeps working by publishing the built page.
3. **1 with 9 and 10** Input, new QR library and camera fixes. All three rewrite the same camera code.
4. **2** Instant checks.
5. **5 with 6** Verdict and new look, designed together.
6. **20** Privacy notice and rules.
7. **21** Abuse protection, before the backend is public.
8. **3** Online checks, tested locally.
9. **4** Sandbox, tested locally.
10. **7** Deploy to Cloudflare. The GitHub Pages address becomes a redirect.

## Needed from the owner, later

A free Cloudflare account, a free Google Safe Browsing key and a free URLhaus key. Each is entered by the owner directly, never in chat. Nothing is pushed, merged or deployed without asking.
