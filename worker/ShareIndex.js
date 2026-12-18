import { DurableObject } from 'cloudflare:workers';

const FREE_STORAGE_QUOTA_BYTES = 5 * 1024 * 1024 * 1024;
const EXPIRY_PRUNE_GRACE_MS = 60 * 1000;

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'private, no-store',
    },
  });
}

export class ShareIndex extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.schemaReady = false;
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

    return jsonResponse({ error: 'Not found' }, 404);
  }
}
