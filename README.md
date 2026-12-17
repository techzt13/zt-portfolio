# Zack Tudor — Portfolio (`zacktudor.com`)

Personal portfolio for Zack Tudor (`@techzt13`), built as a single self-contained static HTML file with an embedded WebGL 3D depth-map spatial hero, embedded `AU Grotesk` (`TeX Gyre Heros`) `.woff2` subsets, and zero external runtime dependencies.

## Preview Locally

Open `index.html` directly in any modern browser—no build step or server required.

## Deploy on Cloudflare Pages

1. In the Cloudflare Dashboard, open **Workers & Pages** → **Create** → **Pages** → **Connect to Git**.
2. Select **`techzt13/zt-portfolio`**.
3. Configure build settings:
   - **Framework preset:** `None`
   - **Build command:** *(leave blank)*
   - **Build output directory:** `/`
4. Click **Save and Deploy**, then add **`zacktudor.com`** under **Custom domains** → **Set up a custom domain** → **Activate domain**.
