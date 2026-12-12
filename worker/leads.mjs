const SITE_ORIGIN = 'https://nexora-digitalops.github.io';

export default {
  async fetch(request) {
    const origin = request.headers.get('Origin');
    const headers = new Headers({ 'Cache-Control': 'no-store', Vary: 'Origin' });
    const reply = (code, status) => Response.json({ ok: false, code }, { status, headers });

    if (new URL(request.url).pathname !== '/') return reply('not_found', 404);
    if (origin !== SITE_ORIGIN) return reply('origin_forbidden', 403);
    headers.set('Access-Control-Allow-Origin', SITE_ORIGIN);
    if (request.method === 'POST' || request.method === 'OPTIONS') {
      // The privacy hold is unconditional. Do not read bodies or call upstreams.
      return reply('intake_paused', 503);
    }
    headers.set('Allow', 'POST, OPTIONS');
    return reply('method_not_allowed', 405);
  }
};
