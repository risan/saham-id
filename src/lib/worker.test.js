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

      if (pathname === '/api/stocks/BBCA.json') {
        return Response.json({
          code: 'BBCA',
          history: [
            { date: '2026-12-18', open: 5950, high: 6000, low: 5900, close: 5975, adj_close: 5975, volume: 187284500, value: 1100000000000, source: 'idx' },
          ],
        });
      }

      return new Response('missing', { status: 404 });
    },
  },
};

for (const [from, to] of [
  ['/saham/OLDX/', '/saham/NEWX/'],
  ['/en/saham/OLDX/', '/en/saham/NEWX/'],
  ['/api/stocks/OLDX.json', '/api/stocks/NEWX.json'],
  ['/csv/prices/OLDX.csv', '/csv/prices/NEWX.csv'],
]) {
  test(`${from} redirects with 301`, async () => {
    const response = await worker.fetch(new Request(`https://saham.risanb.com${from}`), env);

    assert.equal(response.status, 301);
    assert.equal(response.headers.get('Location'), to);
  });
}

test('/csv/prices/BBCA.csv returns CSV with CORS headers', async () => {
  const response = await worker.fetch(new Request('https://saham.risanb.com/csv/prices/BBCA.csv'), env);

  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), '*');
  assert.match(await response.text(), /^date,open,high,low,close,adj_close,volume,value,source\n2026-12-18,5950,6000,5900,5975,5975,187284500,1100000000000,idx\n$/);
});
