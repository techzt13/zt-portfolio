import { ShareRoom } from './ShareRoom.js';
import { ShareIndex } from './ShareIndex.js';
import { verifyAdminRequest } from './adminAuth.js';
import {
  renderGoLanding,
  renderGoStatusPage,
  renderPasscodeGate,
} from './goPages.js';
import { normalizeSlug } from '../shared/slug.js';
import { normalizeShortSlug } from '../shared/shortlink.js';

export { ShareRoom, ShareIndex };

export function isShareRequestHost(hostname) {
  if (!hostname) return false;
  const h = hostname.toLowerCase();
  return (
    h === 'share.zacktudor.com' ||
    h.startsWith('share.') ||
    h === 'localhost' ||
    h === '127.0.0.1'
  );
}

export function isGoRequestHost(hostname) {
  if (!hostname) return false;
  const h = hostname.toLowerCase();
  return h === 'go.zacktudor.com' || h.startsWith('go.');
}

function noindexJson(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'X-Robots-Tag': 'noindex, nofollow',
      'Cache-Control': 'private, no-store',
    },
  });
}

function wrapAdminResponse(resp) {
  if (resp.status === 101 || resp.webSocket) return resp;
  const headers = new Headers(resp.headers);
  headers.set('X-Robots-Tag', 'noindex, nofollow');
  headers.set('Cache-Control', 'private, no-store');
  return new Response(resp.body, {
    status: resp.status,
    statusText: resp.statusText,
    headers,
  });
}

async function handleGoRequest(request, env, url) {
  const method = request.method.toUpperCase();

  if (url.pathname === '/favicon.ico') {
    if (method === 'GET' || method === 'HEAD') {
      return new Response(null, { status: 204 });
    }
    return new Response('Method Not Allowed', { status: 405 });
  }

  if (url.pathname === '/') {
    if (method === 'GET' || method === 'HEAD') {
      return renderGoLanding({ method });
    }
    return renderGoStatusPage({
      status: 405,
      code: '405',
      heading: 'Method not allowed',
      detail: 'Use GET to open a short link.',
      method,
    });
  }

  const trimmedPath = url.pathname.replace(/^\/+|\/+$/g, '');
  if (!trimmedPath || trimmedPath.includes('/')) {
    return renderGoStatusPage({
      status: 404,
      code: '404',
      heading: 'Link not found',
      detail: 'No short link exists at this path.',
      method,
    });
  }

  const norm = normalizeShortSlug(trimmedPath);
  if (!norm.ok) {
    return renderGoStatusPage({
      status: 404,
      code: '404',
      heading: 'Link not found',
      detail: 'No short link exists at this path.',
      method,
    });
  }

  if (method !== 'GET' && method !== 'HEAD' && method !== 'POST') {
    return renderGoStatusPage({
      status: 405,
      code: '405',
      heading: 'Method not allowed',
      detail: 'Use GET or POST to open this short link.',
      method,
    });
  }

  let passcode = '';
  if (method === 'POST') {
    const ct = (request.headers.get('Content-Type') || '').toLowerCase();
    try {
      if (ct.includes('application/json')) {
        const json = await request.json();
        passcode = typeof json?.passcode === 'string' ? json.passcode : '';
      } else {
        const form = await request.formData();
        const val = form.get('passcode');
        passcode = typeof val === 'string' ? val : '';
      }
    } catch {
      passcode = '';
    }
  }

  const indexStub = env.SHARE_INDEX.get(env.SHARE_INDEX.idFromName('global'));
  const resolveResp = await indexStub.fetch('https://share-index/links/resolve', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      slug: norm.slug,
      passcode,
      countClick: method !== 'HEAD',
    }),
  });

  const result = await resolveResp.json();

  if (result.status === 'redirect' && result.targetUrl) {
    return new Response(null, {
      status: 302,
      headers: {
        Location: result.targetUrl,
        'Cache-Control': 'private, no-store',
        'Referrer-Policy': 'no-referrer',
        'X-Robots-Tag': 'noindex, nofollow',
      },
    });
  }

  if (result.status === 'locked') {
    return renderPasscodeGate({
      slug: result.slug || norm.slug,
      title: result.title || '',
      status: 200,
      method,
    });
  }

  if (result.status === 'wrong_passcode') {
    return renderPasscodeGate({
      slug: result.slug || norm.slug,
      title: result.title || '',
      errorMessage: 'Wrong passcode. Try again.',
      status: 401,
      method,
    });
  }

  if (result.status === 'rate_limited') {
    return renderPasscodeGate({
      slug: result.slug || norm.slug,
      title: result.title || '',
      errorMessage: 'Too many attempts. Wait a minute and try again.',
      status: 429,
      method,
    });
  }

  if (result.status === 'paused') {
    return renderGoStatusPage({
      status: 410,
      code: 'LINK PAUSED',
      heading: 'This link is paused',
      detail: 'The owner temporarily disabled this short link.',
      method,
    });
  }

  if (result.status === 'expired') {
    return renderGoStatusPage({
      status: 410,
      code: 'LINK EXPIRED',
      heading: 'This link has expired',
      detail: 'This short link is past its expiration date.',
      method,
    });
  }

  if (result.status === 'limit_reached') {
    return renderGoStatusPage({
      status: 410,
      code: 'LIMIT REACHED',
      heading: 'Click limit reached',
      detail: 'This short link reached its maximum number of clicks.',
      method,
    });
  }

  return renderGoStatusPage({
    status: 404,
    code: '404',
    heading: 'Link not found',
    detail: 'No short link exists at this path.',
    method,
  });
}

async function forwardToRoomAsAdmin(request, env, slug, targetPath) {
  const norm = normalizeSlug(slug);
  if (!norm.ok) {
    return noindexJson({ error: norm.error }, 400);
  }
  const id = env.SHARE_ROOM.idFromName(`room:${norm.slug}`);
  const stub = env.SHARE_ROOM.get(id);

  const forwardUrl = new URL(request.url);
  forwardUrl.pathname = targetPath;
  forwardUrl.searchParams.set('slug', norm.slug);

  const headers = new Headers(request.headers);
  headers.set('X-Share-Admin', '1');

  const init = {
    method: request.method,
    headers,
  };
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    init.body = request.body;
  }

  const resp = await stub.fetch(new Request(forwardUrl.toString(), init));
  return wrapAdminResponse(resp);
}

async function handleAdminApi(request, env, url) {
  const auth = await verifyAdminRequest(request, env);
  if (!auth.ok) {
    return noindexJson(
      {
        error: auth.error,
        code: auth.code,
        email: auth.email,
      },
      auth.status
    );
  }

  const path = url.pathname;
  const method = request.method.toUpperCase();
  const indexStub = env.SHARE_INDEX.get(env.SHARE_INDEX.idFromName('global'));

  if (method === 'GET' && path === '/_admin/api/overview') {
    const resp = await indexStub.fetch('https://share-index/overview');
    const data = await resp.json();
    return noindexJson({ ...data, adminEmail: auth.email });
  }

  if (method === 'PATCH' && path === '/_admin/api/settings') {
    const resp = await indexStub.fetch('https://share-index/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: request.body,
    });
    return wrapAdminResponse(resp);
  }

  if (path === '/_admin/api/links') {
    if (method === 'GET') {
      const resp = await indexStub.fetch('https://share-index/links');
      return wrapAdminResponse(resp);
    }
    if (method === 'POST') {
      const resp = await indexStub.fetch('https://share-index/links', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: request.body,
      });
      return wrapAdminResponse(resp);
    }
    if (method === 'PATCH') {
      const qs = new URLSearchParams({
        slug: url.searchParams.get('slug') || '',
      }).toString();
      const resp = await indexStub.fetch(`https://share-index/links?${qs}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: request.body,
      });
      return wrapAdminResponse(resp);
    }
    if (method === 'DELETE') {
      const qs = new URLSearchParams({
        slug: url.searchParams.get('slug') || '',
      }).toString();
      const resp = await indexStub.fetch(`https://share-index/links?${qs}`, {
        method: 'DELETE',
      });
      return wrapAdminResponse(resp);
    }
  }

  if (method === 'POST' && path === '/_admin/api/rooms/sync') {
    let body;
    try {
      body = await request.json();
    } catch {
      return noindexJson({ error: 'Invalid request body.' }, 400);
    }
    const slug = typeof body?.slug === 'string' ? body.slug : '';
    const inspectUrl = new URL(request.url);
    return forwardToRoomAsAdmin(
      new Request(inspectUrl.toString(), { method: 'GET', headers: request.headers }),
      env,
      slug,
      '/_internal/inspect'
    );
  }

  if (method === 'GET' && path === '/_admin/api/rooms/detail') {
    return forwardToRoomAsAdmin(
      request,
      env,
      url.searchParams.get('slug') || '',
      '/_internal/inspect'
    );
  }

  if (method === 'POST' && path === '/_admin/api/rooms/expiry') {
    return forwardToRoomAsAdmin(
      request,
      env,
      url.searchParams.get('slug') || '',
      '/_internal/expiry'
    );
  }

  if (method === 'DELETE' && path === '/_admin/api/rooms/lock') {
    return forwardToRoomAsAdmin(
      request,
      env,
      url.searchParams.get('slug') || '',
      '/api/room/lock'
    );
  }

  if (method === 'DELETE' && path === '/_admin/api/rooms') {
    return forwardToRoomAsAdmin(
      request,
      env,
      url.searchParams.get('slug') || '',
      '/api/room'
    );
  }

  const adminDlMatch = path.match(/^\/_admin\/api\/rooms\/files\/([^/]+)\/download$/);
  if (method === 'GET' && adminDlMatch) {
    return forwardToRoomAsAdmin(
      request,
      env,
      url.searchParams.get('slug') || '',
      `/api/room/files/${adminDlMatch[1]}/download`
    );
  }

  const adminDelFileMatch = path.match(/^\/_admin\/api\/rooms\/files\/([^/]+)$/);
  if (method === 'DELETE' && adminDelFileMatch) {
    return forwardToRoomAsAdmin(
      request,
      env,
      url.searchParams.get('slug') || '',
      `/api/room/files/${adminDelFileMatch[1]}`
    );
  }

  return noindexJson({ error: 'Not found' }, 404);
}

export default {
  async fetch(request, env) {
    if (request.headers.has('X-Share-Admin')) {
      return new Response('Forbidden', { status: 403 });
    }

    const url = new URL(request.url);
    const hostname = url.hostname.toLowerCase();

    if (url.pathname === '/robots.txt') {
      const disallow = hostname.startsWith('share.') || isGoRequestHost(hostname);
      const body = disallow
        ? 'User-agent: *\nDisallow: /\n'
        : 'User-agent: *\nAllow: /\nSitemap: https://zacktudor.com/sitemap.xml\n';
      return new Response(body, {
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'public, max-age=300',
        },
      });
    }

    if (url.pathname === '/sitemap.xml') {
      if (hostname.startsWith('share.') || isGoRequestHost(hostname)) {
        return new Response('Not found', {
          status: 404,
          headers: { 'X-Robots-Tag': 'noindex, nofollow' },
        });
      }
      const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>https://zacktudor.com/</loc>
    <priority>1.0</priority>
  </url>
  <url>
    <loc>https://zacktudor.com/tools</loc>
    <priority>0.6</priority>
  </url>
</urlset>
`;
      return new Response(xml, {
        headers: {
          'Content-Type': 'application/xml; charset=utf-8',
          'Cache-Control': 'public, max-age=3600',
        },
      });
    }

    if (isGoRequestHost(hostname)) {
      return handleGoRequest(request, env, url);
    }

    if (url.pathname === '/_admin/api' || url.pathname.startsWith('/_admin/api/')) {
      if (!isShareRequestHost(hostname)) {
        return new Response('Not found', {
          status: 404,
          headers: { 'X-Robots-Tag': 'noindex, nofollow' },
        });
      }
      return handleAdminApi(request, env, url);
    }

    if (url.pathname.startsWith('/api/')) {
      if (!isShareRequestHost(hostname)) {
        return new Response('Not found', {
          status: 404,
          headers: { 'X-Robots-Tag': 'noindex, nofollow' },
        });
      }

      if (url.pathname === '/api/room' || url.pathname.startsWith('/api/room/')) {
        const rawSlug = url.searchParams.get('slug') || '';
        const norm = normalizeSlug(rawSlug);
        if (!norm.ok) {
          return noindexJson({ error: norm.error }, 400);
        }

        const id = env.SHARE_ROOM.idFromName(`room:${norm.slug}`);
        const stub = env.SHARE_ROOM.get(id);
        const resp = await stub.fetch(request);

        if (resp.status === 101 || resp.webSocket) {
          return resp;
        }

        const headers = new Headers(resp.headers);
        headers.set('X-Robots-Tag', 'noindex, nofollow');
        return new Response(resp.body, {
          status: resp.status,
          statusText: resp.statusText,
          headers,
        });
      }

      return noindexJson({ error: 'Not found' }, 404);
    }

    const assetResp = await env.ASSETS.fetch(request);
    if (hostname.startsWith('share.')) {
      const headers = new Headers(assetResp.headers);
      headers.set('X-Robots-Tag', 'noindex, nofollow');
      return new Response(assetResp.body, {
        status: assetResp.status,
        statusText: assetResp.statusText,
        headers,
      });
    }
    return assetResp;
  },
};
