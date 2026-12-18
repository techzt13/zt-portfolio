const TOKEN_PREFIX = 'zt_share_token:';
const RECENT_KEY = 'zt_share_recent_v1';
const CHUNK_SIZE = 512 * 1024;

export function getRoomToken(slug) {
  try {
    return sessionStorage.getItem(`${TOKEN_PREFIX}${slug}`) || '';
  } catch {
    return '';
  }
}

export function setRoomToken(slug, token) {
  try {
    if (token) {
      sessionStorage.setItem(`${TOKEN_PREFIX}${slug}`, token);
    } else {
      sessionStorage.removeItem(`${TOKEN_PREFIX}${slug}`);
    }
  } catch {
    // Ignore storage errors
  }
}

function buildUrl(path, slug, extraParams = {}) {
  const params = new URLSearchParams({ slug });
  for (const [k, v] of Object.entries(extraParams)) {
    if (v !== undefined && v !== null && v !== '') {
      params.set(k, String(v));
    }
  }
  return `${path}?${params.toString()}`;
}

async function apiFetch(path, slug, options = {}) {
  const headers = new Headers(options.headers || {});
  const token = getRoomToken(slug);
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const resp = await fetch(buildUrl(path, slug), {
    ...options,
    headers,
    credentials: 'same-origin',
  });

  if (!resp.ok) {
    let message = `Request failed (${resp.status})`;
    const ct = resp.headers.get('Content-Type') || '';
    if (ct.includes('application/json')) {
      try {
        const data = await resp.json();
        if (data?.error) message = data.error;
      } catch {
        // Fallback to HTTP status message
      }
    }
    const err = new Error(message);
    err.status = resp.status;
    throw err;
  }

  const ct = resp.headers.get('Content-Type') || '';
  if (ct.includes('application/json')) {
    return resp.json();
  }
  return resp;
}

export function fetchRoom(slug) {
  return apiFetch('/api/room', slug, { method: 'GET' });
}

export async function unlockRoom(slug, passcode) {
  const data = await apiFetch('/api/room/unlock', slug, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ passcode }),
  });
  if (data?.token) {
    setRoomToken(slug, data.token);
  }
  return data;
}

export async function lockRoom(slug, passcode, keepPeerId = null) {
  const data = await apiFetch('/api/room/lock', slug, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ passcode, keepPeerId }),
  });
  if (data?.token) {
    setRoomToken(slug, data.token);
  }
  return data;
}

export async function removeLock(slug) {
  const data = await apiFetch('/api/room/lock', slug, {
    method: 'DELETE',
  });
  setRoomToken(slug, '');
  return data;
}

export async function clearRoom(slug) {
  const data = await apiFetch('/api/room', slug, {
    method: 'DELETE',
  });
  setRoomToken(slug, '');
  return data;
}

export function deleteFile(slug, fileId) {
  return apiFetch(`/api/room/files/${encodeURIComponent(fileId)}`, slug, {
    method: 'DELETE',
  });
}

export function rawUrl(slug) {
  return buildUrl('/api/room/raw', slug);
}

export function downloadUrl(slug, fileId) {
  return buildUrl(`/api/room/files/${encodeURIComponent(fileId)}/download`, slug);
}

export async function fetchFileBlob(slug, fileId) {
  const resp = await apiFetch(
    `/api/room/files/${encodeURIComponent(fileId)}/download`,
    slug,
    { method: 'GET' }
  );
  return resp.blob();
}

export function buildWsUrl(slug) {
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const token = getRoomToken(slug);
  const path = buildUrl('/api/room/ws', slug, token ? { token } : {});
  return `${proto}//${window.location.host}${path}`;
}

export async function uploadFileChunked(slug, file, onProgress) {
  const size = file.size;
  const chunkCount = Math.max(1, Math.ceil(size / CHUNK_SIZE));
  const initResp = await apiFetch('/api/room/files/init', slug, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: file.name || 'file',
      size,
      mimeType: file.type || 'application/octet-stream',
      chunkCount,
    }),
  });

  const { fileId, chunkSize = CHUNK_SIZE } = initResp;
  if (onProgress) onProgress(0.03);

  for (let i = 0; i < chunkCount; i += 1) {
    const start = i * chunkSize;
    const end = Math.min(size, start + chunkSize);
    const slice = file.slice(start, end);
    const buf = await slice.arrayBuffer();

    await apiFetch(
      `/api/room/files/${encodeURIComponent(fileId)}/chunks/${i}`,
      slug,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: buf,
      }
    );

    if (onProgress) {
      onProgress(0.05 + ((i + 1) / chunkCount) * 0.9);
    }
  }

  const completeResp = await apiFetch(
    `/api/room/files/${encodeURIComponent(fileId)}/complete`,
    slug,
    { method: 'POST' }
  );
  if (onProgress) onProgress(1);
  return completeResp;
}

export function getRecentRooms() {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    const parsed = JSON.parse(raw || '[]');
    return Array.isArray(parsed) ? parsed.filter((s) => typeof s === 'string') : [];
  } catch {
    return [];
  }
}

export function addRecentRoom(slug) {
  try {
    const list = getRecentRooms().filter((item) => item !== slug);
    list.unshift(slug);
    localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, 10)));
  } catch {
    // Ignore storage errors
  }
}

export function clearRecentRooms() {
  try {
    localStorage.removeItem(RECENT_KEY);
  } catch {
    // Ignore storage errors
  }
}
