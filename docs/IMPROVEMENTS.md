# QReader improvements

The full idea list and what was chosen, so work can continue in any session.
Update the status when an idea is finished.

**Purpose:** a free website that checks a QR code or link and tells people how risky it is before they open it.

**Decisions (2026-12-22)**

- The website is the product. The Rust desktop app gets removed (it stays in git history).
- Budget: free services only. No deadline.
- Technology: TypeScript, Cloudflare Workers, Cloudflare Browser Run, `zxing-wasm`, Google Safe Browsing, URLhaus.
- Assumption: the site makes no money. Safe Browsing and URLhaus are only free for non-commercial use.
- QReader never says "100% safe". The best result is "No threats found".

Status: `todo`, `doing`, `done`, `dropped`

## Chosen: wave 1, a useful checker without a backend

| # | Idea | Origin | Difficulty | Impact | Status |
|---|---|---|---|---|---|
| 8 | Remove the desktop app (`src/`, `Cargo.toml`, `Cargo.lock`) | Owner | Easy | Medium | done |
| 23 | New foundation: TypeScript, separate check engine, automated tests | Claude | Medium | High | done |
| 1 | Scan, paste or upload in one place | Owner | Medium | High | done |
| 2 | Instant checks on the device: lookalike names, hidden real domain, raw IP address, shorteners, risky file types | Owner | Medium | High | done |
| 5 | Risk verdict with reasons and advice | Owner | Medium | High | done |

## Chosen: wave 2, online checks and sandbox

| # | Idea | Origin | Difficulty | Impact | Status |
|---|---|---|---|---|---|
| 9 | Fix status bugs: stuck "Starting camera...", silent repeat scans, false scanner errors | Claude | Easy | High | done |
| 10 | Replace ZXing from an outside site with self-hosted `zxing-wasm` | Claude | Medium | High | done |
| 20 | Private by default: no link logging, clear notice of what is sent where | Claude | Easy | High | done |
| 6 | New UX/UI, with better visuals | Owner | Medium | High | done |
| 7 | Deploy page and backend on Cloudflare; the old address redirects | Owner | Medium | High | done: https://qreader.vpalonsky.workers.dev/ |
| 21 | Backend abuse protection: rate limits, blocked internal addresses, time and size caps | Claude | Medium | High | done |
| 3 | Online checks: redirects, domain age, threat lists (certificate details come with the sandbox) | Owner | Medium | High | done |
| 4 | Sandbox preview: a remote browser opens the link and flags password or card forms | Owner | Hard | High | done |
| 22 | Security headers that block unapproved scripts and stop other sites from embedding the page | Claude | Easy | Medium | done |

## Chosen: wave 3, more help for more people (2026-12-25)

Built in this order. The second language comes after the ideas that add most text.

| # | Idea | Origin | Difficulty | Impact | Status |
|---|---|---|---|---|---|
| 11 | Explain codes that aren’t links (Wi-Fi, message, call, payment, contact and more): what each would do, what’s inside and its risks | Claude | Medium | High | done, live |
| 15 | "I already opened it" guide: steps after a typed password, card details or a download | Claude | Easy | Medium | done, live |
| 24 | Accuracy test set of known scam and normal links | Claude | Medium | High | done, live: [results](ACCURACY.md) |
| 18 | Second language: Spanish | Claude | Medium | Medium | done, live |
| 29 | Browser extension: right-click any link to check it | Claude | Hard | Medium | dropped by the owner: the Chrome store charges a $5 fee |
| 26 | Docs cleanup: accurate README, license, remove the finished checklist | Claude | Easy | Low | done: MIT license |
| 12 | Simpler camera: flashlight button on phones that allow it. One tap and the rear camera already worked | Claude | Medium | Medium | done, not published |
| 14 | Copy button for links and texts. The real site was already highlighted. No "Open anyway": it would invite people into scams | Claude | Easy | Medium | done, not published |

## Future improvements (not chosen yet)

### UX and accessibility

| # | Idea | Difficulty | Impact | Notes |
|---|---|---|---|---|
| 13 | Hide the Debug Log unless `?debug` is in the address | Easy | Medium | |
| 16 | Installable app with Android "Share to QReader" | Medium | Medium | |
| 17 | Local history, stored on the device and erasable | Easy | Low | |
| 19 | Accessibility: announced results, readable colors, icon plus text | Easy | Medium | |

### Security, code and quality

| # | Idea | Difficulty | Impact | Notes |
|---|---|---|---|---|
| 25 | Block publishing when tests fail | Easy | Medium | Done together with 23 |

### Bigger moves

| # | Idea | Difficulty | Impact | Notes |
|---|---|---|---|---|
| 27 | New name that says protection, not just reading | Easy | Medium | Best before 7 |
| 28 | Telegram bot: forward a link, get a verdict | Medium | Medium | Needs 3 |
| 30 | Community reports of scam QR codes | Hard | Medium | Risk: false reports, moderation work |

## Free service limits (checked 2026-12-22)

| Service | Free limit | Source |
|---|---|---|
| Cloudflare Workers | 100,000 requests a day, 10 ms of processing and 50 outgoing requests each | https://developers.cloudflare.com/workers/platform/limits/ |
| Cloudflare static files | Unlimited | https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/ |
| Cloudflare Browser Run | 10 minutes a day | https://developers.cloudflare.com/browser-run/limits/ |
| Google Safe Browsing | Default quota, non-commercial only, warnings must credit Google | https://developers.google.com/safe-browsing/reference/Appropriate.Usage |
| URLhaus | Fair use, free key required | https://urlhaus.abuse.ch/api/ |

Rejected: VirusTotal (500 free requests a day, non-commercial), urlscan.io (limits on sharing results), Cloudflare URL Scanner (free scans are public, which could expose private links).
