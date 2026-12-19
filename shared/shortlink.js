export const GO_PUBLIC_ORIGIN = 'https://go.zacktudor.com';

export const RESERVED_SHORT_SLUGS = new Set([
  'robots.txt',
  'favicon.ico',
  'api',
  '_admin',
  '_go',
  'assets',
  'index.html',
  'cdn-cgi',
]);

export function normalizeShortSlug(raw) {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Missing short link slug.' };
  }

  let decoded = raw;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    return { ok: false, error: 'Malformed short link path.' };
  }

  const trimmed = decoded.trim().replace(/^\/+|\/+$/g, '').toLowerCase();

  if (!trimmed) {
    return { ok: false, error: 'Enter a short link slug.' };
  }

  if (trimmed.length > 64) {
    return { ok: false, error: 'Slug cannot exceed 64 characters.' };
  }

  if (trimmed.includes('/') || trimmed === '.' || trimmed === '..') {
    return { ok: false, error: 'Slug cannot contain slashes or dot segments.' };
  }

  if (RESERVED_SHORT_SLUGS.has(trimmed)) {
    return { ok: false, error: `"${trimmed}" is reserved.` };
  }

  if (!/^[a-z0-9._-]+$/.test(trimmed)) {
    return {
      ok: false,
      error: 'Use letters, numbers, dots, dashes, or underscores.',
    };
  }

  return { ok: true, slug: trimmed };
}

export function validateTargetUrl(raw) {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Enter a destination URL.' };
  }

  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: 'Enter a destination URL.' };
  }

  if (trimmed.length > 2048) {
    return { ok: false, error: 'Destination URL cannot exceed 2048 characters.' };
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'Enter a valid http:// or https:// URL.' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, error: 'Only http:// and https:// URLs are allowed.' };
  }

  if (parsed.hostname.toLowerCase() === 'go.zacktudor.com') {
    return { ok: false, error: 'Destination URL cannot point back to go.zacktudor.com.' };
  }

  return { ok: true, url: parsed.toString() };
}

export function generateShortCode(len = 6) {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  let out = '';
  const cryptoObj = typeof globalThis !== 'undefined' ? globalThis.crypto : null;
  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    const bytes = new Uint8Array(len);
    cryptoObj.getRandomValues(bytes);
    for (let i = 0; i < bytes.length; i += 1) {
      out += alphabet[bytes[i] % alphabet.length];
    }
  } else {
    for (let i = 0; i < len; i += 1) {
      out += alphabet[Math.floor(Math.random() * alphabet.length)];
    }
  }
  return out;
}
