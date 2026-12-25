# QReader

A website that checks a QR code or link before you open it.

**Try it:** https://qreader.vpalonsky.workers.dev/

Scan a QR code, paste a link or choose a photo. QReader gives a verdict with reasons, without opening the link on your device.

- **Links:** it checks the address for tricks, where it leads, the site's age and two threat lists.
- **Look inside:** if you ask, a remote browser opens the link and shows you a picture.
- **Other codes,** such as Wi-Fi or payments: it explains what they would do and their risks.
- **After a scam:** a short guide helps people who already opened a bad link.
- **Languages:** English and Spanish. It follows the browser, and a button switches.

QReader never says that a link is safe. In our [test](docs/ACCURACY.md), about a third of recent scam links got no warning from the address check and Google's list.

## Privacy

**On your device:** QR codes and photos never leave it. There are no cookies, ads or tracking. If someone picks a language, the browser remembers that choice on the device. The page also tells the browser to block contact with any other site (see `allowed` in `vite.config.ts`), and `e2e/privacy.spec.ts` tests these promises.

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
| `npm run e2e` | Builds both and tests them in Google Chrome, which must be installed, with a simulated camera and simulated answers. `launch.spec.ts` checks the real server and its security headers |
| `npm run accuracy` | Measures how many scams QReader notices and how often it warns by mistake. See the [results](docs/ACCURACY.md) |
| `npx cf deploy --dry-run` | Rehearses a launch on Cloudflare without uploading anything |
| `npm run update-registries` | Refreshes the list of services that know a site's age |

## Where things are

| Folder | Contents |
|---|---|
| `src/web/` | The page (Svelte) |
| `src/engine/` | The safety checks: plain logic, no network or page access. `online.ts` turns the server's answers into a verdict. `es.ts` has every text in English and Spanish |
| `src/worker/` | The server for online checks and the remote browser (Cloudflare Workers) |
| `src/accuracy/` | Measures how many scams QReader notices. `npm run accuracy` uses it |
| `e2e/` | Browser tests. `sandbox/` tests the remote browser with a real Chrome |
| `scripts/` | Commands for the accuracy test and for the list of site registries |
| `moved/` | The page at the old address, which leads to the new one |
| `docs/` | [Ideas and their status](docs/IMPROVEMENTS.md), [accuracy](docs/ACCURACY.md), and the [design](docs/superpowers/specs/2026-12-22-link-safety-checker-design.md) and plans it was built from |

## Change a text

Write the English text in the code as `say("Open link")`, and add its Spanish translation to `src/engine/es.ts`. `npm run check` fails if a translation is missing, and `npm test` fails if one is unused or a component shows text without translating it.

## Publish it

The website runs on Cloudflare's free plan. Sign in once with only the access it needs, then publish:

```bash
npx cf auth login --scopes workers-scripts.read workers-scripts.write account-settings.read user-details.read
npx cf deploy
```

The keys stay at Cloudflare between launches. To change them, edit `.dev.vars` and add `--secrets-file .dev.vars`.

A push to `main` doesn't update the website. It makes GitHub run the type check and all tests, and then publish `moved/`, the redirect from the old address. A push that changes only documents runs nothing.

## Credits

QReader is built with [Svelte](https://svelte.dev), [tldts](https://github.com/remusao/tldts) and [Punycode.js](https://github.com/mathiasbynens/punycode.js) (MIT). It reads QR codes with [zxing-wasm](https://github.com/Sec-ant/zxing-wasm) (MIT), which contains [ZXing-C++](https://github.com/zxing-cpp/zxing-cpp) (Apache 2.0). Its typeface is [Overpass](https://github.com/RedHatOfficial/Overpass) (SIL Open Font License 1.1).

Threat lists come from [Google Safe Browsing](https://developers.google.com/safe-browsing) and [URLhaus](https://urlhaus.abuse.ch). Both are free only for non-commercial use.

## License

[MIT](LICENSE): you may use, change and share this code if you keep its copyright notice. The software and lists under Credits keep their own terms.
