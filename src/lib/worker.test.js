import assert from 'node:assert/strict';
import test from 'node:test';
import cloudflareConfig from '../../cloudflare.config.ts';
import worker from '../worker.js';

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

function assetResponse(request, body, contentType) {
  return new Response(request.method === 'HEAD' ? null : body, {
    headers: { 'Content-Type': contentType },
  });
}

const env = {
  ASSETS: {
    async fetch(request) {
      const { pathname } = new URL(request.url ?? request);

      if (pathname === '/stock-codes.json') {
        return assetResponse(request, JSON.stringify({ OLDX: 'NEWX', BBCA: 'BBCA' }), 'application/json');
      }

      if (pathname === '/saham/OLDX/' || pathname === '/api/stocks/OLDX.json') {
        return assetResponse(request, 'stale old-code asset', 'text/plain; charset=utf-8');
      }

      if (pathname === '/api/') {
        return assetResponse(request, '<html lang="id">API docs</html>', 'text/html; charset=utf-8');
      }

      if (pathname === '/api/stocks.json') {
        return assetResponse(request, JSON.stringify({ stocks: [] }), 'application/json');
      }

      if (pathname === '/api/stocks/BBCA.json') {
        return assetResponse(request, JSON.stringify(stockFixture), 'application/json');
      }

      if (pathname === '/api/indices.json') {
        return assetResponse(request, JSON.stringify({ indices: [] }), 'application/json');
      }

      if (pathname === '/api/indices/ihsg.json') {
        return assetResponse(request, JSON.stringify({ id: 'ihsg', series: [] }), 'application/json');
      }

      if (pathname === '/csv/stocks.csv') {
        return assetResponse(request, 'code,name\nBBCA,Bank Central Asia\n', 'text/csv; charset=utf-8');
      }

      return new Response(request.method === 'HEAD' ? null : 'missing', { status: 404 });
    },
  },
};

const apiCsvRoutes = [
  ['/api docs', '/api/', 200],
  ['/stock-codes.json', '/stock-codes.json', 200],
  ['/api/stocks.json', '/api/stocks.json', 200],
  ['/api/stocks/BBCA.json', '/api/stocks/BBCA.json', 200],
  ['/api/indices.json', '/api/indices.json', 200],
  ['/api/indices/ihsg.json', '/api/indices/ihsg.json', 200],
  ['/csv/stocks.csv', '/csv/stocks.csv', 200],
  ['/csv/prices/BBCA.csv', '/csv/prices/BBCA.csv', 200],
  ['/csv/dividends/BBCA.csv', '/csv/dividends/BBCA.csv', 200],
  ['/csv/splits/BBCA.csv', '/csv/splits/BBCA.csv', 200],
  ['/csv/financials/BBCA.csv', '/csv/financials/BBCA.csv', 200],
  ['/csv/shareholders/BBCA.csv', '/csv/shareholders/BBCA.csv', 200],
  ['/csv/investor-types/BBCA.csv', '/csv/investor-types/BBCA.csv', 200],
  ['/api/missing.json', '/api/missing.json', 404],
  ['/csv/missing.csv', '/csv/missing.csv', 404],
];

function requestFor(path, method = 'GET', headers = {}) {
  return new Request(`https://saham.datatins.com${path}`, { method, headers });
}

for (const [label, path, expectedStatus] of apiCsvRoutes) {
  test(`${label} GET includes CORS and preserves its response`, async () => {
    const response = await worker.fetch(requestFor(path), env);

    assert.equal(response.status, expectedStatus);
    assert.equal(response.headers.get('Access-Control-Allow-Origin'), '*');

    if (path === '/api/') {
      assert.equal(await response.text(), '<html lang="id">API docs</html>');
    }
  });

  test(`${label} HEAD includes CORS and has no response body`, async () => {
    const response = await worker.fetch(requestFor(path, 'HEAD'), env);

    assert.equal(response.status, expectedStatus);
    assert.equal(response.headers.get('Access-Control-Allow-Origin'), '*');
    assert.equal(await response.text(), '');
  });

  test(`${label} OPTIONS returns an open CORS preflight`, async () => {
    const response = await worker.fetch(requestFor(path, 'OPTIONS', {
      Origin: 'https://client.example',
      'Access-Control-Request-Method': 'GET',
      'Access-Control-Request-Headers': 'Authorization, X-Requested-With',
    }), env);

    assert.equal(response.status, 204);
    assert.equal(response.headers.get('Access-Control-Allow-Origin'), '*');
    assert.equal(response.headers.get('Access-Control-Allow-Methods'), 'GET, HEAD, OPTIONS');
    assert.equal(response.headers.get('Access-Control-Allow-Headers'), 'Authorization, X-Requested-With');
    assert.equal(response.headers.get('Access-Control-Max-Age'), '600');
    assert.match(response.headers.get('Vary') ?? '', /Access-Control-Request-Headers/i);
    assert.equal(await response.text(), '');
  });
}

for (const [path, target] of [
  ['/api/stocks/OLDX.json', '/api/stocks/NEWX.json'],
  ...['prices', 'dividends', 'splits', 'financials', 'shareholders', 'investor-types'].map((dataset) => [
    `/csv/${dataset}/OLDX.csv`,
    `/csv/${dataset}/NEWX.csv`,
  ]),
]) {
  test(`${path} GET redirects old codes with CORS and preserves query strings`, async () => {
    const response = await worker.fetch(requestFor(`${path}?from=2020`), env);

    assert.equal(response.status, 301);
    assert.equal(response.headers.get('Location'), `${target}?from=2020`);
    assert.equal(response.headers.get('Access-Control-Allow-Origin'), '*');
  });

  test(`${path} HEAD redirects old codes with CORS and no body`, async () => {
    const response = await worker.fetch(requestFor(path, 'HEAD'), env);

    assert.equal(response.status, 301);
    assert.equal(response.headers.get('Access-Control-Allow-Origin'), '*');
    assert.equal(await response.text(), '');
  });

  test(`${path} OPTIONS preflights before old-code redirects`, async () => {
    const response = await worker.fetch(requestFor(path, 'OPTIONS', {
      Origin: 'https://client.example',
      'Access-Control-Request-Method': 'GET',
    }), env);

    assert.equal(response.status, 204);
    assert.equal(response.headers.get('Access-Control-Allow-Origin'), '*');
  });
}

for (const path of ['/saham/OLDX/', '/en/saham/OLDX/']) {
  test(`${path} page redirects old codes with CORS`, async () => {
    const response = await worker.fetch(requestFor(path), env);

    assert.equal(response.status, 301);
    assert.equal(response.headers.get('Access-Control-Allow-Origin'), '*');
  });

  test(`${path} HEAD redirects old codes without a body`, async () => {
    const response = await worker.fetch(requestFor(path, 'HEAD'), env);

    assert.equal(response.status, 301);
    assert.equal(response.headers.get('Access-Control-Allow-Origin'), '*');
    assert.equal(await response.text(), '');
  });
}

for (const [name, path, expected] of [
  ['prices', '/csv/prices/BBCA.csv', 'date,open,high,low,close,adj_close,volume,value,source\n2026-12-18,5950,6000,5900,5975,5975,187284500,1100000000000,idx\n'],
  ['dividends', '/csv/dividends/BBCA.csv', 'ex_date,amount,currency,source\n2025-01-01,100,IDR,Yahoo\n'],
  ['splits', '/csv/splits/BBCA.csv', 'date,numerator,denominator,source\n2021-10-13,5,1,Yahoo\n'],
  ['financials', '/csv/financials/BBCA.csv', 'period_end,period,currency,revenue,net_profit,total_assets,total_liabilities,total_equity,eps,published,source_url\n2025-03-31,Q1,IDR,100,80,1000,700,300,5,2025-04-23,"https://example.test/report?a=1,b=2"\n'],
  ['shareholders', '/csv/shareholders/BBCA.csv', 'date,holder,shares,percentage,source\n2026-12-20,"Holding, ""A""",50,4.5,IDX\n'],
  ['investor types', '/csv/investor-types/BBCA.csv', 'date,local_is,local_cp,local_pf,local_ib,local_id,local_mf,local_sc,local_fd,local_ot,local_total,foreign_is,foreign_cp,foreign_pf,foreign_ib,foreign_id,foreign_mf,foreign_sc,foreign_fd,foreign_ot,foreign_total,source\n2026-04-30,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,KSEI\n'],
]) {
  test(`/csv/${name} returns CSV with CORS headers`, async () => {
    const response = await worker.fetch(new Request(`https://saham.datatins.com${path}`), env);

    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Access-Control-Allow-Origin'), '*');
    assert.equal(response.headers.get('Content-Type'), 'text/csv; charset=utf-8');
    assert.equal(await response.text(), expected);
  });
}

test('lower-case stock codes redirect to upper case', async () => {
  const routes = [
    ['/saham/bbca/', '/saham/BBCA/'],
    ['/en/saham/bbca', '/en/saham/BBCA/'],
    ['/api/stocks/bbca.json', '/api/stocks/BBCA.json'],
    ['/csv/dividends/oldx.csv?x=1', '/csv/dividends/NEWX.csv?x=1'],
    ['/saham/oldx/', '/saham/NEWX/'],
  ];

  for (const [path, location] of routes) {
    const response = await worker.fetch(new Request(`http://localhost${path}`), env);

    assert.deepEqual([response.status, response.headers.get('Location')], [301, location], path);
  }

  assert.equal((await worker.fetch(new Request('http://localhost/csv/dividends/bbca.csv'), env)).status, 200);
});

test('current stock codes do not redirect to themselves', async () => {
  const response = await worker.fetch(requestFor('/api/stocks/BBCA.json'), env);

  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Location'), null);
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), '*');
});

test('every API and CSV route family runs through the Worker', () => {
  const { runWorkerFirst } = cloudflareConfig.worker.assets;

  for (const route of ['/api/*', '/csv/*', '/stock-codes.json']) {
    assert.ok(runWorkerFirst.includes(route), route);
  }
});

test('an error of the live Worker is reported, and still thrown', async (t) => {
  const requests = [];
  const waiting = [];

  t.mock.method(globalThis, 'fetch', async (url, { body }) => {
    requests.push({ url, body: JSON.parse(body) });

    return new Response('{}', { status: 202 });
  });

  const context = { waitUntil: (promise) => waiting.push(promise) };
  const ASSETS = {
    fetch: async () => {
      throw new Error('Cannot open "Budi"');
    },
  };
  const visit = (extra) => worker.fetch(new Request('https://saham.datatins.com/saham/BBCA/?q=Budi'), { ASSETS, ...extra }, context);

  await assert.rejects(visit({}), /Budi/);
  assert.deepEqual([requests, waiting], [[], []]);

  await assert.rejects(visit({ OOOPS_RELEASE: '0123456' }), /Budi/);
  assert.equal(waiting.length, 1);
  await Promise.all(waiting);
  assert.equal(requests.length, 1);
  assert.match(requests[0].url, /^https:\/\/patrol\.risanb\.com\/api\/ingest\?key=/);
  assert.equal(requests[0].body.release, '0123456');
  assert.deepEqual(requests[0].body.items[0].sample.tags, { handler: 'fetch', request: 'GET /saham/BBCA/' });
  assert.doesNotMatch(JSON.stringify(requests), /Budi/);
});

test('a visitor from abroad gets the English home page, and the preview of a shared link the Indonesian one', async () => {
  const visit = async (userAgent) => {
    const request = new Request('https://saham.example/', { headers: { 'User-Agent': userAgent } });

    Object.defineProperty(request, 'cf', { value: { country: 'US' } });

    return (await worker.fetch(request, env)).headers.get('Location');
  };

  assert.equal(await visit('Mozilla/5.0 (X11; Linux x86_64) Firefox/140.0'), '/en/');
  assert.equal(await visit('WhatsApp/2.23.20.0 A'), null);
  assert.equal(await visit('facebookexternalhit/1.1'), null);
});
