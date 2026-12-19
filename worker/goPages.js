function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const FAVICON_DATA_URI =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%2306070a'/%3E%3Crect x='4' y='4' width='24' height='24' rx='5' fill='none' stroke='%23d8ff26' stroke-width='2.5'/%3E%3Ccircle cx='16' cy='16' r='4' fill='%23d8ff26'/%3E%3C/svg%3E";

const BASE_STYLES = `
  *, *::before, *::after { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    min-height: 100%;
    background:
      radial-gradient(circle at 18% 12%, rgba(216, 255, 38, 0.08), transparent 42%),
      radial-gradient(circle at 82% 88%, rgba(78, 240, 255, 0.06), transparent 42%),
      #06070a;
    color: #f5f6f0;
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  body {
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: 100dvh;
    padding: 20px;
  }
  .card {
    width: 100%;
    max-width: 420px;
    background: #0b0e14;
    border: 1px solid rgba(255, 255, 255, 0.11);
    border-radius: 14px;
    padding: 26px 24px;
    box-shadow: 0 24px 64px rgba(0, 0, 0, 0.55);
  }
  .kicker {
    display: inline-block;
    font-family: ui-monospace, 'SFMono-Regular', Menlo, Monaco, Consolas, monospace;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.12em;
    color: #d8ff26;
    text-transform: uppercase;
    margin-bottom: 10px;
  }
  .kicker.amber { color: #ffaa2b; }
  .kicker.muted { color: #8490a3; }
  h1 {
    margin: 0 0 8px;
    font-size: 21px;
    font-weight: 700;
    letter-spacing: -0.02em;
    word-break: break-word;
  }
  .sub {
    margin: 0;
    font-size: 14px;
    line-height: 1.5;
    color: #98a2b3;
    word-break: break-word;
  }
  .slug {
    font-family: ui-monospace, 'SFMono-Regular', Menlo, Monaco, Consolas, monospace;
    color: #f5f6f0;
    font-size: 14px;
    padding: 8px 10px;
    border-radius: 8px;
    background: #07090d;
    border: 1px solid rgba(255, 255, 255, 0.08);
    margin: 14px 0 0;
    word-break: break-all;
  }
  .slug span { color: #8490a3; }
  form {
    margin-top: 18px;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  label {
    font-family: ui-monospace, 'SFMono-Regular', Menlo, Monaco, Consolas, monospace;
    font-size: 11px;
    letter-spacing: 0.08em;
    color: #8490a3;
    text-transform: uppercase;
  }
  input[type="password"] {
    width: 100%;
    height: 44px;
    padding: 0 13px;
    border-radius: 9px;
    border: 1px solid rgba(255, 255, 255, 0.16);
    background: #06070a;
    color: #f5f6f0;
    font-size: 15px;
    font-family: ui-monospace, 'SFMono-Regular', Menlo, Monaco, Consolas, monospace;
    outline: none;
    transition: border-color 140ms ease;
  }
  input[type="password"]:focus {
    border-color: #d8ff26;
  }
  button {
    height: 44px;
    border-radius: 9px;
    border: 1px solid #d8ff26;
    background: #d8ff26;
    color: #06070a;
    font-size: 14px;
    font-weight: 700;
    letter-spacing: 0.01em;
    cursor: pointer;
    margin-top: 4px;
  }
  button:hover { background: #e2ff54; }
  button:active { transform: translateY(1px); }
  .error {
    margin-top: 12px;
    padding: 9px 12px;
    border-radius: 8px;
    border: 1px solid rgba(255, 170, 43, 0.45);
    background: rgba(255, 170, 43, 0.1);
    color: #ffaa2b;
    font-size: 13px;
    line-height: 1.4;
  }
  .footer {
    margin-top: 20px;
    font-family: ui-monospace, 'SFMono-Regular', Menlo, Monaco, Consolas, monospace;
    font-size: 11px;
    color: #5c6678;
    letter-spacing: 0.06em;
  }
`;

function htmlShell({ title, body, status = 200, method = 'GET' }) {
  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="robots" content="noindex, nofollow" />
  <link rel="icon" type="image/svg+xml" href="${FAVICON_DATA_URI}" />
  <title>${escapeHtml(title)}</title>
  <style>${BASE_STYLES}</style>
</head>
<body>
  <main class="card">
    ${body}
  </main>
</body>
</html>`;

  return new Response(method === 'HEAD' ? null : html, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'X-Robots-Tag': 'noindex, nofollow',
      'Cache-Control': 'private, no-store',
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy':
        "default-src 'none'; style-src 'unsafe-inline'; img-src data:; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
    },
  });
}

export function renderGoLanding({ method = 'GET' } = {}) {
  return htmlShell({
    title: 'go.zacktudor.com',
    status: 200,
    method,
    body: `
      <span class="kicker">PRIVATE SHORT LINKS</span>
      <h1>go.zacktudor.com</h1>
      <p class="sub">Enter a valid short link path to redirect.</p>
      <div class="footer">NOINDEX // DIRECT ACCESS ONLY</div>
    `,
  });
}

export function renderPasscodeGate({
  slug,
  title = '',
  errorMessage = '',
  status = 200,
  method = 'GET',
}) {
  const safeSlug = escapeHtml(slug);
  const safeTitle = title ? escapeHtml(title) : '';
  const actionPath = `/${encodeURIComponent(slug)}`;

  return htmlShell({
    title: safeTitle ? `${safeTitle} — go.zacktudor.com` : 'Passcode required — go.zacktudor.com',
    status,
    method,
    body: `
      <span class="kicker amber">LOCKED LINK</span>
      <h1>${safeTitle || 'Passcode required'}</h1>
      <p class="sub">Enter the passcode to open this link.</p>
      <div class="slug"><span>go.zacktudor.com/</span>${safeSlug}</div>
      ${errorMessage ? `<div class="error" role="alert">${escapeHtml(errorMessage)}</div>` : ''}
      <form method="POST" action="${actionPath}">
        <label for="passcode">Passcode</label>
        <input
          id="passcode"
          name="passcode"
          type="password"
          autocomplete="off"
          required
          autofocus
          placeholder="Enter passcode"
        />
        <button type="submit">Continue</button>
      </form>
      <div class="footer">GO.ZACKTUDOR.COM</div>
    `,
  });
}

export function renderGoStatusPage({
  status = 404,
  code = '404',
  heading = 'Link not found',
  detail = 'No short link exists at this path.',
  method = 'GET',
}) {
  const kickerClass = status === 410 ? 'kicker amber' : 'kicker muted';
  return htmlShell({
    title: `${heading} — go.zacktudor.com`,
    status,
    method,
    body: `
      <span class="${kickerClass}">${escapeHtml(code)}</span>
      <h1>${escapeHtml(heading)}</h1>
      <p class="sub">${escapeHtml(detail)}</p>
      <div class="footer">GO.ZACKTUDOR.COM</div>
    `,
  });
}
