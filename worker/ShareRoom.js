import { DurableObject } from 'cloudflare:workers';
import { ChangeSet, Text } from '@codemirror/state';
import {
  SUPPORTED_LANGUAGES,
  detectLanguageFromSlug,
  normalizeSlug,
} from '../shared/slug.js';

const TTL_MS = 7 * 24 * 60 * 60 * 1000;
const STALE_UPLOAD_MS = 15 * 60 * 1000;
const MAX_DOC_BYTES = 512 * 1024;
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_ROOM_FILE_BYTES = 25 * 1024 * 1024;
const MAX_FILES_PER_ROOM = 20;
const CHUNK_SIZE = 512 * 1024;
const MAX_STORED_UPDATES = 500;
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

  loadMeta() {
    if (!this.hasRoomTable()) return null;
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

  async ensureInitialized(slug) {
    const now = Date.now();
    const expiresAt = now + TTL_MS;
    const initialLang = detectLanguageFromSlug(slug);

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
          updated_at INTEGER NOT NULL,
          expires_at INTEGER NOT NULL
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

      const existing = this.sql
        .exec('SELECT id FROM room_meta WHERE id = 1')
        .toArray();
      if (existing.length === 0) {
        this.sql.exec(
          `INSERT INTO room_meta (id, slug, content, version, language, updated_at, expires_at)
           VALUES (1, ?, '', 0, ?, ?, ?)`,
          slug,
          initialLang,
          now,
          expiresAt
        );
      }
    });

    await this.ctx.storage.setAlarm(expiresAt);
    return this.loadMeta();
  }

  async touchRoom(now = Date.now()) {
    const expiresAt = now + TTL_MS;
    this.sql.exec(
      'UPDATE room_meta SET updated_at = ?, expires_at = ? WHERE id = 1',
      now,
      expiresAt
    );
    await this.ctx.storage.setAlarm(expiresAt);
    return expiresAt;
  }

  async cookieNameForSlug(slug) {
    const digest = await sha256Hex(slug);
    return `zt_share_${digest.slice(0, 8)}`;
  }

  async isAuthorized(request, meta, slug) {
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
        expiresAt: meta.expires_at,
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
        expiresAt: meta.expires_at,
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
      expiresAt: meta.expires_at,
    });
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

    if (method === 'GET' && path === '/api/room') {
      const meta = this.loadMeta();
      if (meta?.passcode_hash && !(await this.isAuthorized(request, meta, slug))) {
        return jsonResponse({
          slug,
          locked: true,
          exists: true,
          expiresAt: meta.expires_at,
        });
      }

      return jsonResponse({
        slug,
        locked: Boolean(meta?.passcode_hash),
        exists: Boolean(meta),
        version: meta?.version ?? 0,
        content: meta?.content ?? '',
        language: meta?.language ?? detectLanguageFromSlug(slug),
        files: this.listFiles(),
        updatedAt: meta?.updated_at ?? null,
        expiresAt: meta?.expires_at ?? null,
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

      const peers = this.getPeersList();
      this.safeSend(server, {
        type: 'init',
        peerId,
        color,
        label,
        slug,
        locked: Boolean(meta?.passcode_hash),
        version: meta?.version ?? 0,
        content: meta?.content ?? '',
        language: meta?.language ?? detectLanguageFromSlug(slug),
        files: this.listFiles(),
        expiresAt: meta?.expires_at ?? null,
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

      const token = await signToken(meta.session_secret, now + TTL_MS);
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

      const token = await signToken(secret, now + TTL_MS);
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

      await this.ctx.storage.deleteAlarm();
      await this.ctx.storage.deleteAll();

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
              expiresAt: meta.expires_at,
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
          expiresAt: meta.expires_at,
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
          expiresAt: meta.expires_at,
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
    if (meta && now < meta.expires_at) {
      await this.ctx.storage.setAlarm(meta.expires_at);
      return;
    }

    this.broadcast({ type: 'room_expired' });
    for (const sock of this.ctx.getWebSockets()) {
      try {
        sock.close(4002, 'room_expired');
      } catch {
        // Ignore close error
      }
    }

    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }
}
