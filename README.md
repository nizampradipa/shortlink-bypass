# Shortlink Inspector

A local-first responsive web app that expands standard HTTP redirect shortlinks (`bit.ly`, `tinyurl.com`, `t.co`, `is.gd`, etc.), visualizes the full redirect-hop chain, and inspects destination safety and page metadata.

## Quick Start

```bash
cd shortlink-inspector
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

### Access from your phone (same Wi-Fi)

```bash
npm run dev:lan
```

Then visit `http://<your-computer-local-ip>:3000` on your phone.

## Optional: External Reputation Check

Local heuristic checks (HTTPS, Punycode/IDN, raw IP hosts, embedded credentials, deceptive subdomains, suspicious TLDs) run out of the box with zero configuration.

To additionally check destinations against **Google Safe Browsing API v4**, copy `.env.example` to `.env.local` and set `SAFE_BROWSING_API_KEY`.

## Tests

```bash
npm test
```
