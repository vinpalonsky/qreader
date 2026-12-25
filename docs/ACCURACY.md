# How accurate is QReader?

Measured on 2026-12-25 with `npm run accuracy`. "Noticed" means that the verdict is suspicious or dangerous.

| Links | Count | Before | After |
|---|---|---|---|
| Recent scams noticed, by address only | 148 | 6.1% | 57.4% |
| Recent scams noticed, with Google's threat list | 148 | 20.3% | 64.2% |
| Popular sites warned about by mistake | 2,518 | 0.2% | 0.1% |
| Pages linked from Wikipedia warned about by mistake | 1,231 | 0.4% | 0.2% |

"After" is with the improvements this test led to: warnings for free hosting without a known owner, fake country sites of worldwide brands, more brands, more misspellings, server numbers used as names, cheap endings and official-sounding words.

## How it's measured

- Scams come from the [OpenPhish](https://openphish.com/) community feed, normal sites from [Tranco](https://tranco-list.eu/), and long normal addresses from links in Wikipedia articles in 5 languages.
- Sites are split in two halves. We read the mistakes in the study half to improve the checks. The table shows only the other half.
- The links are never opened. They stay in `.accuracy/`, which Git ignores. Google gets only short fingerprints of the scam links.

## What the numbers don't say

- The scam list is small and from one day. Many of its links are from one campaign on `pages.dev`, which appears in both halves, so the result on other days can be lower.
- Few of the normal links are on free hosting. Honest pages there, such as hobby projects, now get a "suspicious" verdict, and this test can't say how often.
- URLhaus, the site's age, redirects and the remote browser aren't measured. They can notice scams that this test counts as missed.
- About a third of the scams still got no warning. That's why QReader never says that a link is safe.

## Measure again

```bash
npm run accuracy -- download
npm run accuracy -- google
```

Add `mistakes` to see the mistakes of the study half. Downloading the scam list means accepting [OpenPhish's terms](https://openphish.com/terms.html), which don't allow commercial use.
