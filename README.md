# QReader

A website that checks a QR code or link before you open it.

**Status:** you can scan a QR code, paste a link or choose a photo, and get a verdict on its address, with reasons, without opening it. Checks of the website itself are being built. See the [improvement list](docs/IMPROVEMENTS.md) and the [design](docs/superpowers/specs/2026-12-22-link-safety-checker-design.md).

Live site: https://vinpalonsky.github.io/qreader/

## Privacy

Checks run in the visitor's browser. Links, QR codes and photos are never sent or saved, and there are no cookies, ads or tracking. The published page also tells the browser to block contact with any other site (see `ALLOWED` in `vite.config.ts`), and `e2e/privacy.spec.ts` tests these promises.

## Run it on your computer

You need [Node.js](https://nodejs.org) 24 or newer.

```bash
npm install
npm run dev
```

Then open the address it prints. This also starts the server for the online checks, which the page doesn't use yet. It runs only on your computer and needs no Cloudflare account. Phones only allow the camera on secure (HTTPS) sites, so use the live site to test on a phone.

## Check your changes

| Command | What it does |
|---|---|
| `npm run check` | Finds type errors |
| `npm test` | Runs the fast logic tests |
| `npm run build` | Builds the page into `dist/` |
| `npm run e2e` | Tests the built page in Google Chrome with a simulated camera |

## Where things are

| Folder | Contents |
|---|---|
| `src/web/` | The page (Svelte) |
| `src/engine/` | The safety checks: plain logic, no network or page access |
| `src/worker/` | The server for online checks (Cloudflare Workers). Not published yet |
| `e2e/` | Browser tests |
| `docs/` | Plans, design and ideas |

## Publishing

When a change reaches `main`, GitHub Actions runs every check above and publishes the page to GitHub Pages only if they all pass.
