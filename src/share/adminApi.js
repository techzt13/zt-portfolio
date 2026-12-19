async function adminFetch(path, options = {}) {
  const resp = await fetch(path, {
    ...options,
    credentials: 'same-origin',
  });

  if (!resp.ok) {
    let message = `Request failed (${resp.status})`;
    let code = '';
    let email = '';
    const ct = resp.headers.get('Content-Type') || '';
    if (ct.includes('application/json')) {
      try {
        const data = await resp.json();
        if (data?.error) message = data.error;
        if (data?.code) code = data.code;
        if (data?.email) email = data.email;
      } catch {
        // Fallback to HTTP status message
      }
    }
    const err = new Error(message);
    err.status = resp.status;
    err.code = code;
    err.email = email;
    throw err;
  }

  const ct = resp.headers.get('Content-Type') || '';
  if (ct.includes('application/json')) {
    return resp.json();
  }
  return resp;
}

export function getOverview() {
  return adminFetch('/_admin/api/overview', { method: 'GET' });
}

export function updateSettings(body) {
  return adminFetch('/_admin/api/settings', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

export function syncRoom(slug) {
  return adminFetch('/_admin/api/rooms/sync', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ slug }),
  });
}

export function getRoomDetail(slug) {
  const qs = new URLSearchParams({ slug }).toString();
  return adminFetch(`/_admin/api/rooms/detail?${qs}`, { method: 'GET' });
}

export function updateRoomExpiry(slug, body) {
  const qs = new URLSearchParams({ slug }).toString();
  return adminFetch(`/_admin/api/rooms/expiry?${qs}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

export function forceUnlockRoom(slug) {
  const qs = new URLSearchParams({ slug }).toString();
  return adminFetch(`/_admin/api/rooms/lock?${qs}`, { method: 'DELETE' });
}

export function deleteRoom(slug) {
  const qs = new URLSearchParams({ slug }).toString();
  return adminFetch(`/_admin/api/rooms?${qs}`, { method: 'DELETE' });
}

export function deleteRoomFile(slug, fileId) {
  const qs = new URLSearchParams({ slug }).toString();
  return adminFetch(
    `/_admin/api/rooms/files/${encodeURIComponent(fileId)}?${qs}`,
    { method: 'DELETE' }
  );
}

export function adminDownloadUrl(slug, fileId) {
  const qs = new URLSearchParams({ slug }).toString();
  return `/_admin/api/rooms/files/${encodeURIComponent(fileId)}/download?${qs}`;
}

export async function fetchAdminFileBlob(slug, fileId) {
  const resp = await adminFetch(adminDownloadUrl(slug, fileId), {
    method: 'GET',
  });
  return resp.blob();
}

export function getLinks() {
  return adminFetch('/_admin/api/links', { method: 'GET' });
}

export function createLink(body) {
  return adminFetch('/_admin/api/links', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

export function updateLink(slug, body) {
  const qs = new URLSearchParams({ slug }).toString();
  return adminFetch(`/_admin/api/links?${qs}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

export function deleteLink(slug) {
  const qs = new URLSearchParams({ slug }).toString();
  return adminFetch(`/_admin/api/links?${qs}`, { method: 'DELETE' });
}
