import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import worker from '../worker.js';

const env = {
  ASSETS: {
    async fetch(request) {
      const { pathname } = new URL(request.url ?? request);

      if (pathname === '/stock-codes.json') {
        return Response.json({ OLDX: 'NEWX', BBCA: 'BBCA' });
      }

      if (pathname === '/saham/OLDX/' || pathname === '/api/stocks/OLDX.json') {
        return new Response('stale old-code asset');
      }

      if (pathname === '/api/stocks/BBCA.json') {
        return Response.json(stockFixture);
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
    assert.equal(response.headers.get('Access-Control-Allow-Origin'), '*');
  });
}

const stockFixture = {
  code: 'BBCA',
  history: [
    { date: '2026-12-18', open: 5950, high: 6000, low: 5900, close: 5975, adj_close: 5975, volume: 187284500, value: 1100000000000, source: 'idx' },
  ],
  dividends: [{ ex_date: '2025-01-01', amount: 100, currency: 'IDR', source: 'Yahoo' }],
  splits: [{ date: '2021-10-13', numerator: 5, denominator: 1, source: 'Yahoo' }],
  financials: [{
    period_end: '2025-03-31', period: 'Q1', currency: 'IDR', revenue: 100, net_profit: 80,
    total_assets: 1000, total_liabilities: 700, total_equity: 300, eps: 5,
    published: '2025-04-23', source_url: 'https://example.test/report?a=1,b=2',
  }],
  shareholders: [{ date: '2026-12-20', holder: 'Holding, "A"', shares: 50, percentage: 4.5, source: 'IDX' }],
  investor_types: [{
    date: '2026-04-30',
    local_is: 1, local_cp: 2, local_pf: 3, local_ib: 4, local_id: 5, local_mf: 6, local_sc: 7, local_fd: 8, local_ot: 9, local_total: 10,
    foreign_is: 11, foreign_cp: 12, foreign_pf: 13, foreign_ib: 14, foreign_id: 15, foreign_mf: 16, foreign_sc: 17, foreign_fd: 18, foreign_ot: 19, foreign_total: 20,
    source: 'KSEI',
  }],
};

for (const [name, path, expected] of [
  ['prices', '/csv/prices/BBCA.csv', 'date,open,high,low,close,adj_close,volume,value,source\n2026-12-18,5950,6000,5900,5975,5975,187284500,1100000000000,idx\n'],
  ['dividends', '/csv/dividends/BBCA.csv', 'ex_date,amount,currency,source\n2025-01-01,100,IDR,Yahoo\n'],
  ['splits', '/csv/splits/BBCA.csv', 'date,numerator,denominator,source\n2021-10-13,5,1,Yahoo\n'],
  ['financials', '/csv/financials/BBCA.csv', 'period_end,period,currency,revenue,net_profit,total_assets,total_liabilities,total_equity,eps,published,source_url\n2025-03-31,Q1,IDR,100,80,1000,700,300,5,2025-04-23,"https://example.test/report?a=1,b=2"\n'],
  ['shareholders', '/csv/shareholders/BBCA.csv', 'date,holder,shares,percentage,source\n2026-12-20,"Holding, ""A""",50,4.5,IDX\n'],
  ['investor types', '/csv/investor-types/BBCA.csv', 'date,local_is,local_cp,local_pf,local_ib,local_id,local_mf,local_sc,local_fd,local_ot,local_total,foreign_is,foreign_cp,foreign_pf,foreign_ib,foreign_id,foreign_mf,foreign_sc,foreign_fd,foreign_ot,foreign_total,source\n2026-04-30,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,KSEI\n'],
]) {
  test(`/csv/${name} returns CSV with CORS headers`, async () => {
    const response = await worker.fetch(new Request(`https://saham.risanb.com${path}`), env);

    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Access-Control-Allow-Origin'), '*');
    assert.equal(response.headers.get('Content-Type'), 'text/csv; charset=utf-8');
    assert.equal(await response.text(), expected);
  });
}

test('current stock codes do not redirect to themselves', async () => {
  const response = await worker.fetch(new Request('https://saham.risanb.com/api/stocks/BBCA.json'), env);

  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Location'), null);
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), '*');
});

test('old codes redirect before stale static assets and preserve query strings', async () => {
  const response = await worker.fetch(new Request('https://saham.risanb.com/saham/OLDX/?view=chart'), env);

  assert.equal(response.status, 301);
  assert.equal(response.headers.get('Location'), '/saham/NEWX/?view=chart');
});

test('old price CSVs redirect before stale stock JSON assets', async () => {
  const response = await worker.fetch(new Request('https://saham.risanb.com/csv/prices/OLDX.csv?from=2020'), env);

  assert.equal(response.status, 301);
  assert.equal(response.headers.get('Location'), '/csv/prices/NEWX.csv?from=2020');
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), '*');
});

test('missing stock CSVs include CORS headers', async () => {
  const response = await worker.fetch(new Request('https://saham.risanb.com/csv/prices/MISSING.csv'), env);

  assert.equal(response.status, 404);
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), '*');
});

test('every per-share CSV path runs through the Worker before static assets', () => {
  const config = readFileSync(new URL('../../wrangler.toml', import.meta.url), 'utf8');

  for (const dataset of ['prices', 'dividends', 'splits', 'financials', 'shareholders', 'investor-types']) {
    assert.match(config, new RegExp(`"/csv/${dataset}/\\*"`));
  }
});
