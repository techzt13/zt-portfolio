# Zack Tudor — Portfolio (`zacktudor.com`)

Personal portfolio for Zack Tudor (`@techzt13`), built as a single self-contained static HTML file with an embedded WebGL 3D depth-map spatial hero, embedded `AU Grotesk` (`TeX Gyre Heros`) `.woff2` subsets, and zero external runtime dependencies.

## Preview Locally

Open `index.html` directly in any modern browser—no build step or server required.

## Deploy on Cloudflare Workers (Static Assets) or Pages

### Cloudflare Workers (configured via `wrangler.jsonc`)
1. Connect **`techzt13/zt-portfolio`** in **Workers & Pages** → **Create** → **Workers** (Git integration).
2. Leave **Build command** blank and keep **Deploy command** set to `npx wrangler deploy`.
3. Under **Settings → Domains & Routes**, add **`zacktudor.com`** (and **`www.zacktudor.com`**) as a **Custom Domain**.

### Cloudflare Pages
1. Connect **`techzt13/zt-portfolio`** under **Pages** → **Connect to Git**.
2. Set **Framework preset** to `None`, leave **Build command** blank, and set **Build output directory** to `/`.
3. Add **`zacktudor.com`** under **Custom domains**.
