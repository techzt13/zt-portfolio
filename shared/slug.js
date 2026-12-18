export const SUPPORTED_LANGUAGES = [
  { id: 'plain', label: 'Plain Text', ext: 'txt' },
  { id: 'javascript', label: 'JavaScript / JSX', ext: 'js' },
  { id: 'typescript', label: 'TypeScript / TSX', ext: 'ts' },
  { id: 'python', label: 'Python', ext: 'py' },
  { id: 'html', label: 'HTML', ext: 'html' },
  { id: 'css', label: 'CSS', ext: 'css' },
  { id: 'json', label: 'JSON', ext: 'json' },
  { id: 'markdown', label: 'Markdown', ext: 'md' },
  { id: 'cpp', label: 'C / C++', ext: 'cpp' },
  { id: 'java', label: 'Java', ext: 'java' },
  { id: 'rust', label: 'Rust', ext: 'rs' },
  { id: 'sql', label: 'SQL', ext: 'sql' },
  { id: 'xml', label: 'XML', ext: 'xml' },
];

const RESERVED_SEGMENTS = new Set([
  'api',
  '_admin',
  'assets',
  'robots.txt',
  'favicon.ico',
  'index.html',
]);

export function normalizeSlug(raw) {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Missing room name.' };
  }

  let decoded = raw;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    return { ok: false, error: 'Malformed URL path.' };
  }

  const trimmed = decoded
    .trim()
    .replace(/^\/+|\/+$/g, '')
    .replace(/\/{2,}/g, '/')
    .replace(/\s+/g, '-')
    .toLowerCase();

  if (!trimmed) {
    return { ok: false, error: 'Enter a room name.' };
  }

  if (trimmed.length > 120) {
    return { ok: false, error: 'Room path cannot exceed 120 characters.' };
  }

  const segments = trimmed.split('/');
  if (segments.some((seg) => !seg || seg === '.' || seg === '..')) {
    return { ok: false, error: 'Invalid path segment in room name.' };
  }

  if (RESERVED_SEGMENTS.has(segments[0])) {
    return { ok: false, error: `"${segments[0]}" is reserved.` };
  }

  if (!/^[a-z0-9._/-]+$/.test(trimmed)) {
    return {
      ok: false,
      error: 'Use letters, numbers, dots, dashes, underscores, or slashes.',
    };
  }

  return { ok: true, slug: trimmed };
}

export function detectLanguageFromSlug(slug) {
  if (typeof slug !== 'string') return 'plain';
  const lastSegment = slug.split('/').pop() || '';
  const dotIdx = lastSegment.lastIndexOf('.');
  if (dotIdx <= 0 || dotIdx === lastSegment.length - 1) {
    return 'plain';
  }
  const ext = lastSegment.slice(dotIdx + 1).toLowerCase();

  switch (ext) {
    case 'js':
    case 'mjs':
    case 'cjs':
    case 'jsx':
      return 'javascript';
    case 'ts':
    case 'tsx':
      return 'typescript';
    case 'py':
      return 'python';
    case 'html':
    case 'htm':
      return 'html';
    case 'css':
    case 'scss':
      return 'css';
    case 'json':
      return 'json';
    case 'md':
    case 'markdown':
      return 'markdown';
    case 'c':
    case 'h':
    case 'cpp':
    case 'cc':
    case 'hpp':
      return 'cpp';
    case 'java':
      return 'java';
    case 'rs':
      return 'rust';
    case 'sql':
      return 'sql';
    case 'xml':
    case 'svg':
      return 'xml';
    default:
      return 'plain';
  }
}

export function generateRandomSlug() {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  let suffix = '';
  const cryptoObj = typeof globalThis !== 'undefined' ? globalThis.crypto : null;
  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    const bytes = new Uint8Array(6);
    cryptoObj.getRandomValues(bytes);
    for (let i = 0; i < bytes.length; i += 1) {
      suffix += alphabet[bytes[i] % alphabet.length];
    }
  } else {
    for (let i = 0; i < 6; i += 1) {
      suffix += alphabet[Math.floor(Math.random() * alphabet.length)];
    }
  }
  return `pad-${suffix}`;
}
