import { DurableObject } from 'cloudflare:workers';
import { ChangeSet, Text } from '@codemirror/state';
import {
  SUPPORTED_LANGUAGES,
  detectLanguageFromSlug,
  normalizeSlug,
} from '../shared/slug.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_TTL_DAYS = 7;
const STALE_UPLOAD_MS = 15 * 60 * 1000;
const MAX_DOC_BYTES = 512 * 1024;
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_ROOM_FILE_BYTES = 25 * 1024 * 1024;
const MAX_FILES_PER_ROOM = 20;
const CHUNK_SIZE = 512 * 1024;
const MAX_STORED_UPDATES = 500;
const SETTINGS_CACHE_MS = 15 * 1000;
const VALID_LANGUAGES = new Set(SUPPORTED_LANGUAGES.map((item) => item.id));
const PEER_COLORS = [
  '#d8ff26',
  '#4ef0ff',
  '#ffaa2b',
  '#ff5c7a',
  '#6dff9e',
  '#ff8552',
];

const encoder = new TextEncoder();

function jsonResponse(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'private, no-store',
      ...extraHeaders,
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

async function sha256Hex(text) {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(text));
  return bytesToHex(new Uint8Array(digest));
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

async function signToken(secretHex, expMs) {
  const secretBytes = hexToBytes(secretHex);
  const key = await crypto.subtle.importKey(
    'raw',
    secretBytes,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const payload = String(expMs);
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(payload));
  return `${payload}.${bytesToHex(new Uint8Array(sig))}`;
}

async function verifyToken(secretHex, token) {
  if (!secretHex || typeof token !== 'string') return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const expMs = Number(parts[0]);
  if (!Number.isFinite(expMs) || expMs <= Date.now()) return false;
  const expected = await signToken(secretHex, expMs);
  const expectedSig = expected.split('.')[1];
  return timingSafeEqualHex(expectedSig, parts[1]);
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

function sanitizeFileName(rawName) {
  const base = String(rawName || 'file')
    .replace(/[\\/]/g, '_')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim();
  const clamped = base.slice(0, 140);
  return clamped || 'file';
}

function buildContentDisposition(name) {
  const asciiSafe = name
    .replace(/[^\x20-\x7e]/g, '_')
    .replace(/["\\]/g, '_');
  const encoded = encodeURIComponent(name).replace(
    /['()*]/g,
    (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`
  );
  return `attachment; filename="${asciiSafe}"; filename*=UTF-8''${encoded}`;
}

export class ShareRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.unlockAttempts = [];
    this.schemaChecked = false;
    this.cachedSettings = null;
    this.ctx.setWebSocketAutoResponse(
      new WebSocketRequestResponsePair('ping', 'pong')
    );
  }

  hasRoomTable() {
    const rows = this.sql
      .exec(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'room_meta'"
      )
      .toArray();
    return rows.length > 0;
  }

  ensureRoomSchemaMigrations() {
    if (this.schemaChecked) return;
    const cols = this.sql.exec('PRAGMA table_info(room_meta)').toArray();
    const hasPinned = cols.some((col) => col.name === 'pinned');
    if (!hasPinned) {
      this.sql.exec(
        'ALTER TABLE room_meta ADD COLUMN pinned INTEGER NOT NULL DEFAULT 0'
      );
    }
    this.schemaChecked = true;
  }

  loadMeta() {
    if (!this.hasRoomTable()) return null;
    this.ensureRoomSchemaMigrations();
    const rows = this.sql.exec('SELECT * FROM room_meta WHERE id = 1').toArray();
    return rows[0] || null;
  }

  listFiles() {
    if (!this.hasRoomTable()) return [];
    return this.sql
      .exec(
        'SELECT id, name, mime_type AS mimeType, size, uploaded_at AS uploadedAt FROM files WHERE complete = 1 ORDER BY uploaded_at DESC'
      )
      .toArray();
  }

  async getGlobalSettings(forceFresh = false) {
    const fallback = {
      defaultTtlDays: DEFAULT_TTL_DAYS,
      uploadsEnabled: true,
    };
    if (!this.env?.SHARE_INDEX) return fallback;
    const now = Date.now();
    if (
      !forceFresh &&
      this.cachedSettings &&
      now - this.cachedSettings.at < SETTINGS_CACHE_MS
    ) {
      return this.cachedSettings.value;
    }

    try {
      const id = this.env.SHARE_INDEX.idFromName('global');
      const stub = this.env.SHARE_INDEX.get(id);
      const resp = await stub.fetch('https://share-index/settings');
      if (resp.ok) {
        const data = await resp.json();
        const value = {
          defaultTtlDays: Number(data?.defaultTtlDays || DEFAULT_TTL_DAYS),
          uploadsEnabled:
            typeof data?.uploadsEnabled === 'boolean'
              ? data.uploadsEnabled
              : true,
        };
        this.cachedSettings = { value, at: now };
        return value;
      }
    } catch {
      // Fallback to safe defaults if index lookup transiently fails
    }

    return fallback;
  }

  async syncToIndex(slug, meta = this.loadMeta()) {
    if (!this.env?.SHARE_INDEX) return;
    try {
      const id = this.env.SHARE_INDEX.idFromName('global');
      const stub = this.env.SHARE_INDEX.get(id);

      if (!meta) {
        await stub.fetch(
          `https://share-index/room?slug=${encodeURIComponent(slug)}`,
          { method: 'DELETE' }
        );
        return;
      }

      const fileAgg = this.sql
        .exec(
          'SELECT COUNT(*) AS cnt, COALESCE(SUM(size), 0) AS totalBytes FROM files WHERE complete = 1'
        )
        .toArray()[0];

      const textBytes = encoder.encode(meta.content || '').byteLength;
      const pinned = Boolean(meta.pinned);

      await stub.fetch('https://share-index/upsert', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          slug: meta.slug || slug,
          locked: Boolean(meta.passcode_hash),
          pinned,
          language: meta.language || 'plain',
          textBytes,
          fileCount: Number(fileAgg?.cnt || 0),
          fileBytes: Number(fileAgg?.totalBytes || 0),
          updatedAt: Number(meta.updated_at || Date.now()),
          expiresAt: pinned ? null : Number(meta.expires_at),
        }),
      });
    } catch {
      // Index sync is best-effort and never blocks room edits
    }
  }

  async ensureInitialized(slug) {
    const now = Date.now();
    const settings = await this.getGlobalSettings(true);
    const defaultExpiry = now + settings.defaultTtlDays * DAY_MS;
    const initialLang = detectLanguageFromSlug(slug);

    let createdNew = false;

    this.ctx.storage.transactionSync(() => {
      this.sql.exec(`
        CREATE TABLE IF NOT EXISTS room_meta (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          slug TEXT NOT NULL,
          content TEXT NOT NULL DEFAULT '',
          version INTEGER NOT NULL DEFAULT 0,
          language TEXT NOT NULL DEFAULT 'plain',
          passcode_salt TEXT,
          passcode_hash TEXT,
          session_secret TEXT,
          pinned INTEGER NOT NULL DEFAULT 0,
          updated_at INTEGER NOT NULL,
          expires_at INTEGER
        );
        CREATE TABLE IF NOT EXISTS doc_updates (
          version INTEGER PRIMARY KEY,
          client_id TEXT NOT NULL,
          changes_json TEXT NOT NULL,
          created_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS files (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          mime_type TEXT NOT NULL,
          size INTEGER NOT NULL,
          chunk_count INTEGER NOT NULL,
          complete INTEGER NOT NULL DEFAULT 0,
          uploaded_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS file_chunks (
          file_id TEXT NOT NULL,
          chunk_index INTEGER NOT NULL,
          data BLOB NOT NULL,
          PRIMARY KEY (file_id, chunk_index)
        );
        CREATE INDEX IF NOT EXISTS idx_file_chunks_file ON file_chunks(file_id);
      `);

      this.ensureRoomSchemaMigrations();

      const existing = this.sql
        .exec('SELECT id FROM room_meta WHERE id = 1')
        .toArray();
      if (existing.length === 0) {
        createdNew = true;
        this.sql.exec(
          `INSERT INTO room_meta (id, slug, content, version, language, pinned, updated_at, expires_at)
           VALUES (1, ?, '', 0, ?, 0, ?, ?)`,
          slug,
          initialLang,
          now,
          defaultExpiry
        );
      }
    });

    if (createdNew) {
      await this.ctx.storage.setAlarm(defaultExpiry);
    }
    return this.loadMeta();
  }

  async touchRoom(now = Date.now()) {
    const meta = this.loadMeta();
    if (!meta) return null;

    if (meta.pinned) {
      this.sql.exec('UPDATE room_meta SET updated_at = ? WHERE id = 1', now);
      await this.ctx.storage.deleteAlarm();
      return null;
    }

    const settings = await this.getGlobalSettings();
    const defaultExpiry = now + settings.defaultTtlDays * DAY_MS;
    const nextExpiry = Math.max(Number(meta.expires_at || 0), defaultExpiry);

    this.sql.exec(
      'UPDATE room_meta SET updated_at = ?, expires_at = ? WHERE id = 1',
      now,
      nextExpiry
    );
    await this.ctx.storage.setAlarm(nextExpiry);
    return nextExpiry;
  }

  async cookieNameForSlug(slug) {
    const digest = await sha256Hex(slug);
    return `zt_share_${digest.slice(0, 8)}`;
  }

  isAdminRequest(request) {
    return request.headers.get('X-Share-Admin') === '1';
  }

  async isAuthorized(request, meta, slug) {
    if (this.isAdminRequest(request)) return true;
    if (!meta || !meta.passcode_hash) return true;
    const url = new URL(request.url);
    const authHeader = request.headers.get('Authorization') || '';
    let token = '';
    if (authHeader.startsWith('Bearer ')) {
      token = authHeader.slice(7).trim();
    }
    if (!token) {
      token = url.searchParams.get('token') || '';
    }
    if (!token) {
      const cookies = parseCookies(request.headers.get('Cookie') || '');
      const cookieKey = await this.cookieNameForSlug(slug);
      token = cookies[cookieKey] || '';
    }
    if (!token) return false;
    return verifyToken(meta.session_secret, token);
  }

  async makeAuthCookie(slug, token, isHttps) {
    const name = await this.cookieNameForSlug(slug);
    return `${name}=${token}; HttpOnly; SameSite=Lax; Path=/api/room; Max-Age=604800${
      isHttps ? '; Secure' : ''
    }`;
  }

  async makeClearCookie(slug, isHttps) {
    const name = await this.cookieNameForSlug(slug);
    return `${name}=; HttpOnly; SameSite=Lax; Path=/api/room; Max-Age=0${
      isHttps ? '; Secure' : ''
    }`;
  }

  getPeersList(excludeWs = null) {
    const peers = [];
    for (const sock of this.ctx.getWebSockets()) {
      if (excludeWs && sock === excludeWs) continue;
      const att = sock.deserializeAttachment();
      if (!att) continue;
      peers.push({
        peerId: att.peerId,
        color: att.color,
        label: att.label,
        cursor: att.cursor || null,
      });
    }
    return peers;
  }

  broadcast(payload, excludeWs = null) {
    const text = typeof payload === 'string' ? payload : JSON.stringify(payload);
    for (const sock of this.ctx.getWebSockets()) {
      if (excludeWs && sock === excludeWs) continue;
      try {
        sock.send(text);
      } catch {
        // Ignore stale or closed socket during broadcast
      }
    }
  }

  safeSend(ws, payload) {
    try {
      ws.send(typeof payload === 'string' ? payload : JSON.stringify(payload));
    } catch {
      // Ignore send failure
    }
  }

  sendMissingOrSnapshot(ws, meta, sinceVersion) {
    const expiresAt = meta.pinned ? null : meta.expires_at;
    if (
      sinceVersion < 0 ||
      sinceVersion > meta.version ||
      meta.version - sinceVersion > MAX_STORED_UPDATES
    ) {
      this.safeSend(ws, {
        type: 'snapshot',
        version: meta.version,
        content: meta.content,
        language: meta.language,
        expiresAt,
      });
      return;
    }

    const rows = this.sql
      .exec(
        'SELECT version, client_id AS clientID, changes_json AS changesJson FROM doc_updates WHERE version > ? ORDER BY version ASC',
        sinceVersion
      )
      .toArray();

    if (rows.length !== meta.version - sinceVersion) {
      this.safeSend(ws, {
        type: 'snapshot',
        version: meta.version,
        content: meta.content,
        language: meta.language,
        expiresAt,
      });
      return;
    }

    const updates = rows.map((r) => ({
      clientID: r.clientID,
      changes: JSON.parse(r.changesJson),
    }));

    this.safeSend(ws, {
      type: 'updates',
      version: meta.version,
      updates,
      expiresAt,
    });
  }

  buildInspectPayload(slug, meta) {
    const files = this.listFiles();
    const pinned = Boolean(meta.pinned);
    const textBytes = encoder.encode(meta.content || '').byteLength;
    const fileBytes = files.reduce((sum, f) => sum + Number(f.size || 0), 0);

    return {
      exists: true,
      slug: meta.slug || slug,
      locked: Boolean(meta.passcode_hash),
      pinned,
      language: meta.language || detectLanguageFromSlug(slug),
      version: meta.version ?? 0,
      content: meta.content ?? '',
      textBytes,
      fileCount: files.length,
      fileBytes,
      totalBytes: textBytes + fileBytes,
      files,
      updatedAt: meta.updated_at ?? null,
      expiresAt: pinned ? null : meta.expires_at ?? null,
      onlineCount: this.ctx.getWebSockets().length,
    };
  }

  async fetch(request) {
    const url = new URL(request.url);
    const norm = normalizeSlug(url.searchParams.get('slug') || '');
    if (!norm.ok) {
      return jsonResponse({ error: norm.error }, 400);
    }

    const slug = norm.slug;
    const isHttps = url.protocol === 'https:';
    const path = url.pathname;
    const method = request.method.toUpperCase();

    if (method === 'GET' && path === '/_internal/inspect') {
      if (!this.isAdminRequest(request)) {
        return jsonResponse({ error: 'Forbidden' }, 403);
      }
      const meta = this.loadMeta();
      if (!meta) {
        await this.syncToIndex(slug, null);
        return jsonResponse({ exists: false, slug });
      }
      await this.syncToIndex(slug, meta);
      return jsonResponse(this.buildInspectPayload(slug, meta));
    }

    if (method === 'POST' && path === '/_internal/expiry') {
      if (!this.isAdminRequest(request)) {
        return jsonResponse({ error: 'Forbidden' }, 403);
      }
      const meta = this.loadMeta();
      if (!meta) {
        return jsonResponse({ error: 'Room does not exist.' }, 404);
      }

      let body;
      try {
        body = await request.json();
      } catch {
        return jsonResponse({ error: 'Invalid expiry request.' }, 400);
      }

      const mode = body?.mode;
      const now = Date.now();
      let nextPinned = Boolean(meta.pinned);
      let nextExpiry = Number(meta.expires_at || now + DEFAULT_TTL_DAYS * DAY_MS);

      if (mode === 'pin') {
        nextPinned = true;
        this.sql.exec('UPDATE room_meta SET pinned = 1 WHERE id = 1');
        await this.ctx.storage.deleteAlarm();
      } else if (mode === 'unpin') {
        const settings = await this.getGlobalSettings(true);
        const days = Number(body?.days ?? settings.defaultTtlDays);
        if (!Number.isFinite(days) || days < 1 || days > 3650) {
          return jsonResponse(
            { error: 'Days must be between 1 and 3650.' },
            400
          );
        }
        nextPinned = false;
        nextExpiry = now + Math.round(days) * DAY_MS;
        this.sql.exec(
          'UPDATE room_meta SET pinned = 0, expires_at = ? WHERE id = 1',
          nextExpiry
        );
        await this.ctx.storage.setAlarm(nextExpiry);
      } else if (mode === 'extend') {
        const days = Number(body?.days);
        if (!Number.isFinite(days) || days < 1 || days > 3650) {
          return jsonResponse(
            { error: 'Days must be between 1 and 3650.' },
            400
          );
        }
        const base =
          !meta.pinned && meta.expires_at && Number(meta.expires_at) > now
            ? Number(meta.expires_at)
            : now;
        nextPinned = false;
        nextExpiry = base + Math.round(days) * DAY_MS;
        this.sql.exec(
          'UPDATE room_meta SET pinned = 0, expires_at = ? WHERE id = 1',
          nextExpiry
        );
        await this.ctx.storage.setAlarm(nextExpiry);
      } else if (mode === 'set_days') {
        const days = Number(body?.days);
        if (!Number.isFinite(days) || days < 1 || days > 3650) {
          return jsonResponse(
            { error: 'Days must be between 1 and 3650.' },
            400
          );
        }
        nextPinned = false;
        nextExpiry = now + Math.round(days) * DAY_MS;
        this.sql.exec(
          'UPDATE room_meta SET pinned = 0, expires_at = ? WHERE id = 1',
          nextExpiry
        );
        await this.ctx.storage.setAlarm(nextExpiry);
      } else {
        return jsonResponse({ error: 'Unknown expiry mode.' }, 400);
      }

      const updatedMeta = this.loadMeta();
      const exposedExpiry = nextPinned ? null : nextExpiry;
      this.broadcast({
        type: 'expiry_changed',
        expiresAt: exposedExpiry,
        pinned: nextPinned,
      });
      await this.syncToIndex(slug, updatedMeta);

      return jsonResponse({
        ok: true,
        room: this.buildInspectPayload(slug, updatedMeta),
      });
    }

    if (method === 'GET' && path === '/api/room') {
      const meta = this.loadMeta();
      if (meta) {
        this.ctx.waitUntil(this.syncToIndex(slug, meta));
      }
      const pinned = Boolean(meta?.pinned);
      const expiresAt = pinned ? null : meta?.expires_at ?? null;

      if (meta?.passcode_hash && !(await this.isAuthorized(request, meta, slug))) {
        return jsonResponse({
          slug,
          locked: true,
          pinned,
          exists: true,
          expiresAt,
        });
      }

      return jsonResponse({
        slug,
        locked: Boolean(meta?.passcode_hash),
        pinned,
        exists: Boolean(meta),
        version: meta?.version ?? 0,
        content: meta?.content ?? '',
        language: meta?.language ?? detectLanguageFromSlug(slug),
        files: this.listFiles(),
        updatedAt: meta?.updated_at ?? null,
        expiresAt,
      });
    }

    if (method === 'GET' && path === '/api/room/raw') {
      const meta = this.loadMeta();
      if (meta?.passcode_hash && !(await this.isAuthorized(request, meta, slug))) {
        return new Response('Unauthorized', { status: 401 });
      }
      return new Response(meta?.content ?? '', {
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'X-Content-Type-Options': 'nosniff',
          'Cache-Control': 'private, no-store',
        },
      });
    }

    if (method === 'GET' && path === '/api/room/ws') {
      if ((request.headers.get('Upgrade') || '').toLowerCase() !== 'websocket') {
        return new Response('Expected WebSocket upgrade', { status: 426 });
      }
      const meta = this.loadMeta();
      if (meta?.passcode_hash && !(await this.isAuthorized(request, meta, slug))) {
        return new Response('Unauthorized', { status: 401 });
      }

      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);

      const existingCount = this.ctx.getWebSockets().length;
      const peerId = crypto.randomUUID().slice(0, 8);
      const color = PEER_COLORS[existingCount % PEER_COLORS.length];
      const label = `Peer ${peerId.slice(0, 4).toUpperCase()}`;

      this.ctx.acceptWebSocket(server);
      server.serializeAttachment({
        peerId,
        slug,
        color,
        label,
        cursor: null,
      });

      const pinned = Boolean(meta?.pinned);
      const peers = this.getPeersList();
      this.safeSend(server, {
        type: 'init',
        peerId,
        color,
        label,
        slug,
        locked: Boolean(meta?.passcode_hash),
        pinned,
        version: meta?.version ?? 0,
        content: meta?.content ?? '',
        language: meta?.language ?? detectLanguageFromSlug(slug),
        files: this.listFiles(),
        expiresAt: pinned ? null : meta?.expires_at ?? null,
        peers,
      });

      this.broadcast({ type: 'peers', peers }, server);

      return new Response(null, { status: 101, webSocket: client });
    }

    if (method === 'POST' && path === '/api/room/unlock') {
      let body;
      try {
        body = await request.json();
      } catch {
        return jsonResponse({ error: 'Invalid request body.' }, 400);
      }

      const meta = this.loadMeta();
      if (!meta || !meta.passcode_hash) {
        return jsonResponse({ ok: true, locked: false });
      }

      const now = Date.now();
      this.unlockAttempts = this.unlockAttempts.filter((ts) => now - ts < 60_000);
      if (this.unlockAttempts.length >= 10) {
        return jsonResponse(
          { error: 'Too many passcode attempts. Wait a minute.' },
          429
        );
      }

      const passcode = typeof body?.passcode === 'string' ? body.passcode : '';
      if (!passcode) {
        return jsonResponse({ error: 'Enter a passcode.' }, 400);
      }

      const candidateHash = await hashPasscode(passcode, meta.passcode_salt);
      if (!timingSafeEqualHex(candidateHash, meta.passcode_hash)) {
        this.unlockAttempts.push(now);
        return jsonResponse({ error: 'Wrong passcode.' }, 401);
      }

      const token = await signToken(meta.session_secret, now + DEFAULT_TTL_DAYS * DAY_MS);
      const cookie = await this.makeAuthCookie(slug, token, isHttps);
      return jsonResponse(
        { ok: true, token },
        200,
        { 'Set-Cookie': cookie }
      );
    }

    if (method === 'POST' && path === '/api/room/lock') {
      let body;
      try {
        body = await request.json();
      } catch {
        return jsonResponse({ error: 'Invalid request body.' }, 400);
      }

      const passcode = typeof body?.passcode === 'string' ? body.passcode : '';
      if (passcode.length < 4 || passcode.length > 64) {
        return jsonResponse(
          { error: 'Passcode must be between 4 and 64 characters.' },
          400
        );
      }

      const meta = this.loadMeta();
      if (meta?.passcode_hash && !(await this.isAuthorized(request, meta, slug))) {
        return jsonResponse({ error: 'Unauthorized.' }, 401);
      }

      await this.ensureInitialized(slug);
      const salt = randomHex(16);
      const passHash = await hashPasscode(passcode, salt);
      const secret = randomHex(32);
      const now = Date.now();

      this.sql.exec(
        'UPDATE room_meta SET passcode_salt = ?, passcode_hash = ?, session_secret = ? WHERE id = 1',
        salt,
        passHash,
        secret
      );
      const expiresAt = await this.touchRoom(now);
      const updatedMeta = this.loadMeta();
      await this.syncToIndex(slug, updatedMeta);

      const token = await signToken(secret, now + DEFAULT_TTL_DAYS * DAY_MS);
      const cookie = await this.makeAuthCookie(slug, token, isHttps);
      const keepPeerId =
        typeof body?.keepPeerId === 'string' ? body.keepPeerId : null;

      for (const sock of this.ctx.getWebSockets()) {
        const att = sock.deserializeAttachment();
        if (keepPeerId && att?.peerId === keepPeerId) {
          this.safeSend(sock, { type: 'lock_changed', locked: true, expiresAt });
          continue;
        }
        try {
          sock.close(4401, 'room_locked');
        } catch {
          // Ignore close error
        }
      }

      return jsonResponse(
        { ok: true, locked: true, token, expiresAt },
        200,
        { 'Set-Cookie': cookie }
      );
    }

    if (method === 'DELETE' && path === '/api/room/lock') {
      const meta = this.loadMeta();
      if (meta?.passcode_hash && !(await this.isAuthorized(request, meta, slug))) {
        return jsonResponse({ error: 'Unauthorized.' }, 401);
      }

      if (meta) {
        this.sql.exec(
          'UPDATE room_meta SET passcode_salt = NULL, passcode_hash = NULL, session_secret = NULL WHERE id = 1'
        );
        const expiresAt = await this.touchRoom(Date.now());
        const updatedMeta = this.loadMeta();
        await this.syncToIndex(slug, updatedMeta);
        this.broadcast({ type: 'lock_changed', locked: false, expiresAt });
      }

      const clearCookie = await this.makeClearCookie(slug, isHttps);
      return jsonResponse(
        { ok: true, locked: false },
        200,
        { 'Set-Cookie': clearCookie }
      );
    }

    if (method === 'DELETE' && path === '/api/room') {
      const meta = this.loadMeta();
      if (meta?.passcode_hash && !(await this.isAuthorized(request, meta, slug))) {
        return jsonResponse({ error: 'Unauthorized.' }, 401);
      }

      this.broadcast({ type: 'room_cleared' });
      for (const sock of this.ctx.getWebSockets()) {
        try {
          sock.close(4000, 'room_cleared');
        } catch {
          // Ignore close error
        }
      }

      this.schemaChecked = false;
      await this.ctx.storage.deleteAlarm();
      await this.ctx.storage.deleteAll();
      await this.syncToIndex(slug, null);

      const clearCookie = await this.makeClearCookie(slug, isHttps);
      return jsonResponse(
        { ok: true },
        200,
        { 'Set-Cookie': clearCookie }
      );
    }

    if (method === 'POST' && path === '/api/room/files/init') {
      const existingMeta = this.loadMeta();
      if (
        existingMeta?.passcode_hash &&
        !(await this.isAuthorized(request, existingMeta, slug))
      ) {
        return jsonResponse({ error: 'Unauthorized.' }, 401);
      }

      if (!this.isAdminRequest(request)) {
        const settings = await this.getGlobalSettings(true);
        if (!settings.uploadsEnabled) {
          return jsonResponse(
            { error: 'File uploads are currently paused by admin.' },
            403
          );
        }
      }

      let body;
      try {
        body = await request.json();
      } catch {
        return jsonResponse({ error: 'Invalid upload metadata.' }, 400);
      }

      const name = sanitizeFileName(body?.name);
      const size = Number(body?.size);
      const chunkCount = Number(body?.chunkCount);
      const mimeType =
        typeof body?.mimeType === 'string' && body.mimeType.trim()
          ? body.mimeType.trim().slice(0, 120)
          : 'application/octet-stream';

      if (!Number.isInteger(size) || size < 0 || size > MAX_FILE_BYTES) {
        return jsonResponse(
          { error: 'File exceeds the 10 MB per-file limit.' },
          413
        );
      }

      const expectedChunks = Math.max(1, Math.ceil(size / CHUNK_SIZE));
      if (!Number.isInteger(chunkCount) || chunkCount !== expectedChunks) {
        return jsonResponse({ error: 'Invalid chunk count.' }, 400);
      }

      await this.ensureInitialized(slug);
      const now = Date.now();
      const staleCutoff = now - STALE_UPLOAD_MS;

      this.ctx.storage.transactionSync(() => {
        this.sql.exec(
          'DELETE FROM file_chunks WHERE file_id IN (SELECT id FROM files WHERE complete = 0 AND uploaded_at < ?)',
          staleCutoff
        );
        this.sql.exec(
          'DELETE FROM files WHERE complete = 0 AND uploaded_at < ?',
          staleCutoff
        );
      });

      const stats = this.sql
        .exec(
          'SELECT COUNT(*) AS cnt, COALESCE(SUM(size), 0) AS totalBytes FROM files WHERE complete = 1'
        )
        .toArray()[0];

      if (Number(stats.cnt) >= MAX_FILES_PER_ROOM) {
        return jsonResponse(
          { error: `Room limit reached (max ${MAX_FILES_PER_ROOM} files).` },
          413
        );
      }
      if (Number(stats.totalBytes) + size > MAX_ROOM_FILE_BYTES) {
        return jsonResponse(
          { error: 'Room storage limit reached (25 MB max per room).' },
          413
        );
      }

      const fileId = crypto.randomUUID();
      this.sql.exec(
        'INSERT INTO files (id, name, mime_type, size, chunk_count, complete, uploaded_at) VALUES (?, ?, ?, ?, ?, 0, ?)',
        fileId,
        name,
        mimeType,
        size,
        chunkCount,
        now
      );

      return jsonResponse({ fileId, chunkSize: CHUNK_SIZE });
    }

    const chunkMatch = path.match(
      /^\/api\/room\/files\/([^/]+)\/chunks\/(\d+)$/
    );
    if (method === 'PUT' && chunkMatch) {
      const meta = this.loadMeta();
      if (!meta) return jsonResponse({ error: 'Upload session not found.' }, 404);
      if (meta.passcode_hash && !(await this.isAuthorized(request, meta, slug))) {
        return jsonResponse({ error: 'Unauthorized.' }, 401);
      }

      const fileId = chunkMatch[1];
      const index = Number.parseInt(chunkMatch[2], 10);
      const file = this.sql
        .exec(
          'SELECT id, chunk_count FROM files WHERE id = ? AND complete = 0',
          fileId
        )
        .toArray()[0];
      if (!file) {
        return jsonResponse({ error: 'Upload session not found.' }, 404);
      }
      if (!Number.isInteger(index) || index < 0 || index >= file.chunk_count) {
        return jsonResponse({ error: 'Invalid chunk index.' }, 400);
      }

      const buf = await request.arrayBuffer();
      if (buf.byteLength > CHUNK_SIZE) {
        return jsonResponse({ error: 'Chunk exceeds max chunk size.' }, 413);
      }

      this.sql.exec(
        'INSERT OR REPLACE INTO file_chunks (file_id, chunk_index, data) VALUES (?, ?, ?)',
        fileId,
        index,
        new Uint8Array(buf)
      );

      return jsonResponse({ ok: true, index, bytes: buf.byteLength });
    }

    const completeMatch = path.match(/^\/api\/room\/files\/([^/]+)\/complete$/);
    if (method === 'POST' && completeMatch) {
      const meta = this.loadMeta();
      if (!meta) return jsonResponse({ error: 'Upload session not found.' }, 404);
      if (meta.passcode_hash && !(await this.isAuthorized(request, meta, slug))) {
        return jsonResponse({ error: 'Unauthorized.' }, 401);
      }

      const fileId = completeMatch[1];
      const file = this.sql
        .exec('SELECT * FROM files WHERE id = ? AND complete = 0', fileId)
        .toArray()[0];
      if (!file) {
        return jsonResponse({ error: 'Upload session not found.' }, 404);
      }

      const agg = this.sql
        .exec(
          'SELECT COUNT(*) AS cnt, COALESCE(SUM(LENGTH(data)), 0) AS totalBytes FROM file_chunks WHERE file_id = ?',
          fileId
        )
        .toArray()[0];

      if (
        Number(agg.cnt) !== Number(file.chunk_count) ||
        Number(agg.totalBytes) !== Number(file.size)
      ) {
        return jsonResponse(
          { error: 'Uploaded chunks do not match declared file size.' },
          400
        );
      }

      const now = Date.now();
      this.sql.exec(
        'UPDATE files SET complete = 1, uploaded_at = ? WHERE id = ?',
        now,
        fileId
      );
      const expiresAt = await this.touchRoom(now);
      const updatedMeta = this.loadMeta();
      await this.syncToIndex(slug, updatedMeta);

      const files = this.listFiles();
      const completed = files.find((f) => f.id === fileId) || null;

      this.broadcast({ type: 'files_changed', files, expiresAt });
      return jsonResponse({ ok: true, file: completed, files, expiresAt });
    }

    const downloadMatch = path.match(/^\/api\/room\/files\/([^/]+)\/download$/);
    if (method === 'GET' && downloadMatch) {
      const meta = this.loadMeta();
      if (!meta) return new Response('Not found', { status: 404 });
      if (meta.passcode_hash && !(await this.isAuthorized(request, meta, slug))) {
        return new Response('Unauthorized', { status: 401 });
      }

      const fileId = downloadMatch[1];
      const file = this.sql
        .exec('SELECT * FROM files WHERE id = ? AND complete = 1', fileId)
        .toArray()[0];
      if (!file) {
        return new Response('Not found', { status: 404 });
      }

      const totalChunks = Number(file.chunk_count);
      const sql = this.sql;
      let nextChunk = 0;

      const stream = new ReadableStream({
        pull(controller) {
          if (nextChunk >= totalChunks) {
            controller.close();
            return;
          }
          const row = sql
            .exec(
              'SELECT data FROM file_chunks WHERE file_id = ? AND chunk_index = ?',
              fileId,
              nextChunk
            )
            .toArray()[0];
          nextChunk += 1;
          if (!row || !row.data) {
            controller.error(new Error('Missing file chunk'));
            return;
          }
          const bytes =
            row.data instanceof Uint8Array
              ? row.data
              : new Uint8Array(row.data);
          controller.enqueue(bytes);
        },
      });

      return new Response(stream, {
        headers: {
          'Content-Type': file.mime_type || 'application/octet-stream',
          'Content-Length': String(file.size),
          'Content-Disposition': buildContentDisposition(file.name),
          'X-Content-Type-Options': 'nosniff',
          'Content-Security-Policy': 'sandbox',
          'Cache-Control': 'private, no-store',
        },
      });
    }

    const deleteFileMatch = path.match(/^\/api\/room\/files\/([^/]+)$/);
    if (method === 'DELETE' && deleteFileMatch) {
      const meta = this.loadMeta();
      if (!meta) return jsonResponse({ error: 'Room not found.' }, 404);
      if (meta.passcode_hash && !(await this.isAuthorized(request, meta, slug))) {
        return jsonResponse({ error: 'Unauthorized.' }, 401);
      }

      const fileId = deleteFileMatch[1];
      this.ctx.storage.transactionSync(() => {
        this.sql.exec('DELETE FROM file_chunks WHERE file_id = ?', fileId);
        this.sql.exec('DELETE FROM files WHERE id = ?', fileId);
      });

      const expiresAt = await this.touchRoom(Date.now());
      const updatedMeta = this.loadMeta();
      await this.syncToIndex(slug, updatedMeta);

      const files = this.listFiles();
      this.broadcast({ type: 'files_changed', files, expiresAt });
      return jsonResponse({ ok: true, files, expiresAt });
    }

    return jsonResponse({ error: 'Not found' }, 404);
  }

  async webSocketMessage(ws, message) {
    if (typeof message !== 'string' || message.length > 1024 * 1024) {
      return;
    }

    let msg;
    try {
      msg = JSON.parse(message);
    } catch {
      return;
    }

    if (!msg || typeof msg !== 'object') return;
    const att = ws.deserializeAttachment();
    if (!att || !att.slug) return;

    if (msg.type === 'presence') {
      const rawCursor = msg.cursor;
      let nextCursor = null;
      if (
        rawCursor &&
        typeof rawCursor === 'object' &&
        Number.isInteger(rawCursor.head) &&
        Number.isInteger(rawCursor.anchor) &&
        rawCursor.head >= 0 &&
        rawCursor.anchor >= 0
      ) {
        nextCursor = { head: rawCursor.head, anchor: rawCursor.anchor };
      }
      ws.serializeAttachment({ ...att, cursor: nextCursor });
      this.broadcast(
        {
          type: 'presence',
          peerId: att.peerId,
          color: att.color,
          label: att.label,
          cursor: nextCursor,
        },
        ws
      );
      return;
    }

    if (msg.type === 'set_language') {
      if (typeof msg.language !== 'string' || !VALID_LANGUAGES.has(msg.language)) {
        return;
      }
      await this.ensureInitialized(att.slug);
      this.sql.exec(
        'UPDATE room_meta SET language = ? WHERE id = 1',
        msg.language
      );
      const expiresAt = await this.touchRoom(Date.now());
      const updatedMeta = this.loadMeta();
      await this.syncToIndex(att.slug, updatedMeta);
      this.broadcast({
        type: 'language_changed',
        language: msg.language,
        expiresAt,
      });
      return;
    }

    if (msg.type === 'pull') {
      const meta = this.loadMeta();
      if (!meta) {
        this.safeSend(ws, { type: 'updates', version: 0, updates: [] });
        return;
      }
      const sinceVersion = Number.isInteger(msg.version) ? msg.version : -1;
      if (sinceVersion === meta.version) return;
      this.sendMissingOrSnapshot(ws, meta, sinceVersion);
      return;
    }

    if (msg.type === 'push') {
      if (
        !Number.isInteger(msg.version) ||
        !Array.isArray(msg.updates) ||
        msg.updates.length === 0 ||
        msg.updates.length > 50
      ) {
        return;
      }

      const meta = await this.ensureInitialized(att.slug);
      if (msg.version !== meta.version) {
        this.sendMissingOrSnapshot(ws, meta, msg.version);
        return;
      }

      let doc = Text.of(meta.content.split('\n'));
      const sanitizedUpdates = [];

      try {
        for (const u of msg.updates) {
          if (!u || typeof u.clientID !== 'string' || !u.changes) {
            throw new Error('Malformed update');
          }
          const cs = ChangeSet.fromJSON(u.changes);
          if (cs.length !== doc.length) {
            this.safeSend(ws, {
              type: 'snapshot',
              version: meta.version,
              content: meta.content,
              language: meta.language,
              expiresAt: meta.pinned ? null : meta.expires_at,
            });
            return;
          }
          doc = cs.apply(doc);
          sanitizedUpdates.push({
            clientID: u.clientID.slice(0, 64),
            changes: cs.toJSON(),
          });
        }
      } catch {
        this.safeSend(ws, {
          type: 'snapshot',
          version: meta.version,
          content: meta.content,
          language: meta.language,
          expiresAt: meta.pinned ? null : meta.expires_at,
        });
        return;
      }

      const nextContent = doc.toString();
      if (encoder.encode(nextContent).byteLength > MAX_DOC_BYTES) {
        this.safeSend(ws, {
          type: 'error',
          code: 'DOC_TOO_LARGE',
          message: 'Pad limit is 500 KB. Upload large files in the Files panel.',
        });
        this.safeSend(ws, {
          type: 'snapshot',
          version: meta.version,
          content: meta.content,
          language: meta.language,
          expiresAt: meta.pinned ? null : meta.expires_at,
        });
        return;
      }

      const now = Date.now();
      const baseVersion = meta.version;
      const newVersion = baseVersion + sanitizedUpdates.length;

      this.ctx.storage.transactionSync(() => {
        this.sql.exec(
          'UPDATE room_meta SET content = ?, version = ? WHERE id = 1',
          nextContent,
          newVersion
        );
        for (let i = 0; i < sanitizedUpdates.length; i += 1) {
          const item = sanitizedUpdates[i];
          this.sql.exec(
            'INSERT INTO doc_updates (version, client_id, changes_json, created_at) VALUES (?, ?, ?, ?)',
            baseVersion + i + 1,
            item.clientID,
            JSON.stringify(item.changes),
            now
          );
        }
        const pruneCutoff = newVersion - MAX_STORED_UPDATES;
        if (pruneCutoff > 0) {
          this.sql.exec(
            'DELETE FROM doc_updates WHERE version <= ?',
            pruneCutoff
          );
        }
      });

      const expiresAt = await this.touchRoom(now);
      const updatedMeta = this.loadMeta();
      this.ctx.waitUntil(this.syncToIndex(att.slug, updatedMeta));

      this.broadcast({
        type: 'updates',
        version: newVersion,
        updates: sanitizedUpdates,
        expiresAt,
      });
    }
  }

  async webSocketClose(ws) {
    this.broadcast({ type: 'peers', peers: this.getPeersList(ws) }, ws);
  }

  async webSocketError(ws) {
    this.broadcast({ type: 'peers', peers: this.getPeersList(ws) }, ws);
  }

  async alarm() {
    const meta = this.loadMeta();
    const now = Date.now();
    if (meta?.pinned) {
      await this.ctx.storage.deleteAlarm();
      return;
    }
    if (meta && meta.expires_at && now < meta.expires_at) {
      await this.ctx.storage.setAlarm(meta.expires_at);
      return;
    }

    const slug = meta?.slug || '';
    this.broadcast({ type: 'room_expired' });
    for (const sock of this.ctx.getWebSockets()) {
      try {
        sock.close(4002, 'room_expired');
      } catch {
        // Ignore close error
      }
    }

    this.schemaChecked = false;
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
    if (slug) {
      await this.syncToIndex(slug, null);
    }
  }
}
