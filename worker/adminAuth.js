import { createRemoteJWKSet, jwtVerify } from 'jose';

export const ADMIN_EMAIL = 'zackt.atp@gmail.com';

const jwksCache = new Map();

function getJwks(jwksUrl) {
  let cached = jwksCache.get(jwksUrl);
  if (!cached) {
    cached = createRemoteJWKSet(new URL(jwksUrl), {
      cacheMaxAge: 5 * 60 * 1000,
    });
    jwksCache.set(jwksUrl, cached);
  }
  return cached;
}

function validateTeamDomain(raw, allowLocal) {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.trim().replace(/\/+$/, '');
  if (!cleaned) return '';
  if (/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/i.test(cleaned)) {
    return cleaned;
  }
  if (allowLocal && /^http:\/\/127\.0\.0\.1:\d+$/i.test(cleaned)) {
    return cleaned;
  }
  return '';
}

function parseCookies(headerValue) {
  const out = {};
  if (!headerValue) return out;
  const parts = headerValue.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) out[key] = val;
  }
  return out;
}

export async function verifyAdminRequest(request, env) {
  const allowLocal = env?.ALLOW_LOCAL_JWKS === '1';
  const teamDomain = validateTeamDomain(env?.CF_ACCESS_TEAM_DOMAIN, allowLocal);
  const rawAud = typeof env?.CF_ACCESS_AUD === 'string' ? env.CF_ACCESS_AUD : '';
  const audList = rawAud
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  if (!teamDomain || audList.length === 0) {
    return {
      ok: false,
      status: 503,
      code: 'ACCESS_NOT_CONFIGURED',
      error:
        'Cloudflare Access env vars (CF_ACCESS_TEAM_DOMAIN, CF_ACCESS_AUD) are not configured on this Worker yet.',
    };
  }

  let token = (request.headers.get('Cf-Access-Jwt-Assertion') || '').trim();
  if (!token) {
    const cookies = parseCookies(request.headers.get('Cookie') || '');
    token = (cookies.CF_Authorization || '').trim();
  }

  if (!token) {
    return {
      ok: false,
      status: 401,
      code: 'UNAUTHENTICATED',
      error: `Sign in through Cloudflare Access as ${ADMIN_EMAIL}.`,
    };
  }

  try {
    const jwks = getJwks(`${teamDomain}/cdn-cgi/access/certs`);
    const { payload } = await jwtVerify(token, jwks, {
      issuer: teamDomain,
      audience: audList.length === 1 ? audList[0] : audList,
      algorithms: ['RS256'],
    });

    const email = String(payload?.email || '')
      .trim()
      .toLowerCase();

    if (email !== ADMIN_EMAIL) {
      return {
        ok: false,
        status: 403,
        code: 'FORBIDDEN_EMAIL',
        error: `Access denied. Only ${ADMIN_EMAIL} is authorized.`,
        email: email || undefined,
      };
    }

    return { ok: true, email };
  } catch {
    return {
      ok: false,
      status: 401,
      code: 'INVALID_TOKEN',
      error: 'Invalid or expired Cloudflare Access token.',
    };
  }
}
