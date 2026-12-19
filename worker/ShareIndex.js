import { DurableObject } from 'cloudflare:workers';
import {
  generateShortCode,
  normalizeShortSlug,
  validateTargetUrl,
} from '../shared/shortlink.js';

const FREE_STORAGE_QUOTA_BYTES = 5 * 1024 * 1024 * 1024;
const EXPIRY_PRUNE_GRACE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_CLICKS_CAP = 1_000_000;
const FAIL_WINDOW_MS = 60 * 1000;
const MAX_FAIL_ATTEMPTS = 10;

const encoder = new TextEncoder();

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'private, no-store',
    },
  });
}

function bytesToHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex) {
  if (typeof hex !== 'string' || hex.length % 2 !== 0) return null;
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    const val = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    if (Number.isNaN(val)) return null;
    out[i] = val;
  }
  return out;
}

function timingSafeEqualHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) {
    return false;
  }
  const bytesA = hexToBytes(a);
  const bytesB = hexToBytes(b);
  if (!bytesA || !bytesB || bytesA.length !== bytesB.length) return false;
  let diff = 0;
  for (let i = 0; i < bytesA.length; i += 1) {
    diff |= bytesA[i] ^ bytesB[i];
  }
  return diff === 0;
}

function randomHex(numBytes) {
  const bytes = new Uint8Array(numBytes);
  crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

async function hashPasscode(passcode, saltHex) {
  const saltBytes = hexToBytes(saltHex);
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(passcode),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes,
      iterations: 100000,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return bytesToHex(new Uint8Array(bits));
}

function serializeShortLink(row, now = Date.now()) {
  const enabled = Boolean(row.enabled);
  const clicks = Number(row.clicks || 0);
  const maxClicks =
    row.max_clicks === null || row.max_clicks === undefined
      ? null
      : Number(row.max_clicks);
  const expiresAt =
    row.expires_at === null || row.expires_at === undefined
      ? null
      : Number(row.expires_at);

  let status = 'active';
  if (!enabled) {
    status = 'paused';
  } else if (expiresAt !== null && now >= expiresAt) {
    status = 'expired';
  } else if (maxClicks !== null && clicks >= maxClicks) {
    status = 'limit_reached';
  }

  return {
    slug: row.slug,
    targetUrl: row.target_url,
    title: row.title || '',
    clicks,
    maxClicks,
    expiresAt,
    locked: Boolean(row.passcode_hash),
    enabled,
    status,
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
    lastClickedAt:
      row.last_clicked_at === null || row.last_clicked_at === undefined
        ? null
        : Number(row.last_clicked_at),
  };
}

function parseMaxClicks(raw) {
  if (raw === null || raw === '' || raw === undefined) {
    return { ok: true, value: null };
  }
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1 || n > MAX_CLICKS_CAP) {
    return {
      ok: false,
      error: `maxClicks must be an integer between 1 and ${MAX_CLICKS_CAP}.`,
    };
  }
  return { ok: true, value: n };
}

function parseExpiry(body, now) {
  if ('expiresDays' in body && body.expiresDays !== '' && body.expiresDays !== null && body.expiresDays !== undefined) {
    const days = Number(body.expiresDays);
    if (!Number.isFinite(days) || days <= 0 || days > 3650) {
      return { ok: false, error: 'expiresDays must be between 0.01 and 3650.' };
    }
    return { ok: true, value: now + Math.round(days * DAY_MS) };
  }
  if ('expiresAt' in body) {
    if (body.expiresAt === '' || body.expiresAt === null || body.expiresAt === undefined) {
      return { ok: true, value: null };
    }
    const ts = Number(body.expiresAt);
    if (!Number.isFinite(ts) || !Number.isInteger(ts) || ts <= 0) {
      return { ok: false, error: 'expiresAt must be a positive timestamp.' };
    }
    return { ok: true, value: ts };
  }
  if ('expiresDays' in body && (body.expiresDays === '' || body.expiresDays === null)) {
    return { ok: true, value: null };
  }
  return { ok: true, provided: false, value: null };
}

export class ShareIndex extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.schemaReady = false;
    this.linkFailAttempts = new Map();
  }

  ensureSchema() {
    if (this.schemaReady) return;
    this.ctx.storage.transactionSync(() => {
      this.sql.exec(`
        CREATE TABLE IF NOT EXISTS rooms (
          slug TEXT PRIMARY KEY,
          locked INTEGER NOT NULL DEFAULT 0,
          pinned INTEGER NOT NULL DEFAULT 0,
          language TEXT NOT NULL DEFAULT 'plain',
          text_bytes INTEGER NOT NULL DEFAULT 0,
          file_count INTEGER NOT NULL DEFAULT 0,
          file_bytes INTEGER NOT NULL DEFAULT 0,
          updated_at INTEGER NOT NULL,
          expires_at INTEGER
        );
        CREATE INDEX IF NOT EXISTS idx_rooms_updated ON rooms(updated_at DESC);
        CREATE INDEX IF NOT EXISTS idx_rooms_expires ON rooms(expires_at ASC);

        CREATE TABLE IF NOT EXISTS settings (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          default_ttl_days INTEGER NOT NULL DEFAULT 7,
          uploads_enabled INTEGER NOT NULL DEFAULT 1,
          updated_at INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS short_links (
          slug TEXT PRIMARY KEY,
          target_url TEXT NOT NULL,
          title TEXT NOT NULL DEFAULT '',
          clicks INTEGER NOT NULL DEFAULT 0,
          max_clicks INTEGER,
          expires_at INTEGER,
          passcode_salt TEXT,
          passcode_hash TEXT,
          enabled INTEGER NOT NULL DEFAULT 1,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL,
          last_clicked_at INTEGER
        );
        CREATE INDEX IF NOT EXISTS idx_short_links_created ON short_links(created_at DESC);
      `);

      const existing = this.sql
        .exec('SELECT id FROM settings WHERE id = 1')
        .toArray();
      if (existing.length === 0) {
        this.sql.exec(
          'INSERT INTO settings (id, default_ttl_days, uploads_enabled, updated_at) VALUES (1, 7, 1, ?)',
          Date.now()
        );
      }
    });
    this.schemaReady = true;
  }

  readSettings() {
    this.ensureSchema();
    const row = this.sql
      .exec(
        'SELECT default_ttl_days AS defaultTtlDays, uploads_enabled AS uploadsEnabled, updated_at AS updatedAt FROM settings WHERE id = 1'
      )
      .toArray()[0];

    return {
      defaultTtlDays: Number(row?.defaultTtlDays ?? 7),
      uploadsEnabled: Boolean(row?.uploadsEnabled ?? 1),
      updatedAt: row?.updatedAt ?? null,
    };
  }

  async fetch(request) {
    this.ensureSchema();
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method.toUpperCase();

    if (method === 'GET' && path === '/settings') {
      return jsonResponse(this.readSettings());
    }

    if (method === 'PATCH' && path === '/settings') {
      let body;
      try {
        body = await request.json();
      } catch {
        return jsonResponse({ error: 'Invalid settings payload.' }, 400);
      }

      const current = this.readSettings();
      let nextTtlDays = current.defaultTtlDays;
      let nextUploads = current.uploadsEnabled;

      if (body && 'defaultTtlDays' in body) {
        const parsed = Number(body.defaultTtlDays);
        if (!Number.isInteger(parsed) || parsed < 1 || parsed > 365) {
          return jsonResponse(
            { error: 'defaultTtlDays must be an integer between 1 and 365.' },
            400
          );
        }
        nextTtlDays = parsed;
      }

      if (body && 'uploadsEnabled' in body) {
        if (typeof body.uploadsEnabled !== 'boolean') {
          return jsonResponse(
            { error: 'uploadsEnabled must be a boolean.' },
            400
          );
        }
        nextUploads = body.uploadsEnabled;
      }

      const now = Date.now();
      this.sql.exec(
        'UPDATE settings SET default_ttl_days = ?, uploads_enabled = ?, updated_at = ? WHERE id = 1',
        nextTtlDays,
        nextUploads ? 1 : 0,
        now
      );

      return jsonResponse({ settings: this.readSettings() });
    }

    if (method === 'GET' && path === '/overview') {
      const pruneCutoff = Date.now() - EXPIRY_PRUNE_GRACE_MS;
      this.sql.exec(
        'DELETE FROM rooms WHERE pinned = 0 AND expires_at IS NOT NULL AND expires_at < ?',
        pruneCutoff
      );

      const rows = this.sql
        .exec(
          `SELECT
            slug,
            locked,
            pinned,
            language,
            text_bytes AS textBytes,
            file_count AS fileCount,
            file_bytes AS fileBytes,
            updated_at AS updatedAt,
            expires_at AS expiresAt
          FROM rooms
          ORDER BY pinned DESC, updated_at DESC`
        )
        .toArray();

      let pinnedCount = 0;
      let lockedCount = 0;
      let fileCount = 0;
      let totalTextBytes = 0;
      let totalFileBytes = 0;

      const rooms = rows.map((row) => {
        const locked = Boolean(row.locked);
        const pinned = Boolean(row.pinned);
        const tBytes = Number(row.textBytes || 0);
        const fCount = Number(row.fileCount || 0);
        const fBytes = Number(row.fileBytes || 0);

        if (pinned) pinnedCount += 1;
        if (locked) lockedCount += 1;
        fileCount += fCount;
        totalTextBytes += tBytes;
        totalFileBytes += fBytes;

        return {
          slug: row.slug,
          locked,
          pinned,
          language: row.language || 'plain',
          textBytes: tBytes,
          fileCount: fCount,
          fileBytes: fBytes,
          totalBytes: tBytes + fBytes,
          updatedAt: row.updatedAt,
          expiresAt: pinned ? null : row.expiresAt,
        };
      });

      return jsonResponse({
        rooms,
        stats: {
          roomCount: rooms.length,
          pinnedCount,
          lockedCount,
          fileCount,
          totalTextBytes,
          totalFileBytes,
          totalBytes: totalTextBytes + totalFileBytes,
          quotaBytes: FREE_STORAGE_QUOTA_BYTES,
        },
        settings: this.readSettings(),
      });
    }

    if (method === 'POST' && path === '/upsert') {
      let body;
      try {
        body = await request.json();
      } catch {
        return jsonResponse({ error: 'Invalid upsert payload.' }, 400);
      }

      const slug = typeof body?.slug === 'string' ? body.slug.trim() : '';
      if (!slug) {
        return jsonResponse({ error: 'Missing room slug.' }, 400);
      }

      const locked = body.locked ? 1 : 0;
      const pinned = body.pinned ? 1 : 0;
      const language =
        typeof body.language === 'string' && body.language.trim()
          ? body.language.trim()
          : 'plain';
      const textBytes = Math.max(0, Number(body.textBytes || 0));
      const fileCount = Math.max(0, Number(body.fileCount || 0));
      const fileBytes = Math.max(0, Number(body.fileBytes || 0));
      const updatedAt = Number(body.updatedAt || Date.now());
      const expiresAt =
        pinned || body.expiresAt === null || body.expiresAt === undefined
          ? null
          : Number(body.expiresAt);

      this.sql.exec(
        `INSERT INTO rooms (slug, locked, pinned, language, text_bytes, file_count, file_bytes, updated_at, expires_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(slug) DO UPDATE SET
           locked = excluded.locked,
           pinned = excluded.pinned,
           language = excluded.language,
           text_bytes = excluded.text_bytes,
           file_count = excluded.file_count,
           file_bytes = excluded.file_bytes,
           updated_at = excluded.updated_at,
           expires_at = excluded.expires_at`,
        slug,
        locked,
        pinned,
        language,
        textBytes,
        fileCount,
        fileBytes,
        updatedAt,
        expiresAt
      );

      return jsonResponse({ ok: true });
    }

    if (method === 'DELETE' && path === '/room') {
      const slug = (url.searchParams.get('slug') || '').trim();
      if (!slug) {
        return jsonResponse({ error: 'Missing room slug.' }, 400);
      }
      this.sql.exec('DELETE FROM rooms WHERE slug = ?', slug);
      return jsonResponse({ ok: true });
    }

    if (method === 'GET' && path === '/links') {
      const now = Date.now();
      const rows = this.sql
        .exec(
          `SELECT
            slug,
            target_url,
            title,
            clicks,
            max_clicks,
            expires_at,
            passcode_hash,
            enabled,
            created_at,
            updated_at,
            last_clicked_at
          FROM short_links
          ORDER BY created_at DESC`
        )
        .toArray();

      let activeCount = 0;
      let lockedCount = 0;
      let pausedCount = 0;
      let inactiveCount = 0;
      let totalClicks = 0;

      const links = rows.map((row) => {
        const item = serializeShortLink(row, now);
        totalClicks += item.clicks;
        if (item.locked) lockedCount += 1;
        if (item.status === 'active') {
          activeCount += 1;
        } else {
          inactiveCount += 1;
          if (item.status === 'paused') pausedCount += 1;
        }
        return item;
      });

      return jsonResponse({
        links,
        stats: {
          linkCount: links.length,
          activeCount,
          lockedCount,
          pausedCount,
          inactiveCount,
          totalClicks,
        },
      });
    }

    if (method === 'POST' && path === '/links') {
      let body;
      try {
        body = await request.json();
      } catch {
        return jsonResponse({ error: 'Invalid link payload.' }, 400);
      }

      const targetCheck = validateTargetUrl(body?.targetUrl);
      if (!targetCheck.ok) {
        return jsonResponse({ error: targetCheck.error }, 400);
      }

      let slug = '';
      if (typeof body?.slug === 'string' && body.slug.trim()) {
        const norm = normalizeShortSlug(body.slug);
        if (!norm.ok) {
          return jsonResponse({ error: norm.error }, 400);
        }
        const existing = this.sql
          .exec('SELECT slug FROM short_links WHERE slug = ?', norm.slug)
          .toArray();
        if (existing.length > 0) {
          return jsonResponse(
            { error: `Short link "/${norm.slug}" already exists.` },
            409
          );
        }
        slug = norm.slug;
      } else {
        for (let attempt = 0; attempt < 5; attempt += 1) {
          const candidate = generateShortCode(6);
          const existing = this.sql
            .exec('SELECT slug FROM short_links WHERE slug = ?', candidate)
            .toArray();
          if (existing.length === 0) {
            slug = candidate;
            break;
          }
        }
        if (!slug) {
          return jsonResponse({ error: 'Could not allocate unique short code.' }, 500);
        }
      }

      const title =
        typeof body?.title === 'string' ? body.title.trim().slice(0, 120) : '';

      const maxClicksCheck = parseMaxClicks(body?.maxClicks);
      if (!maxClicksCheck.ok) {
        return jsonResponse({ error: maxClicksCheck.error }, 400);
      }

      const now = Date.now();
      const expiryCheck = parseExpiry(body || {}, now);
      if (!expiryCheck.ok) {
        return jsonResponse({ error: expiryCheck.error }, 400);
      }

      let passcodeSalt = null;
      let passcodeHash = null;
      if (typeof body?.passcode === 'string' && body.passcode.length > 0) {
        if (body.passcode.length < 4 || body.passcode.length > 64) {
          return jsonResponse(
            { error: 'Passcode must be between 4 and 64 characters.' },
            400
          );
        }
        passcodeSalt = randomHex(16);
        passcodeHash = await hashPasscode(body.passcode, passcodeSalt);
      }

      this.sql.exec(
        `INSERT INTO short_links (
          slug, target_url, title, clicks, max_clicks, expires_at,
          passcode_salt, passcode_hash, enabled, created_at, updated_at, last_clicked_at
        ) VALUES (?, ?, ?, 0, ?, ?, ?, ?, 1, ?, ?, NULL)`,
        slug,
        targetCheck.url,
        title,
        maxClicksCheck.value,
        expiryCheck.provided === false ? null : expiryCheck.value,
        passcodeSalt,
        passcodeHash,
        now,
        now
      );

      const inserted = this.sql
        .exec('SELECT * FROM short_links WHERE slug = ?', slug)
        .toArray()[0];

      return jsonResponse({ link: serializeShortLink(inserted, now) }, 201);
    }

    if (method === 'PATCH' && path === '/links') {
      const norm = normalizeShortSlug(url.searchParams.get('slug') || '');
      if (!norm.ok) {
        return jsonResponse({ error: norm.error }, 400);
      }

      const existing = this.sql
        .exec('SELECT * FROM short_links WHERE slug = ?', norm.slug)
        .toArray()[0];
      if (!existing) {
        return jsonResponse({ error: 'Short link not found.' }, 404);
      }

      let body;
      try {
        body = await request.json();
      } catch {
        return jsonResponse({ error: 'Invalid update payload.' }, 400);
      }

      const now = Date.now();
      let targetUrl = existing.target_url;
      let title = existing.title || '';
      let enabled = existing.enabled ? 1 : 0;
      let maxClicks =
        existing.max_clicks === null || existing.max_clicks === undefined
          ? null
          : Number(existing.max_clicks);
      let expiresAt =
        existing.expires_at === null || existing.expires_at === undefined
          ? null
          : Number(existing.expires_at);
      let passcodeSalt = existing.passcode_salt ?? null;
      let passcodeHash = existing.passcode_hash ?? null;
      let clicks = Number(existing.clicks || 0);
      let lastClickedAt =
        existing.last_clicked_at === null || existing.last_clicked_at === undefined
          ? null
          : Number(existing.last_clicked_at);

      if (body && 'targetUrl' in body) {
        const targetCheck = validateTargetUrl(body.targetUrl);
        if (!targetCheck.ok) {
          return jsonResponse({ error: targetCheck.error }, 400);
        }
        targetUrl = targetCheck.url;
      }

      if (body && 'title' in body) {
        title =
          typeof body.title === 'string' ? body.title.trim().slice(0, 120) : '';
      }

      if (body && 'enabled' in body) {
        if (typeof body.enabled !== 'boolean') {
          return jsonResponse({ error: 'enabled must be a boolean.' }, 400);
        }
        enabled = body.enabled ? 1 : 0;
      }

      if (body && 'maxClicks' in body) {
        const maxClicksCheck = parseMaxClicks(body.maxClicks);
        if (!maxClicksCheck.ok) {
          return jsonResponse({ error: maxClicksCheck.error }, 400);
        }
        maxClicks = maxClicksCheck.value;
      }

      if (body && ('expiresDays' in body || 'expiresAt' in body)) {
        const expiryCheck = parseExpiry(body, now);
        if (!expiryCheck.ok) {
          return jsonResponse({ error: expiryCheck.error }, 400);
        }
        if (expiryCheck.provided !== false) {
          expiresAt = expiryCheck.value;
        }
      }

      if (body && 'passcode' in body) {
        if (body.passcode === '' || body.passcode === null) {
          passcodeSalt = null;
          passcodeHash = null;
          this.linkFailAttempts.delete(norm.slug);
        } else if (typeof body.passcode === 'string') {
          if (body.passcode.length < 4 || body.passcode.length > 64) {
            return jsonResponse(
              { error: 'Passcode must be between 4 and 64 characters.' },
              400
            );
          }
          passcodeSalt = randomHex(16);
          passcodeHash = await hashPasscode(body.passcode, passcodeSalt);
          this.linkFailAttempts.delete(norm.slug);
        } else {
          return jsonResponse({ error: 'Invalid passcode value.' }, 400);
        }
      }

      if (body && body.resetClicks === true) {
        clicks = 0;
        lastClickedAt = null;
      }

      this.sql.exec(
        `UPDATE short_links
         SET target_url = ?, title = ?, enabled = ?, max_clicks = ?, expires_at = ?,
             passcode_salt = ?, passcode_hash = ?, clicks = ?, last_clicked_at = ?, updated_at = ?
         WHERE slug = ?`,
        targetUrl,
        title,
        enabled,
        maxClicks,
        expiresAt,
        passcodeSalt,
        passcodeHash,
        clicks,
        lastClickedAt,
        now,
        norm.slug
      );

      const updated = this.sql
        .exec('SELECT * FROM short_links WHERE slug = ?', norm.slug)
        .toArray()[0];

      return jsonResponse({ link: serializeShortLink(updated, now) });
    }

    if (method === 'DELETE' && path === '/links') {
      const norm = normalizeShortSlug(url.searchParams.get('slug') || '');
      if (!norm.ok) {
        return jsonResponse({ error: norm.error }, 400);
      }

      const cursor = this.sql.exec('DELETE FROM short_links WHERE slug = ?', norm.slug);
      this.linkFailAttempts.delete(norm.slug);
      if (cursor.rowsWritten === 0) {
        return jsonResponse({ error: 'Short link not found.' }, 404);
      }
      return jsonResponse({ ok: true, deleted: true });
    }

    if (method === 'POST' && path === '/links/resolve') {
      let body;
      try {
        body = await request.json();
      } catch {
        return jsonResponse({ status: 'not_found' });
      }

      const norm = normalizeShortSlug(typeof body?.slug === 'string' ? body.slug : '');
      if (!norm.ok) {
        return jsonResponse({ status: 'not_found' });
      }

      const row = this.sql
        .exec('SELECT * FROM short_links WHERE slug = ?', norm.slug)
        .toArray()[0];
      if (!row) {
        return jsonResponse({ status: 'not_found' });
      }

      const now = Date.now();
      if (!row.enabled) {
        return jsonResponse({ status: 'paused' });
      }
      if (row.expires_at !== null && row.expires_at !== undefined && now >= Number(row.expires_at)) {
        return jsonResponse({ status: 'expired' });
      }
      if (
        row.max_clicks !== null &&
        row.max_clicks !== undefined &&
        Number(row.clicks || 0) >= Number(row.max_clicks)
      ) {
        return jsonResponse({ status: 'limit_reached' });
      }

      if (row.passcode_hash) {
        const passcode = typeof body?.passcode === 'string' ? body.passcode : '';
        if (!passcode) {
          return jsonResponse({
            status: 'locked',
            slug: row.slug,
            title: row.title || '',
          });
        }

        const prevAttempts = (this.linkFailAttempts.get(row.slug) || []).filter(
          (ts) => now - ts < FAIL_WINDOW_MS
        );
        if (prevAttempts.length >= MAX_FAIL_ATTEMPTS) {
          this.linkFailAttempts.set(row.slug, prevAttempts);
          return jsonResponse({
            status: 'rate_limited',
            slug: row.slug,
            title: row.title || '',
          });
        }

        const candidateHash = await hashPasscode(passcode, row.passcode_salt);
        if (!timingSafeEqualHex(candidateHash, row.passcode_hash)) {
          prevAttempts.push(now);
          this.linkFailAttempts.set(row.slug, prevAttempts);
          return jsonResponse({
            status: 'wrong_passcode',
            slug: row.slug,
            title: row.title || '',
          });
        }

        this.linkFailAttempts.delete(row.slug);
      }

      const countClick = body?.countClick !== false;
      if (countClick) {
        const cursor = this.sql.exec(
          `UPDATE short_links
           SET clicks = clicks + 1, last_clicked_at = ?
           WHERE slug = ?
             AND enabled = 1
             AND (expires_at IS NULL OR expires_at > ?)
             AND (max_clicks IS NULL OR clicks < max_clicks)`,
          now,
          row.slug,
          now
        );
        if (cursor.rowsWritten !== 1) {
          return jsonResponse({ status: 'limit_reached' });
        }
      }

      return jsonResponse({ status: 'redirect', targetUrl: row.target_url });
    }

    return jsonResponse({ error: 'Not found' }, 404);
  }
}
