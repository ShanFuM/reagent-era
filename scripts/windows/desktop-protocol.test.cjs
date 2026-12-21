const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs/promises');
const path = require('node:path');
const { ORIGIN, createDesktopHandler } = require('./desktop-protocol.cjs');

const webRoot = path.resolve(__dirname, '../../dist');

test('packaged game and lazy duel assets load locally at the game origin', async () => {
  const serve = createDesktopHandler(webRoot, () => assert.fail('An asset must not access the network'));
  const index = await serve(new Request(ORIGIN));
  assert.equal(index.status, 200);
  assert.match(await index.text(), /<script[^>]+src="\.\/assets\//);
  const assets = await fs.readdir(path.join(webRoot, 'assets'));
  assert.ok(assets.some((name) => /^DuelScreen-.+\.js$/.test(name)), 'full PvP build is required');
  for (const name of assets) {
    const asset = await serve(new Request(`${ORIGIN}/assets/${name}`));
    assert.equal(asset.status, 200, name);
    assert.deepEqual(Buffer.from(await asset.arrayBuffer()), await fs.readFile(path.join(webRoot, 'assets', name)));
  }
  assert.equal((await serve(new Request(`${ORIGIN}/assets/%2e%2e/main.cjs`))).status, 404);
  assert.equal((await serve(new Request('https://example.com/'))).status, 403);
});

test('only the existing PvP API is forwarded, retaining the request and credentials', async () => {
  const serve = createDesktopHandler(webRoot, async (request) => {
    assert.equal(request.method, 'POST');
    assert.equal(request.headers.get('Authorization'), 'Bearer test-ticket');
    assert.equal(new URL(request.url).pathname, '/api/pvp/rooms');
    return Response.json({ code: 'ABCD1234' });
  });
  const response = await serve(new Request(`${ORIGIN}/api/pvp/rooms`, {
    method: 'POST', headers: { Authorization: 'Bearer test-ticket' },
  }));
  assert.deepEqual(await response.json(), { code: 'ABCD1234' });
  const offline = createDesktopHandler(webRoot, async () => { throw new Error('offline'); });
  assert.equal((await offline(new Request(`${ORIGIN}/api/pvp/health`))).status, 503);
  assert.equal((await offline(new Request(ORIGIN))).status, 200);
});
