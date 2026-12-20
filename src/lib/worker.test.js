import assert from 'node:assert/strict';
import test from 'node:test';
import worker from '../worker.js';

const env = {
  ASSETS: {
    async fetch(request) {
      const { pathname } = new URL(request.url ?? request);

      if (pathname === '/stock-codes.json') {
        return Response.json({ OLDX: 'NEWX' });
      }

      return new Response('missing', { status: 404 });
    },
  },
};

for (const [from, to] of [
  ['/saham/OLDX/', '/saham/NEWX/'],
  ['/en/saham/OLDX/', '/en/saham/NEWX/'],
  ['/api/stocks/OLDX.json', '/api/stocks/NEWX.json'],
]) {
  test(`${from} redirects with 301`, async () => {
    const response = await worker.fetch(new Request(`https://saham.risanb.com${from}`), env);

    assert.equal(response.status, 301);
    assert.equal(response.headers.get('Location'), to);
  });
}
