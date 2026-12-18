import { ShareRoom } from './ShareRoom.js';
import { normalizeSlug } from '../shared/slug.js';

export { ShareRoom };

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

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const hostname = url.hostname.toLowerCase();

    if (url.pathname === '/robots.txt') {
      const body = hostname.startsWith('share.')
        ? 'User-agent: *\nDisallow: /\n'
        : 'User-agent: *\nAllow: /\n';
      return new Response(body, {
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'public, max-age=300',
        },
      });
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
          return new Response(JSON.stringify({ error: norm.error }), {
            status: 400,
            headers: {
              'Content-Type': 'application/json; charset=utf-8',
              'X-Robots-Tag': 'noindex, nofollow',
              'Cache-Control': 'private, no-store',
            },
          });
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

      return new Response(JSON.stringify({ error: 'Not found' }), {
        status: 404,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'X-Robots-Tag': 'noindex, nofollow',
        },
      });
    }

    return env.ASSETS.fetch(request);
  },
};
