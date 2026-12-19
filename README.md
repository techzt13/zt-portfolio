# Zack Tudor — Portfolio (`zacktudor.com`)

Interactive 3D portfolio built with **React 19**, **Vite**, **React Router**, **Three.js**, and **GSAP**, hosted on Cloudflare Workers Static Assets.

- **`/`** — **Interactive 3D Court**: playable 3D WebGL scene with stations for Projects (`Speakly`, `Bits & Boards`, `AIOS`, `ToolBox`), About (`ZACK // TECH BENCH`), playable `Court Rally` Arcade CRT, Contact Comms Tower, and Match Point Overclock mode.
- **`/tools` & `/tools/:slug`** — Modular browser utilities hub wired cleanly for adding new tools without touching the 3D court.
- **`share.zacktudor.com/<name>`** — Hidden live text/code pad and drag-and-drop file drop hosted on the same Worker using SQLite-backed Durable Objects (`ShareRoom`). Zero links from the main site.
- **`share.zacktudor.com/_admin`** — Admin console locked via Cloudflare Access (cryptographically verifying `zackt.atp@gmail.com`) to list rooms (`ShareIndex` DO), extend or pin expiry, inspect/delete files, unlock rooms, pause uploads, and manage `go.zacktudor.com` short links + instant QR codes.
- **`go.zacktudor.com/<slug>`** — Private URL shortener backed by `ShareIndex` SQLite storage. Links are created/managed exclusively inside `share.zacktudor.com/_admin`, with instant PNG/SVG QR codes, click tracking, optional expiry or max-clicks limits, and optional PBKDF2-SHA256 passcode gates. Zero links from the main site.

## Development

```bash
npm install
npm run dev
```

To run the full Worker + Durable Objects runtime locally (for `share.*` and `go.*`):

```bash
npx wrangler dev
```

Build production bundle (`dist/`):

```bash
npm run build
```

## Adding a New Tool

1. Create a React component in `src/tools/MyTool.jsx`.
2. Add an entry to `TOOLS` in `src/tools/registry.js` (`slug`, `name`, `tag`, `summary`, `component`).
3. Visit `/tools/<slug>` (also works offline and on Cloudflare via `not_found_handling: "single-page-application"`).

## Cloudflare Workers Deployment (`wrangler.jsonc`)

1. Connect `techzt13/zt-portfolio` in **Cloudflare Workers & Pages** → **Create** → **Workers** (Git integration).
2. Build command: `npm run build` · Deploy command: `npx wrangler deploy`.
3. `wrangler.jsonc` serves `./dist` as Workers Static Assets (`ASSETS` binding with SPA fallback, `run_worker_first: ["/*", "!/assets/*"]`) and binds the SQLite-backed `ShareRoom` (`v1`) and `ShareIndex` (`v2`) Durable Objects.
4. To expose the hidden share and short-link subdomains, open the `zt-portfolio` Worker in the Cloudflare Dashboard → **Settings** → **Domains & Routes** → **Add** → **Custom Domain** → add `share.zacktudor.com` and `go.zacktudor.com`.
5. To unlock `share.zacktudor.com/_admin`, create a Self-Hosted Cloudflare Zero Trust Access application on `share.zacktudor.com/_admin` allowing only `zackt.atp@gmail.com` (via One-Time PIN), then set `CF_ACCESS_TEAM_DOMAIN` (`https://<team>.cloudflareaccess.com`) and `CF_ACCESS_AUD` in Worker **Settings → Variables and Secrets**.
