const fs = require('node:fs/promises');
const path = require('node:path');

const ORIGIN = 'https://reagent-era.pages.dev';
const STORAGE_URL = `${ORIGIN}/desktop-storage`;
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
};

// Keep the real game origin so HTTP and WebSocket use the existing same-origin service.
// Only the packaged game assets are intercepted. The API still uses Cloudflare.
function createDesktopHandler(webRoot, forward) {
  return async (request) => {
    const url = new URL(request.url);
    if (url.origin !== ORIGIN) return new Response(null, { status: 403 });
    if (url.pathname.startsWith('/api/pvp/')) {
      try {
        return await forward(request);
      } catch {
        return Response.json({ message: '连接对战服务失败，请检查网络后重试。' }, { status: 503 });
      }
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null, { status: 405 });
    if (url.pathname === '/desktop-storage') {
      return new Response('<!doctype html><meta charset="utf-8"><title>试剂纪元</title>', {
        headers: { 'Content-Type': mime['.html'], 'Cache-Control': 'no-store' },
      });
    }
    const relative = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
    if (relative !== 'index.html' && !/^assets\/[A-Za-z0-9._-]+$/.test(relative)) {
      return new Response(null, { status: 404 });
    }
    const type = mime[path.extname(relative)];
    if (!type) return new Response(null, { status: 404 });
    try {
      const body = await fs.readFile(path.join(webRoot, relative));
      return new Response(request.method === 'HEAD' ? null : body, {
        headers: { 'Content-Type': type, 'Cache-Control': 'no-store' },
      });
    } catch {
      return new Response(null, { status: 404 });
    }
  };
}

module.exports = { ORIGIN, STORAGE_URL, createDesktopHandler };
