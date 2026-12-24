# QReader

A website that checks a QR code or link before you open it.

**Status:** you can scan a QR code, paste a link or choose a photo, and get a verdict on its address, with reasons, without opening it. Online checks of the website (where it leads, its age and threat lists) work on your computer and will be published with the move to Cloudflare. So will the sandbox, which opens a link in a remote browser and shows a picture; it works with Cloudflare's local tools. See the [improvement list](docs/IMPROVEMENTS.md) and the [design](docs/superpowers/specs/2026-12-22-link-safety-checker-design.md).

Live site: https://vinpalonsky.github.io/qreader/

## Privacy

**On the published page,** checks run in the visitor's browser. Links, QR codes and photos are never sent or saved, and there are no cookies, ads or tracking. The page also tells the browser to block contact with any other site (see `allowed` in `vite.config.ts`), and `e2e/privacy.spec.ts` tests these promises.

**With online checks,** the link goes to QReader's server, which visits it and doesn't store or log it. URLhaus gets the full link, Google Safe Browsing gets only the first 4 bytes of each fingerprint, and the registry of the site's name gets that name. Links that seem to carry a personal code are checked only after asking, and links that already look dangerous aren't visited. `e2e/online.spec.ts` tests this.

**The sandbox** runs only when someone presses "Look inside safely". A remote browser at Cloudflare opens the link, and the visitor gets a picture. QReader keeps neither. It counts looks per visitor with a scrambled code that is deleted daily. `e2e/sandbox/` attacks this browser with hostile pages, served only on your computer.

QReader uses Google Safe Browsing. Google works to provide the most accurate and up-to-date information about unsafe web resources. However, Google cannot guarantee that its information is comprehensive and error-free: some risky sites may not be identified, and some safe sites may be identified in error.

## Run it on your computer

You need [Node.js](https://nodejs.org) 24 or newer.

```bash
npm install
npm run dev
```

Then open the address it prints. This also starts the server for the online checks. It runs only on your computer and needs no Cloudflare account.

The first time you press "Look inside safely" there, Cloudflare's tools download a separate Chrome for testing (194 MB, from Google).

The threat lists need two free keys. Without them, the page says that those lists weren't checked. Put the keys in a file named `.dev.vars`, which Git ignores:

```
GOOGLE_KEY=
URLHAUS_KEY=
```

Phones only allow the camera on secure (HTTPS) sites, so use the live site to test on a phone.

## Check your changes

| Command | What it does |
|---|---|
| `npm run check` | Finds type errors |
| `npm test` | Runs the fast logic tests |
| `npm run build` | Builds the page and its server for Cloudflare, into `.cloudflare/output/` |
| `npm run build:offline` | Builds the page without a server, into `dist/` |
| `npm run e2e` | Builds both and tests them in Google Chrome, with a simulated camera and simulated answers. `launch.spec.ts` checks the real server and its security headers |
| `npx cf deploy --dry-run` | Rehearses a launch on Cloudflare without uploading anything |
| `npm run update-registries` | Refreshes the list of services that know a site's age |

## Where things are

| Folder | Contents |
|---|---|
| `src/web/` | The page (Svelte) |
| `src/engine/` | The safety checks: plain logic, no network or page access. `online.ts` turns the server's answers into a verdict |
| `src/worker/` | The server for online checks (Cloudflare Workers). Not published yet |
| `e2e/` | Browser tests. `sandbox/` tests the remote browser with a real Chrome |
| `docs/` | Plans, design and ideas |

## Publishing

When a change reaches `main`, GitHub Actions runs every check above and publishes the page to GitHub Pages only if they all pass.
