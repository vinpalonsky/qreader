# QReader

A website that checks a QR code or link before you open it.

**Status:** today it scans QR codes with your camera and shows their content. Safety checks are being built. See the [improvement list](docs/IMPROVEMENTS.md) and the [design](docs/superpowers/specs/2026-12-22-link-safety-checker-design.md).

Live site: https://vinpalonsky.github.io/qreader/

## Run it on your computer

The website is in `docs/`.

```bash
python3 -m http.server 8080 --directory docs
```

Then open http://localhost:8080. Phones only allow the camera on secure (HTTPS) sites, so use the live site to test on a phone.

## Publishing

GitHub Actions publishes `docs/` to GitHub Pages when a change to it reaches `main`.
